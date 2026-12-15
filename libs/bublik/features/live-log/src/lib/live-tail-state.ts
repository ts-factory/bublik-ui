/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: 2026 OKTET LTD */
import {
	LIVE_TAIL_POLL_MS,
	retryAfterSeconds,
	type LiveTailCursor,
	type LiveTailResponse,
	type LiveTailRow
} from '@/services/bublik-api';
import type { LogHeaderBlock } from '@/shared/types';

/** Rows the live view keeps; older ones are dropped from the top. */
const LIVE_VIEW_MAX_ROWS = 5_000;

/** Longest wait between two tries of the tail after errors in a row. */
const LIVE_TAIL_MAX_BACKOFF_MS = 30_000;

type LiveTailStatus =
	/** No answer yet. */
	| 'starting'
	/** The shown test is running; rows keep coming. */
	| 'live'
	/** Following the run: the shown test ended and the next has not started. */
	| 'waiting'
	/** The shown test ended and every row of it is in. */
	| 'ended'
	/** The run has no live log (any more): never had one, or the final import took over. */
	| 'unavailable'
	/** Reading the live log was refused: signed out, or no access. */
	| 'denied';

interface LiveTailState {
	/** The result whose rows are shown. */
	resultId: number | null;
	/** The header of its log, as of its start; none until the tail sends it. */
	header: LogHeaderBlock | null;
	rows: LiveTailRow[];
	/** Rows dropped from the top to keep the view small. */
	trimmed: number;
	/** Rows of the shown result received so far, those dropped included. */
	received: number;
	/** What the next request asks for. */
	asking: { resultId: number | null; cursor: LiveTailCursor };
	/** The result the run executes now, as of the last answer. */
	runningResult: number | null;
	/** The test followed before the shown one, once the view carried on. */
	previousResultId: number | null;
	status: LiveTailStatus;
	/** The last error, while polling goes on, or the one that stopped it. */
	error: unknown;
}

/** When the tail is asked next and when it last brought rows. */
interface LiveTailPace {
	/** When the next request goes out, epoch ms; none while one is under way. */
	nextAt: number | null;
	/** How long the wait for that request is in all, ms. */
	waitMs: number;
	/** When rows last came, epoch ms; none before the first. */
	lastRowsAt: number | null;
}

const initialLiveTailPace: LiveTailPace = {
	nextAt: null,
	waitMs: 0,
	lastRowsAt: null
};

type LiveTailAction =
	| { type: 'reset'; resultId: number | null }
	| { type: 'answer'; answer: LiveTailResponse }
	| { type: 'unavailable' }
	| { type: 'denied'; error: unknown }
	| { type: 'error'; error: unknown };

/**
 * `resultId` pins the view to one result; without it the view follows the
 * run: it shows the test running now and carries on to the next when that one
 * ends.
 */
function initialLiveTailState(resultId: number | null): LiveTailState {
	return {
		resultId,
		header: null,
		rows: [],
		trimmed: 0,
		received: 0,
		asking: { resultId, cursor: null },
		runningResult: null,
		previousResultId: null,
		status: 'starting',
		error: null
	};
}

/**
 * Appends the rows not shown yet: a row sent twice is shown once. Without any,
 * the same array comes back, so the table showing it is not drawn again.
 */
function appendRows(
	rows: LiveTailRow[],
	more: LiveTailRow[]
): { rows: LiveTailRow[]; added: number; dropped: number } {
	if (!more.length) return { rows, added: 0, dropped: 0 };

	const seen = new Set(rows.map((row) => row.line_number));
	const fresh = more.filter((row) => {
		if (seen.has(row.line_number)) return false;

		seen.add(row.line_number);

		return true;
	});

	if (!fresh.length) return { rows, added: 0, dropped: 0 };

	const next = rows.concat(fresh);
	const dropped = Math.max(0, next.length - LIVE_VIEW_MAX_ROWS);

	return {
		rows: dropped ? next.slice(dropped) : next,
		added: fresh.length,
		dropped
	};
}

/** The state before, when an answer changed nothing that is shown or asked. */
function keepIfSame(
	before: LiveTailState,
	after: LiveTailState
): LiveTailState {
	const same =
		after.resultId === before.resultId &&
		after.header === before.header &&
		after.rows === before.rows &&
		after.trimmed === before.trimmed &&
		after.received === before.received &&
		after.asking.resultId === before.asking.resultId &&
		after.asking.cursor === before.asking.cursor &&
		after.runningResult === before.runningResult &&
		after.previousResultId === before.previousResultId &&
		after.status === before.status &&
		after.error === before.error;

	return same ? before : after;
}

/** How long ago, in the fewest words: "just now", "12 s ago", "3 min ago". */
function agoLabel(ms: number): string {
	const seconds = Math.floor(ms / 1000);

	if (seconds < 5) return 'just now';
	if (seconds < 60) return `${seconds} s ago`;
	if (seconds < 3600) return `${Math.floor(seconds / 60)} min ago`;

	return `${Math.floor(seconds / 3600)} h ago`;
}

/**
 * What the live view says about how fresh it is, next to the ring that shows
 * the wait for the next request. Nothing once no request will follow.
 */
function paceLabel(
	status: LiveTailStatus,
	pace: LiveTailPace,
	hasError: boolean,
	now: number
): string {
	if (status === 'ended' || status === 'unavailable' || status === 'denied') {
		return '';
	}

	if (hasError) {
		if (pace.nextAt === null) return 'Update failed. Trying again';

		const seconds = Math.max(1, Math.ceil((pace.nextAt - now) / 1000));

		return `Update failed. Trying again in ${seconds} s`;
	}

	if (status === 'waiting') return 'Waiting for the next test';
	if (pace.lastRowsAt === null) {
		return status === 'starting' ? 'Reading the log' : 'No rows yet';
	}

	return `Last row ${agoLabel(Math.max(0, now - pace.lastRowsAt))}`;
}

function createLiveTailReducer(follow: boolean) {
	/** The state after an answer of the tail. */
	function withAnswer(
		state: LiveTailState,
		answer: LiveTailResponse
	): LiveTailState {
		const answered = answer.result ?? state.asking.resultId;
		const isNextTest =
			follow &&
			answered !== null &&
			state.resultId !== null &&
			answered !== state.resultId;

		if (follow && answered === null) {
			// Nothing runs now: between tests, or the run is over.
			return {
				...state,
				runningResult: answer.running_result,
				status: state.resultId === null ? 'starting' : 'waiting',
				error: null
			};
		}

		const base = isNextTest
			? {
					header: null,
					rows: [],
					trimmed: 0,
					received: 0,
					previousResultId: state.resultId
			  }
			: {
					header: state.header,
					rows: state.rows,
					trimmed: state.trimmed,
					received: state.received,
					previousResultId: state.previousResultId
			  };
		const { rows, added, dropped } = appendRows(base.rows, answer.rows);
		const next: LiveTailState = {
			...state,
			...base,
			resultId: answered,
			// Sent once, with the first answer for the result.
			header: answer.header ?? base.header,
			rows,
			trimmed: base.trimmed + dropped,
			received: base.received + added,
			runningResult: answer.running_result,
			asking: {
				resultId: answered,
				cursor: answer.cursor ?? state.asking.cursor
			},
			status: 'live',
			error: null
		};

		if (!answer.complete) return next;

		if (!follow) return { ...next, status: 'ended' };

		// Followed test ended: carry on to the one running now, or wait for
		// the next one to start.
		const carryOn =
			answer.running_result !== null && answer.running_result !== answered;

		return carryOn
			? {
					...next,
					header: null,
					rows: [],
					trimmed: 0,
					received: 0,
					resultId: answer.running_result,
					previousResultId: answered,
					asking: { resultId: answer.running_result, cursor: null }
			  }
			: {
					...next,
					status: 'waiting',
					asking: { resultId: null, cursor: null }
			  };
	}

	return function liveTailReducer(
		state: LiveTailState,
		action: LiveTailAction
	): LiveTailState {
		switch (action.type) {
			case 'reset':
				return initialLiveTailState(action.resultId);
			case 'unavailable':
				return { ...state, status: 'unavailable' };
			case 'denied':
				return { ...state, status: 'denied', error: action.error };
			case 'error':
				return { ...state, error: action.error };
			case 'answer':
				// An answer with nothing new keeps the state, and the view as it is.
				return keepIfSame(state, withAnswer(state, action.answer));
		}
	};
}

/** Whether to ask again at once rather than after the poll period. */
function shouldAskAgainAtOnce(
	before: LiveTailState,
	after: LiveTailState,
	answer: LiveTailResponse
): boolean {
	return (
		answer.more ||
		(after.asking.resultId !== before.asking.resultId &&
			after.status === 'live')
	);
}

/**
 * How long to wait before asking the tail again after `failures` errors in a
 * row, the last one `error`: when the server said, with `Retry-After`;
 * otherwise twice as long after each error, from the poll period up to half a
 * minute.
 */
function tailRetryDelayMs(error: unknown, failures: number): number {
	const retryAfter = retryAfterSeconds(error);

	if (retryAfter !== null) return retryAfter * 1000;

	return Math.min(
		LIVE_TAIL_POLL_MS * 2 ** Math.max(0, failures - 1),
		LIVE_TAIL_MAX_BACKOFF_MS
	);
}

export {
	agoLabel,
	appendRows,
	createLiveTailReducer,
	initialLiveTailPace,
	initialLiveTailState,
	LIVE_TAIL_MAX_BACKOFF_MS,
	LIVE_VIEW_MAX_ROWS,
	paceLabel,
	shouldAskAgainAtOnce,
	tailRetryDelayMs
};
export type { LiveTailAction, LiveTailPace, LiveTailState, LiveTailStatus };
