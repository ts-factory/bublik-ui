/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: 2026 OKTET LTD */
import { isPageBeingBuilt, retryAfterSeconds } from '@/services/bublik-api';
import { NodeEntity } from '@/shared/types';

/**
 * What the log panel is asked to show:
 * - `run`: the run's own log;
 * - `package`: a package or session, ended or not;
 * - `running`: a test that has started and not ended;
 * - `ended`: a test that has ended;
 * - `unknown`: a result the run's tree does not show (yet), as a test that has
 *   just started is until the tree is refetched.
 *
 * Only a running test is shown live: the panel stays on what was opened and
 * never moves on to the test running now by itself.
 */
type LogTarget = 'run' | 'package' | 'running' | 'ended' | 'unknown';

/**
 * What the log panel shows for a result of a run that is still going, or
 * whose logs are still read from Bublik's spool (an interrupted live run):
 * - `page`: the result's log page, as for a finished run;
 * - `live`: the live view, rows appearing as they are written;
 * - `building`: the page is being built; its rows meanwhile, as plain lines;
 * - `not-yet`: no log to show yet;
 * - `loading`: the page is on its way.
 */
type RunningLogView = 'page' | 'live' | 'building' | 'not-yet' | 'loading';

interface RunState {
	/** The run is RUNNING. */
	isRunning: boolean;
	/** The run's log is read from Bublik's spool. */
	hasLiveLogs: boolean;
}

/** Whether the run's tree, which tells what a result is, has been read. */
type TreeStatus = 'loading' | 'ready' | 'failed';

interface RunningLogInput extends RunState {
	target: LogTarget;
	tree: TreeStatus;
	page: { isLoading: boolean; hasData: boolean; error: unknown };
}

/** The status of the run's tree, from its query. */
function getTreeStatus(query: {
	hasData: boolean;
	isError: boolean;
	isSuccess: boolean;
}): TreeStatus {
	if (query.hasData) return 'ready';

	// A tree that came back empty is no better than one that failed.
	return query.isError || query.isSuccess ? 'failed' : 'loading';
}

function getLogTarget(
	resultId: number | null,
	node: { entity?: string; running?: boolean } | undefined,
	endedIds: ReadonlySet<number>
): LogTarget {
	if (resultId === null) return 'run';
	if (node === undefined) return 'unknown';
	if (node.entity !== undefined && node.entity !== NodeEntity.Test) {
		return 'package';
	}
	if (endedIds.has(resultId)) return 'ended';

	return node.running ? 'running' : 'ended';
}

/**
 * The live view of a running test needs no page. The run's log and its
 * packages are pages even while they run: what the log holds of them so far.
 * A result the tree does not show yet waits for it while the run goes: asked
 * for now, a test that has just started would be a page of its first rows,
 * marked INCOMPLETE.
 */
function needsLogPage(run: RunState, target: LogTarget): boolean {
	if (target === 'unknown') return !run.isRunning;

	return !(run.isRunning && run.hasLiveLogs && target === 'running');
}

function getRunningLogView(input: RunningLogInput): RunningLogView {
	const { hasLiveLogs, target, page } = input;

	// Not in the tree read so far: shown once a refetched tree has it.
	if (target === 'unknown' && input.isRunning) {
		return input.tree === 'loading' ? 'loading' : 'not-yet';
	}
	if (!needsLogPage(input, target)) return 'live';
	if (page.hasData) return 'page';
	if (page.isLoading) return 'loading';
	if (hasLiveLogs && isPageBeingBuilt(page.error)) return 'building';

	return 'not-yet';
}

/** First wait before asking again for a page whose build failed, in s. */
const PAGE_RETRY_FIRST_S = 5;
/** Longest wait between two tries of a page whose build failed, in s. */
const PAGE_RETRY_MAX_S = 60;
/** Builds of a page failed in a row before the panel stops asking. */
const PAGE_RETRY_MAX_FAILURES = 4;

/**
 * When to ask again for a page that answered 503, in seconds, or null to stop
 * and let the reader try again. While the run's pages are busy, the server
 * says when, with `Retry-After`. A page whose build failed is asked for less
 * and less often, as each try runs TE's tools on the server again:
 * `failures` counts those failed builds in a row, this one included.
 */
function pageRetryDelaySeconds(
	error: unknown,
	failures: number
): number | null {
	const retryAfter = retryAfterSeconds(error);

	if (retryAfter !== null) return retryAfter;
	if (failures >= PAGE_RETRY_MAX_FAILURES) return null;

	return Math.min(
		PAGE_RETRY_FIRST_S * 2 ** Math.max(0, failures - 1),
		PAGE_RETRY_MAX_S
	);
}

export {
	getLogTarget,
	getRunningLogView,
	getTreeStatus,
	needsLogPage,
	PAGE_RETRY_MAX_FAILURES,
	pageRetryDelaySeconds
};
export type {
	LogTarget,
	RunningLogInput,
	RunningLogView,
	RunState,
	TreeStatus
};
