/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: 2026 OKTET LTD */
import { useCallback, useEffect, useLayoutEffect, useRef } from 'react';

import { useRunLiveState, useRunningResults } from '@/services/bublik-api';

import { useLogPage } from './log-page';

/**
 * The name the log panel goes by in a view transition while the running test
 * is followed: the old log leaves and the new one comes in by it. The styles
 * are in the app's `tailwind.css`.
 */
const LOG_FOLLOW_TRANSITION_NAME = 'live-log';

/** On the document while the log moves on to the next test. */
const LOG_FOLLOW_TRANSITION_CLASS = 'log-follow-transition';

/** How long the new log may take to be drawn before it is shown as it is. */
const COMMIT_TIMEOUT_MS = 400;

interface FollowMoveInput {
	isFollowing: boolean;
	/** The result whose log is shown; none for the run's own log. */
	focusId: string | number | null;
	/** The test running now; none between two tests. */
	runningId: string | number | null | undefined;
}

/**
 * The result whose log following opens next, or null to stay. Between two
 * tests, and once the run is over, the log of the last one stays.
 */
function getFollowMove(input: FollowMoveInput): string | null {
	const { isFollowing, focusId, runningId } = input;

	if (!isFollowing || runningId === null || runningId === undefined) {
		return null;
	}

	return String(runningId) === String(focusId ?? '') ? null : String(runningId);
}

function prefersReducedMotion(): boolean {
	return (
		typeof window !== 'undefined' &&
		typeof window.matchMedia === 'function' &&
		window.matchMedia('(prefers-reduced-motion: reduce)').matches
	);
}

/**
 * Runs a change of the shown log as a view transition, where the browser has
 * them: the log shown leaves and the next one comes in, and the rest of the
 * page changes at once. The browser takes its picture of the new log when
 * `focusId` has changed on the page, or after `COMMIT_TIMEOUT_MS`.
 */
function useLogTransition(focusId: string | number | null) {
	/** Tells the browser the new log is drawn. */
	const committed = useRef<(() => void) | null>(null);
	const running = useRef(0);

	useLayoutEffect(() => {
		committed.current?.();
		committed.current = null;
	}, [focusId]);

	return useCallback((change: () => void) => {
		if (
			typeof document.startViewTransition !== 'function' ||
			document.hidden ||
			prefersReducedMotion()
		) {
			change();

			return;
		}

		const root = document.documentElement;

		running.current += 1;
		root.classList.add(LOG_FOLLOW_TRANSITION_CLASS);

		const transition = document.startViewTransition(
			() =>
				new Promise<void>((resolve) => {
					committed.current = resolve;
					setTimeout(resolve, COMMIT_TIMEOUT_MS);
					change();
				})
		);

		// A transition cut short by the next one is no error.
		transition.finished
			.catch(() => undefined)
			.finally(() => {
				running.current -= 1;

				if (running.current === 0) {
					root.classList.remove(LOG_FOLLOW_TRANSITION_CLASS);
				}
			});
	}, []);
}

/**
 * Keeps the log on the test running now while the "Running" toggle of the
 * tree header is on: it opens the log of each test as it starts, the old one
 * leaving and the new one coming in. Between two tests the last one stays.
 * Opening another log by hand turns it off (see `useLogPage`), and so does
 * the end of the run. Call it once per log page.
 */
function useFollowRunningTest(runId: string | number | null | undefined) {
	const { focusId, isFollowing, follow, stopFollowing } = useLogPage();
	const { details, isRunning } = useRunLiveState(runId);
	const runningId = useRunningResults(runId).tests[0]?.id;
	const move = getFollowMove({ isFollowing, focusId, runningId });
	const transition = useLogTransition(focusId);
	const hasRunEnded = Boolean(details) && !isRunning;

	useEffect(() => {
		if (move === null) return;

		transition(() => follow(move, { replace: true }));
	}, [follow, move, transition]);

	useEffect(() => {
		if (isFollowing && hasRunEnded) stopFollowing();
	}, [hasRunEnded, isFollowing, stopFollowing]);

	return { isFollowing };
}

export { getFollowMove, LOG_FOLLOW_TRANSITION_NAME, useFollowRunningTest };
export type { FollowMoveInput };
