/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: 2026 OKTET LTD */
import { formatDistanceStrict } from 'date-fns';

import type { RunsData } from '@/shared/types';

/** The run whose report is open: what the other runs are told apart from. */
interface PickerCurrentRun {
	id: number;
	start: string;
	tags: string[];
}

interface PickerRun {
	run: RunsData;
	/** Its tags the open run does not have: what sets it apart. */
	differingTags: string[];
	sharedTagCount: number;
	/** When it started, said from the open run: "2 days before". */
	startedRelative: string;
	/** How long it ran: "1h 05m", "42s"; empty when unknown. */
	duration: string;
}

function toPickerRun(run: RunsData, current: PickerCurrentRun): PickerRun {
	const currentTags = new Set(current.tags);
	const differingTags = run.important_tags.filter(
		(tag) => !currentTags.has(tag)
	);

	return {
		run,
		differingTags,
		sharedTagCount: run.important_tags.length - differingTags.length,
		startedRelative: getStartedRelative(run.start, current.start),
		duration: formatRunDuration(run.start, run.finish)
	};
}

/** How many digits the numbers on the listed cards take at most. */
interface PickerCardColumns {
	idDigits: number;
	totalDigits: number;
	okDigits: number;
	nokDigits: number;
}

/**
 * The widths the cards share: each card keeps its numbers close together, and
 * as they are as wide on every card, they line up from card to card.
 */
function getCardColumns(items: PickerRun[]): PickerCardColumns {
	const digits = (pick: (item: PickerRun) => number) =>
		Math.max(1, ...items.map((item) => String(pick(item)).length));

	return {
		idDigits: digits((item) => item.run.id),
		totalDigits: digits((item) => item.run.stats.tests_total),
		okDigits: digits((item) => item.run.stats.tests_total_ok),
		nokDigits: digits((item) => item.run.stats.tests_total_nok)
	};
}

/** Digits of the three test counts a card of the usual width has room for. */
const CARD_RESULT_DIGITS = 14;
const PICKER_WIDTH_REM = 26;
/** About one digit of a count, in rem. */
const DIGIT_WIDTH_REM = 0.45;

/**
 * How wide the picker has to be for its cards: runs of a large suite have
 * counts that would run out of a card of the usual width.
 */
function getPickerWidth(columns: PickerCardColumns): string {
	const digits = columns.totalDigits + columns.okDigits + columns.nokDigits;
	const extra = Math.max(0, digits - CARD_RESULT_DIGITS);

	return `${PICKER_WIDTH_REM + extra * DIGIT_WIDTH_REM}rem`;
}

/** The same short form as the runs progress view. */
function formatRunDuration(start: string, finish: string): string {
	const startTime = new Date(start).getTime();
	const finishTime = new Date(finish).getTime();

	if (Number.isNaN(startTime) || Number.isNaN(finishTime)) return '';

	const totalSeconds = Math.max(0, Math.round((finishTime - startTime) / 1000));
	const hours = Math.floor(totalSeconds / 3600);
	const minutes = Math.floor((totalSeconds % 3600) / 60);
	const seconds = totalSeconds % 60;

	if (hours > 0) return `${hours}h ${String(minutes).padStart(2, '0')}m`;
	if (minutes > 0) return `${minutes}m ${String(seconds).padStart(2, '0')}s`;

	return `${seconds}s`;
}

function getStartedRelative(start: string, currentStart: string): string {
	const time = new Date(start).getTime();
	const currentTime = new Date(currentStart).getTime();

	if (Number.isNaN(time) || Number.isNaN(currentTime)) return '';
	if (time === currentTime) return 'at the same time';

	const distance = formatDistanceStrict(time, currentTime);

	return time < currentTime ? `${distance} before` : `${distance} after`;
}

/**
 * The run to compare with by default: the latest one before the open run that
 * shares the most tags with it, i.e. the previous run of the same setup.
 */
function getSuggestedRun(runs: PickerRun[], current: PickerCurrentRun) {
	const currentTime = new Date(current.start).getTime();
	const earlier = runs.filter(
		(item) => new Date(item.run.start).getTime() < currentTime
	);

	return earlier.reduce<PickerRun | undefined>((best, item) => {
		if (!best || item.sharedTagCount > best.sharedTagCount) return item;
		if (
			item.sharedTagCount === best.sharedTagCount &&
			item.run.start > best.run.start
		) {
			return item;
		}

		return best;
	}, undefined);
}

/** A run matches a search by its ID, any of its tags or its start date. */
function matchesPickerQuery(item: PickerRun, query: string): boolean {
	const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
	if (!words.length) return true;

	const haystack = [
		String(item.run.id),
		item.run.start,
		...item.run.important_tags,
		...item.run.relevant_tags
	]
		.join(' ')
		.toLowerCase();

	return words.every((word) => haystack.includes(word));
}

/** A run page, report or log of a run: `/runs/23818/report/?config=11`. */
const RUN_LINK_PATTERN = /(?:^|\/)(?:runs|log)\/(\d+)(?=[/?#]|$)/;
/** What "Copy short URL" gives: `/short/runs/<hash>`. */
const SHORT_LINK_PATTERN = /(?:^|\/)short\/[\w-]+\/[A-Za-z0-9+/_=-]+$/;

/** The run the search box names outright, by its ID or by a pasted link. */
interface PickerTypedRun {
	runId: number;
	isLink: boolean;
}

/**
 * Whether the named run can be compared with the open report:
 * - `checking`: still asking the server about it;
 * - `comparable`: it has the same report;
 * - `no-report`: it exists, but the open report is not made for it;
 * - `missing`: there is no such run;
 * - `current`: it is the open run itself;
 * - `no-run`: a link was pasted that leads to no run.
 */
type PickerTypedStatus =
	| 'checking'
	| 'comparable'
	| 'no-report'
	| 'missing'
	| 'current'
	| 'no-run';

interface PickerTyped {
	runId?: number;
	status: PickerTypedStatus;
}

function isPickerLink(query: string): boolean {
	return /^https?:\/\//i.test(query.trim()) || query.includes('/');
}

/** A short link has to be opened to learn which run it leads to. */
function isShortLink(query: string): boolean {
	return SHORT_LINK_PATTERN.test(query.trim().split(/[?#]/)[0]);
}

/**
 * The run a search names outright: a run ID ("2800", "#2800") or a pasted
 * link to a run, its report or its log.
 */
function getTypedRun(query: string): PickerTypedRun | undefined {
	const trimmed = query.trim();
	const typedId = /^#?(\d+)$/.exec(trimmed);
	const linkedId = typedId ? null : RUN_LINK_PATTERN.exec(trimmed);
	const runId = Number((typedId ?? linkedId)?.[1]);

	if (!Number.isSafeInteger(runId) || runId <= 0) return undefined;

	return { runId, isLink: Boolean(linkedId) };
}

interface TypedRunCheck {
	runId: number;
	currentRunId: number;
	/** The config of the open report. */
	configId: number;
	isChecking: boolean;
	isMissing: boolean;
	/** The configs of the reports the named run has; unknown while checking. */
	runConfigIds?: number[];
}

/**
 * Two reports are comparable when they are the same report of two runs, so
 * the named run has to have a report with the config of the open one.
 */
function getTypedRunStatus(check: TypedRunCheck): PickerTypedStatus {
	if (check.runId === check.currentRunId) return 'current';
	if (check.isChecking) return 'checking';
	if (check.isMissing) return 'missing';
	// Not known for another reason: let the comparison itself answer.
	if (!check.runConfigIds) return 'comparable';

	return check.runConfigIds.includes(check.configId)
		? 'comparable'
		: 'no-report';
}

export {
	formatRunDuration,
	getCardColumns,
	getStartedRelative,
	getPickerWidth,
	getSuggestedRun,
	getTypedRun,
	getTypedRunStatus,
	isPickerLink,
	isShortLink,
	matchesPickerQuery,
	toPickerRun
};
export type {
	PickerCardColumns,
	PickerCurrentRun,
	PickerRun,
	PickerTyped,
	PickerTypedRun,
	PickerTypedStatus
};
