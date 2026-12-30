/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: 2026 OKTET LTD */
import { describe, expect, test } from 'vitest';

import type { LiveTailResponse, LiveTailRow } from '@/services/bublik-api';
import type { LogHeaderBlock } from '@/shared/types';

import {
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
} from './live-tail-state';

function row(line: number): LiveTailRow {
	return {
		line_number: line,
		level: 'INFO',
		entity_name: 'Tester',
		user_name: 'Run',
		timestamp: line,
		log_content: [{ type: 'te-log-table-content-text', content: `row ${line}` }]
	};
}

function answer(partial: Partial<LiveTailResponse>): LiveTailResponse {
	return {
		rows: [],
		cursor: null,
		result: null,
		complete: false,
		more: false,
		running_result: null,
		header: null,
		...partial
	};
}

function header(name: string): LogHeaderBlock {
	return {
		type: 'te-log-meta',
		entity_model: {
			id: '1',
			name,
			entity: 'Test',
			result: 'INCOMPLETE',
			extended_properties: {}
		},
		meta: { start: '10:00:00.000', end: '', duration: '' }
	};
}

describe('appendRows', () => {
	test('shows a row sent twice once', () => {
		const { rows } = appendRows([row(1), row(2)], [row(2), row(3)]);

		expect(rows.map((r) => r.line_number)).toEqual([1, 2, 3]);
	});

	test('drops the oldest rows past the cap', () => {
		const many = Array.from({ length: LIVE_VIEW_MAX_ROWS }, (_, i) => row(i));
		const { rows, dropped } = appendRows(many, [row(LIVE_VIEW_MAX_ROWS)]);

		expect(dropped).toBe(1);
		expect(rows[0].line_number).toBe(1);
		expect(rows).toHaveLength(LIVE_VIEW_MAX_ROWS);
	});

	test('gives the same rows back when none is new', () => {
		const rows = [row(1), row(2)];

		expect(appendRows(rows, []).rows).toBe(rows);
		expect(appendRows(rows, [row(2)])).toEqual({
			rows,
			added: 0,
			dropped: 0
		});
		expect(appendRows(rows, [row(2)]).rows).toBe(rows);
	});
});

describe('a view pinned to one test', () => {
	const reduce = createLiveTailReducer(false);

	test('appends rows and moves its cursor on', () => {
		let state = initialLiveTailState(5);
		state = reduce(state, {
			type: 'answer',
			answer: answer({ rows: [row(1)], cursor: 'a', result: 5 })
		});
		state = reduce(state, {
			type: 'answer',
			answer: answer({ rows: [row(2)], cursor: 'b', result: 5 })
		});

		expect(state.rows.map((r) => r.line_number)).toEqual([1, 2]);
		expect(state.asking).toEqual({ resultId: 5, cursor: 'b' });
		expect(state.status).toBe('live');
	});

	test('ends when the test has ended and every row is in', () => {
		const state = reduce(initialLiveTailState(5), {
			type: 'answer',
			answer: answer({ rows: [row(1)], result: 5, complete: true })
		});

		expect(state.status).toBe('ended');
	});

	test('keeps its cursor when an answer has none', () => {
		let state = reduce(initialLiveTailState(5), {
			type: 'answer',
			answer: answer({ cursor: 'a', result: 5 })
		});
		state = reduce(state, { type: 'answer', answer: answer({ result: 5 }) });

		expect(state.asking.cursor).toBe('a');
	});

	test('keeps the same state when an answer brings nothing new', () => {
		const state = reduce(initialLiveTailState(5), {
			type: 'answer',
			answer: answer({ rows: [row(1)], cursor: 'a', result: 5 })
		});

		expect(
			reduce(state, {
				type: 'answer',
				answer: answer({ cursor: 'a', result: 5 })
			})
		).toBe(state);
		expect(
			reduce(state, {
				type: 'answer',
				answer: answer({ rows: [row(1)], cursor: 'a', result: 5 })
			})
		).toBe(state);
	});

	test('counts the rows received past the ones it keeps', () => {
		const many = Array.from({ length: LIVE_VIEW_MAX_ROWS }, (_, i) => row(i));
		let state = reduce(initialLiveTailState(5), {
			type: 'answer',
			answer: answer({ rows: many, result: 5 })
		});
		state = reduce(state, {
			type: 'answer',
			answer: answer({
				rows: [row(LIVE_VIEW_MAX_ROWS), row(LIVE_VIEW_MAX_ROWS + 1)],
				result: 5
			})
		});

		expect(state.rows).toHaveLength(LIVE_VIEW_MAX_ROWS);
		expect(state.trimmed).toBe(2);
		expect(state.received).toBe(LIVE_VIEW_MAX_ROWS + 2);
	});
});

describe('the header of the log', () => {
	test('comes with the first answer and stays through the next ones', () => {
		const reduce = createLiveTailReducer(false);
		const first = header('first');
		let state = reduce(initialLiveTailState(5), {
			type: 'answer',
			answer: answer({ cursor: 'a', result: 5, header: first })
		});

		expect(state.header).toBe(first);
		expect(state.rows).toEqual([]);

		state = reduce(state, {
			type: 'answer',
			answer: answer({ rows: [row(1)], cursor: 'b', result: 5 })
		});

		expect(state.header).toBe(first);
	});

	test('is that of the next test once the view carries on to it', () => {
		const reduce = createLiveTailReducer(true);
		let state = reduce(initialLiveTailState(null), {
			type: 'answer',
			answer: answer({
				cursor: 'a',
				result: 7,
				running_result: 7,
				header: header('first')
			})
		});

		state = reduce(state, {
			type: 'answer',
			answer: answer({
				cursor: 'b',
				result: 7,
				complete: true,
				running_result: 8
			})
		});

		expect(state.resultId).toBe(8);
		expect(state.header).toBeNull();

		const second = header('second');

		state = reduce(state, {
			type: 'answer',
			answer: answer({
				cursor: 'c',
				result: 8,
				running_result: 8,
				header: second
			})
		});

		expect(state.header).toBe(second);
	});
});

describe('a view that follows the run', () => {
	const reduce = createLiveTailReducer(true);

	test('learns the running test from the first answer', () => {
		const state = reduce(initialLiveTailState(null), {
			type: 'answer',
			answer: answer({
				rows: [row(1)],
				cursor: 'a',
				result: 7,
				running_result: 7
			})
		});

		expect(state.resultId).toBe(7);
		expect(state.asking).toEqual({ resultId: 7, cursor: 'a' });
		expect(state.previousResultId).toBeNull();
	});

	test('carries on to the next test when the followed one ends', () => {
		let state = reduce(initialLiveTailState(null), {
			type: 'answer',
			answer: answer({
				rows: [row(1)],
				cursor: 'a',
				result: 7,
				running_result: 7
			})
		});
		state = reduce(state, {
			type: 'answer',
			answer: answer({
				rows: [row(2)],
				cursor: 'b',
				result: 7,
				complete: true,
				running_result: 8
			})
		});

		expect(state).toMatchObject({
			resultId: 8,
			previousResultId: 7,
			rows: [],
			status: 'live',
			asking: { resultId: 8, cursor: null }
		});
	});

	test('waits when the followed test ends and none runs, then picks up the next', () => {
		let state = reduce(initialLiveTailState(null), {
			type: 'answer',
			answer: answer({ rows: [row(1)], result: 7, running_result: 7 })
		});
		state = reduce(state, {
			type: 'answer',
			answer: answer({ result: 7, complete: true, running_result: null })
		});

		expect(state.status).toBe('waiting');
		expect(state.asking).toEqual({ resultId: null, cursor: null });
		expect(state.rows).toHaveLength(1);

		state = reduce(state, {
			type: 'answer',
			answer: answer({
				rows: [row(1)],
				cursor: 'c',
				result: 9,
				running_result: 9
			})
		});

		expect(state).toMatchObject({
			resultId: 9,
			previousResultId: 7,
			status: 'live',
			asking: { resultId: 9, cursor: 'c' }
		});
		expect(state.rows).toHaveLength(1);
		expect(state.received).toBe(1);
	});

	test('keeps the same state while it waits for the next test', () => {
		let state = reduce(initialLiveTailState(null), {
			type: 'answer',
			answer: answer({ rows: [row(1)], result: 7, running_result: 7 })
		});
		state = reduce(state, {
			type: 'answer',
			answer: answer({ result: 7, complete: true, running_result: null })
		});

		expect(
			reduce(state, {
				type: 'answer',
				answer: answer({ running_result: null })
			})
		).toBe(state);
	});

	test('asks again at once after carrying on', () => {
		const before = reduce(initialLiveTailState(null), {
			type: 'answer',
			answer: answer({ result: 7, running_result: 7 })
		});
		const next = answer({ result: 7, complete: true, running_result: 8 });
		const after = reduce(before, { type: 'answer', answer: next });

		expect(shouldAskAgainAtOnce(before, after, next)).toBe(true);
	});

	test('asks again at once when the tail has more rows', () => {
		const state = initialLiveTailState(null);
		const next = answer({ result: 7, running_result: 7, more: true });
		const after = reduce(state, { type: 'answer', answer: next });
		const quiet = answer({ result: 7, running_result: 7 });

		expect(shouldAskAgainAtOnce(after, after, next)).toBe(true);
		expect(shouldAskAgainAtOnce(after, after, quiet)).toBe(false);
	});
});

test('a run without a live log stops the view', () => {
	const reduce = createLiveTailReducer(true);

	expect(
		reduce(initialLiveTailState(null), { type: 'unavailable' }).status
	).toBe('unavailable');
});

test('a refused read stops the view and keeps why', () => {
	const reduce = createLiveTailReducer(false);
	const error = { status: 403 };
	const state = reduce(initialLiveTailState(5), { type: 'denied', error });

	expect(state.status).toBe('denied');
	expect(state.error).toBe(error);
});

describe('after an error, the tail is asked again', () => {
	test('when the server says', () => {
		expect(tailRetryDelayMs({ status: 503, retryAfter: 3 }, 5)).toBe(3_000);
	});

	test('later after each error in a row, up to a cap', () => {
		const delays = [1, 2, 3, 4, 5, 10].map((failures) =>
			tailRetryDelayMs({ status: 500 }, failures)
		);

		expect(delays).toEqual([
			2_000,
			4_000,
			8_000,
			16_000,
			LIVE_TAIL_MAX_BACKOFF_MS,
			LIVE_TAIL_MAX_BACKOFF_MS
		]);
	});
});

describe('agoLabel', () => {
	test('says "just now" for the first seconds', () => {
		expect(agoLabel(0)).toBe('just now');
		expect(agoLabel(4_999)).toBe('just now');
	});

	test('counts seconds, then minutes, then hours', () => {
		expect(agoLabel(5_000)).toBe('5 s ago');
		expect(agoLabel(59_999)).toBe('59 s ago');
		expect(agoLabel(60_000)).toBe('1 min ago');
		expect(agoLabel(3_599_000)).toBe('59 min ago');
		expect(agoLabel(7_200_000)).toBe('2 h ago');
	});
});

describe('paceLabel', () => {
	const now = 1_000_000;

	test('says when rows last came while the test runs', () => {
		const pace = {
			nextAt: now + 1_500,
			waitMs: 2_000,
			lastRowsAt: now - 12_000
		};

		expect(paceLabel('live', pace, false, now)).toBe('Last row 12 s ago');
	});

	test('says so before any row came', () => {
		expect(paceLabel('starting', initialLiveTailPace, false, now)).toBe(
			'Reading the log'
		);
		expect(paceLabel('live', initialLiveTailPace, false, now)).toBe(
			'No rows yet'
		);
	});

	test('says the next test is waited for', () => {
		const pace = { nextAt: now + 500, waitMs: 2_000, lastRowsAt: now - 3_000 };

		expect(paceLabel('waiting', pace, false, now)).toBe(
			'Waiting for the next test'
		);
	});

	test('counts down to the next try after an error', () => {
		const pace = { nextAt: now + 7_200, waitMs: 8_000, lastRowsAt: now };

		expect(paceLabel('live', pace, true, now)).toBe(
			'Update failed. Trying again in 8 s'
		);
		expect(paceLabel('live', { ...pace, nextAt: now - 10 }, true, now)).toBe(
			'Update failed. Trying again in 1 s'
		);
		expect(paceLabel('live', { ...pace, nextAt: null }, true, now)).toBe(
			'Update failed. Trying again'
		);
	});

	test('says nothing once no request will follow', () => {
		const pace = { nextAt: null, waitMs: 0, lastRowsAt: now };

		expect(paceLabel('ended', pace, false, now)).toBe('');
		expect(paceLabel('unavailable', pace, false, now)).toBe('');
		expect(paceLabel('denied', pace, true, now)).toBe('');
	});
});
