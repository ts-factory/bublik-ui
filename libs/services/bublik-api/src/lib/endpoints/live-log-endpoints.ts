/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: 2026 OKTET LTD */
/**
 * Everything the UI reads about a run whose log is uploaded as it is written.
 *
 * The shapes are those of section 2 of the live logs contract, which the
 * backend owns. Every field the UI depends on is read here and nowhere else,
 * so a shape change on the backend is an edit to this file only:
 *
 * - whether a run has live logs: `live_logs` on the run details, true while
 *   its raw log is in Bublik's spool and the final import has not taken it
 *   over (an interrupted run keeps it);
 * - whether a result is running: `running` on tree nodes and `/results` rows,
 *   where a running row has no obtained result;
 * - what the run has yet to run, from its execution plan: `planned` nodes of
 *   the tree and of the run stats, with ids below zero and nothing behind
 *   them, `iterations` on a planned tree test and `planned_tests` on stats;
 * - the tail endpoint, its arguments and its answer, which brings the header
 *   of a test's log with its first rows.
 */
import { z } from 'zod';
import { EndpointBuilder, FetchBaseQueryMeta } from '@reduxjs/toolkit/query';

import {
	LogHeaderBlockSchema,
	LogTableDataBaseSchema,
	NodeData,
	NodeEntity,
	RESULT_TYPE
} from '@/shared/types';

import { BUBLIK_TAG } from '../types';
import { BublikBaseQueryFn, withApiV2 } from '../config';
import { API_REDUCER_PATH } from '../constants';

/** How often run data is refetched while the run is RUNNING. */
const LIVE_RUN_POLL_MS = 5_000;

/**
 * How often the run details are refetched once the run has stopped while its
 * logs are still live: until the final import takes them over, or for good
 * for an interrupted run.
 */
const LIVE_RUN_HAND_OVER_POLL_MS = 15_000;

/** How often the live view asks the tail for new rows. */
const LIVE_TAIL_POLL_MS = 2_000;

/** Most rows the live view asks for at once (the tail allows 5000). */
const LIVE_TAIL_LIMIT = 1_000;

/** The run details' word on whether the run's logs are read from its spool. */
function readLiveLogs(details: unknown): boolean {
	return (
		typeof details === 'object' &&
		details !== null &&
		(details as { live_logs?: unknown }).live_logs === true
	);
}

/** A tree node or results row of a result that has started and not ended. */
function isRunningResult(value: unknown): boolean {
	return (
		typeof value === 'object' &&
		value !== null &&
		(value as { running?: unknown }).running === true
	);
}

/**
 * A tree node or run stats node the run has not started yet, from its
 * execution plan: its id is below zero, and it has no result, test or log, so
 * nothing may be asked of the server by its id.
 */
function isPlannedResult(value: unknown): boolean {
	return (
		typeof value === 'object' &&
		value !== null &&
		(value as { planned?: unknown }).planned === true
	);
}

/**
 * Sets `running` and `planned` on every node of a tree, so a node from an
 * older backend, which sends neither, reads as started and not running. A
 * suite the UI groups a big package's tests into runs while one of its tests
 * does: closed, it is what shows the running test. It is planned when all its
 * tests are.
 */
function markRunningTreeNodes<T extends { tree: Record<string, NodeData> }>(
	data: T | null
): T | null {
	if (!data) return data;

	const nodes = Object.values(data.tree);
	const suites = nodes.filter((node) => node.entity === NodeEntity.Suite);

	for (const node of nodes) {
		node.running = isRunningResult(node);
		node.planned = isPlannedResult(node);
	}

	for (const suite of suites) {
		suite.running = suite.children.some((id) => data.tree[id]?.running);
		suite.planned =
			suite.children.length > 0 &&
			suite.children.every((id) => data.tree[id]?.planned);
	}

	return data;
}

/**
 * Run stats without the nodes a run has yet to run: for views that match
 * nodes across runs by test and exec seqno, which planned nodes do not have.
 */
function withoutPlannedRunNodes<
	T extends { children: T[]; planned_tests?: number }
>(node: T): T {
	return {
		...node,
		planned_tests: 0,
		children: node.children
			.filter((child) => !isPlannedResult(child))
			.map(withoutPlannedRunNodes)
	};
}

/**
 * Makes a running row of `/results` parse: it has no obtained result, which
 * the row schema does not allow. The row keeps its `running` flag and gets an
 * INCOMPLETE placeholder, which the result table shows as "Running" instead.
 */
function prepareResultRows(rows: unknown): unknown {
	if (!Array.isArray(rows)) return rows;

	return rows.map((row) => {
		if (!isRunningResult(row)) return row;

		const value = row as Record<string, unknown>;
		const obtained = (value['obtained_result'] ?? {}) as Record<
			string,
			unknown
		>;

		return {
			...value,
			obtained_result: {
				...obtained,
				result_type: obtained['result_type'] ?? RESULT_TYPE.Incomplete,
				verdicts: Array.isArray(obtained['verdicts'])
					? obtained['verdicts']
					: []
			}
		};
	});
}

/** A row of the tail: a `te-log-table` data row of a log page, flat. */
type LiveTailRow = z.infer<typeof LogTableDataBaseSchema>;

/**
 * Only the line number of a row is checked: the live view orders and dedupes
 * rows by it. The rest is shown as a log page's rows are, unchecked. A row the
 * UI does not know (a new kind of log content) must not reject the answer:
 * its cursor would never be passed back, and the same rows asked for forever.
 */
function isLiveTailRow(row: unknown): row is LiveTailRow {
	return (
		typeof row === 'object' &&
		row !== null &&
		typeof (row as { line_number?: unknown }).line_number === 'number'
	);
}

const LiveTailCursorSchema = z.union([z.string(), z.number()]).nullable();

const LiveTailResponseSchema = z.object({
	rows: z.array(z.unknown()).transform((rows) => rows.filter(isLiveTailRow)),
	/** Opaque; passed back as `after`. A cursor of another result is ignored. */
	cursor: LiveTailCursorSchema.optional().default(null),
	/** The result the rows belong to; null when nothing was asked or runs. */
	result: z.number().nullable().optional().default(null),
	/** The test has ended and every row of it was returned: stop asking. */
	complete: z.boolean().optional().default(false),
	/** More rows are already there past `limit`: ask again at once. */
	more: z.boolean().optional().default(false),
	/** The test running now, or null. */
	running_result: z.number().nullable().optional().default(null),
	/**
	 * The header of the result's log page, as of its start: what the test is,
	 * its parameters and scenario, with no end, duration, verdicts or
	 * artifacts yet. Sent with the first answer for a result, when no cursor
	 * of it was passed. One the UI cannot read is dropped: the rows matter
	 * more.
	 */
	header: LogHeaderBlockSchema.nullable().optional().default(null).catch(null)
});

type LiveTailCursor = z.infer<typeof LiveTailCursorSchema>;
type LiveTailResponse = z.infer<typeof LiveTailResponseSchema>;

type LiveTailArgs = {
	runId: number | string;
	/** The result whose rows to read; none means the test running now. */
	resultId?: number | null;
	/** Rows after this cursor; none on the first call. */
	after?: LiveTailCursor;
	limit?: number;
};

function liveTailParams(
	args: LiveTailArgs
): Record<string, string | number | undefined> {
	return {
		run: args.runId,
		result: args.resultId ?? undefined,
		after: args.after ?? undefined,
		limit: args.limit ?? LIVE_TAIL_LIMIT
	};
}

function hasStatus(error: unknown, status: number): boolean {
	return (
		typeof error === 'object' &&
		error !== null &&
		'status' in error &&
		(error as { status: unknown }).status === status
	);
}

/**
 * The tail answers 404 for a run without live logs: one that never had them,
 * or one the final import has taken over. The UI stops asking then.
 */
function isNoLiveLogError(error: unknown): boolean {
	return hasStatus(error, 404);
}

/** Reading a live log was refused: signed out, or no access to the run. */
function isLiveLogDenied(error: unknown): boolean {
	return hasStatus(error, 401) || hasStatus(error, 403);
}

/**
 * A live log page answers 503 while it cannot be had now: with `Retry-After`
 * while another request builds the run's pages, without it when building
 * failed.
 */
function isPageBeingBuilt(error: unknown): boolean {
	return hasStatus(error, 503);
}

/** The `Retry-After` an error came with, in seconds; null without one. */
function retryAfterSeconds(error: unknown): number | null {
	const value =
		typeof error === 'object' && error !== null && 'retryAfter' in error
			? Number((error as { retryAfter: unknown }).retryAfter)
			: NaN;

	return Number.isFinite(value) && value > 0 ? value : null;
}

/** Keeps the `Retry-After` of a tail error, as `fetchJson` does for pages. */
function withRetryAfter(error: unknown, meta: unknown): unknown {
	const header = (
		meta as FetchBaseQueryMeta | undefined
	)?.response?.headers.get('Retry-After');
	const retryAfter = Number(header);

	return header && Number.isFinite(retryAfter) && retryAfter > 0
		? { ...(error as object), retryAfter }
		: error;
}

const liveLogEndpoints = {
	endpoints: (
		build: EndpointBuilder<BublikBaseQueryFn, BUBLIK_TAG, API_REDUCER_PATH>
	) => ({
		getLiveTail: build.query<LiveTailResponse, LiveTailArgs>({
			query: (args) => ({
				url: withApiV2('/logs/live/tail'),
				params: liveTailParams(args),
				cache: 'no-store'
			}),
			transformResponse: (response: unknown) =>
				LiveTailResponseSchema.parse(response),
			transformErrorResponse: withRetryAfter,
			// Each answer is read once, by the hook that appends it.
			keepUnusedDataFor: 0
		})
	})
};

export {
	LIVE_RUN_HAND_OVER_POLL_MS,
	LIVE_RUN_POLL_MS,
	LIVE_TAIL_LIMIT,
	LIVE_TAIL_POLL_MS,
	LiveTailResponseSchema,
	isLiveLogDenied,
	isNoLiveLogError,
	isPageBeingBuilt,
	isPlannedResult,
	isRunningResult,
	liveLogEndpoints,
	liveTailParams,
	markRunningTreeNodes,
	prepareResultRows,
	readLiveLogs,
	retryAfterSeconds,
	withoutPlannedRunNodes,
	withRetryAfter
};
export type { LiveTailArgs, LiveTailCursor, LiveTailResponse, LiveTailRow };
