/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: 2026 OKTET LTD */
import {
	MutableRefObject,
	ReactNode,
	useCallback,
	useEffect,
	useLayoutEffect,
	useRef,
	useState
} from 'react';

import { retryAfterSeconds, useRunLiveState } from '@/services/bublik-api';
import { NodeData, RunDetailsAPIResponse } from '@/shared/types';
import { ButtonTw, Icon, RunningIndicator } from '@/shared/tailwind-ui';
import { SessionLoading } from '@/bublik/features/session-log';
import { BublikEmptyState } from '@/bublik/features/ui-state';

import {
	LiveLogHeader,
	LiveLogView,
	LiveRows
} from './live-log-view.component';
import { LogPlace, restoreLogPlace, scrollParentOf } from './log-place';
import { prefersReducedMotion } from './live-log-pace.component';
import {
	getLogTarget,
	getRunningLogView,
	LogTarget,
	needsLogPage,
	pageRetryDelaySeconds,
	TreeStatus
} from './running-log-state';
import { useLiveTail } from './use-live-tail';

interface UseRunningRunLogOptions {
	runId: number | string | null | undefined;
	/** The result whose log is shown; none for the run's own log. */
	resultId: number | null;
	/** The result's node in the run's tree. */
	node?: NodeData;
	/** Whether the run's tree has been read; see `getTreeStatus`. */
	tree: TreeStatus;
}

/**
 * The state of a result's log in a run that may still be going. `isLive` says
 * the log is shown by `RunningRunLog`: the run is RUNNING, or its logs are
 * still read from Bublik's spool. Callers ask for the log page only when
 * `fetchPage` says so: the live view of a running test does not need it.
 */
function useRunningRunLog(options: UseRunningRunLogOptions) {
	const { runId, resultId, node, tree } = options;
	const live = useRunLiveState(runId);
	const [endedIds, setEndedIds] = useState<ReadonlySet<number>>(
		() => new Set()
	);
	const target = getLogTarget(resultId, node, endedIds);
	const fetchPage = needsLogPage(live, target);
	const tailResultId = target === 'running' ? resultId : null;

	// The tail says a test ended before the refetched tree does.
	const markEnded = useCallback((id: number) => {
		setEndedIds((ids) => (ids.has(id) ? ids : new Set(ids).add(id)));
	}, []);

	return {
		...live,
		isLive: live.isRunning || live.hasLiveLogs,
		target,
		tree,
		fetchPage,
		tailResultId,
		markEnded
	};
}

interface LiveLogContainerProps {
	runId: number | string;
	/** The running test whose log is shown. */
	resultId: number;
	/** The run of the test: its start dates the times of the log's header. */
	runDetails?: RunDetailsAPIResponse;
	onTestEnded?: (resultId: number) => void;
	/** The run is past the shown test: it ended, or another one runs now. */
	onRunMovedOn?: () => void;
	/** The view goes: where the reader was in it. */
	onLeave?: (place: LogPlace) => void;
}

function LiveLogContainer(props: LiveLogContainerProps) {
	const { runId, resultId, runDetails, onTestEnded, onRunMovedOn, onLeave } =
		props;
	const tail = useLiveTail({ runId, resultId });
	// The tail names the test running now with every answer, which is sooner
	// than the tree is read again.
	const hasMovedOn =
		tail.status === 'ended' ||
		(tail.runningResult !== null && tail.runningResult !== resultId);

	useEffect(() => {
		if (tail.status === 'ended') onTestEnded?.(resultId);
	}, [onTestEnded, resultId, tail.status]);

	// Told once, whatever the callback is by then.
	const movedOn = useRef(onRunMovedOn);

	movedOn.current = onRunMovedOn;

	useEffect(() => {
		if (hasMovedOn) movedOn.current?.();
	}, [hasMovedOn]);

	return (
		<LiveLogView
			status={tail.status}
			header={tail.header}
			runDetails={runDetails}
			rows={tail.rows}
			trimmed={tail.trimmed}
			received={tail.received}
			hasError={Boolean(tail.error)}
			pace={tail.pace}
			onRetry={tail.retry}
			onLeave={onLeave}
		/>
	);
}

interface PageBeingBuiltProps {
	runId: number | string;
	/** The result whose rows to show; none for the run's own page. */
	resultId: number | null;
	/** The run of the result: its start dates the times of the log's header. */
	runDetails?: RunDetailsAPIResponse;
	/** The error the page answered with; its Retry-After paces the retries. */
	error: unknown;
	onRetry: () => void;
}

/**
 * Asks for a page again after each 503 it answers with: when the server says,
 * while the run's pages are busy, or less and less often when building the
 * page failed, until the reader is left to try again.
 */
function usePageRetries(error: unknown, onRetry: () => void) {
	const failures = useRef(0);
	const counted = useRef<unknown>(undefined);
	const [gaveUp, setGaveUp] = useState(false);

	useEffect(() => {
		// Each answer is counted once, however often the effect runs for it.
		if (counted.current !== error) {
			counted.current = error;
			failures.current =
				retryAfterSeconds(error) === null ? failures.current + 1 : 0;
		}

		const delay = pageRetryDelaySeconds(error, failures.current);

		setGaveUp(delay === null);

		if (delay === null) return;

		const timer = setTimeout(onRetry, delay * 1000);

		return () => clearTimeout(timer);
	}, [error, onRetry]);

	const tryAgain = useCallback(() => {
		failures.current = 0;
		setGaveUp(false);
		onRetry();
	}, [onRetry]);

	return { gaveUp, tryAgain };
}

/**
 * A finished test's page is being built from the live log. Its header and
 * rows are read from the tail at once, the rows as plain lines, and the page
 * is asked for again when the server said to; it replaces them when it is
 * ready. When it cannot be built, the reader can try again; the rows stay.
 */
function PageBeingBuilt(props: PageBeingBuiltProps) {
	const { runId, resultId, runDetails, error, onRetry } = props;
	const tail = useLiveTail({ runId, resultId, enabled: resultId !== null });
	const { gaveUp, tryAgain } = usePageRetries(error, onRetry);

	return (
		<div className="flex flex-col gap-2 p-4" data-testid="live-log-quick-rows">
			<div
				className="flex items-center gap-2 px-3 py-2 text-sm rounded bg-primary-wash text-text-primary"
				role="status"
				data-testid={gaveUp ? 'live-log-page-failed' : undefined}
			>
				{gaveUp ? (
					<>
						<span>
							{resultId === null
								? 'The page of this log could not be built.'
								: 'The full page of this log could not be built. These are its rows as plain lines.'}
						</span>
						<ButtonTw variant="secondary" size="xs" onClick={tryAgain}>
							<Icon name="Refresh" className="mr-1.5" />
							Try again
						</ButtonTw>
					</>
				) : (
					<>
						<RunningIndicator aria-hidden />
						<span>
							{resultId === null
								? 'The page of this log is being built. It opens here when it is ready.'
								: 'The full page of this log is being built. Meanwhile, these are its rows as plain lines; the page replaces them when it is ready.'}
						</span>
					</>
				)}
			</div>
			{resultId !== null && tail.header ? (
				<LiveLogHeader header={tail.header} runDetails={runDetails} hasEnded />
			) : null}
			{resultId === null ? null : tail.rows.length ? (
				<LiveRows rows={tail.rows} />
			) : (
				<SessionLoading />
			)}
		</div>
	);
}

interface LogNotYetProps {
	isRunning: boolean;
	hasLiveLogs: boolean;
	target: LogTarget;
	tree?: TreeStatus;
	onRetry?: () => void;
}

function notYetDescription(props: LogNotYetProps): string {
	const { isRunning, hasLiveLogs, target, tree } = props;

	if (target === 'unknown') {
		return tree === 'failed'
			? 'The tree of this run could not be read, so this result cannot be shown yet. It is read again while the run goes on.'
			: 'This result is not in the tree of this run yet. Its log shows here once the run gets to it.';
	}

	if (hasLiveLogs) {
		// A run that has just finished keeps its live logs until the final
		// import; an interrupted one, for good.
		return isRunning
			? 'The run is still going and the log of this result is not available yet.'
			: 'The run is no longer going, and its final logs are not here yet. What it uploaded so far has no log of this result.';
	}

	if (target === 'run') {
		return 'This run is still going. Its logs are published when it ends; results appear as tests finish.';
	}

	return target === 'package'
		? 'This run is still going. Its logs are published when it ends, this package’s with them.'
		: 'This run is still going. Its logs are published when it ends, this test’s with them.';
}

/** A result of a running run that has no log to show yet. */
function LogNotYet(props: LogNotYetProps) {
	const { hasLiveLogs, onRetry } = props;

	return (
		<div
			className="flex items-center justify-center w-full h-full"
			data-testid="live-log-not-yet"
			data-has-live-logs={hasLiveLogs ? 'true' : 'false'}
		>
			<BublikEmptyState
				title="No log yet"
				description={notYetDescription(props)}
				iconName="TimeCircle"
			>
				{onRetry ? (
					<ButtonTw variant="secondary" size="xs" onClick={onRetry}>
						<Icon name="Refresh" className="mr-1.5" />
						Try again
					</ButtonTw>
				) : null}
			</BublikEmptyState>
		</div>
	);
}

interface RunningRunLogProps {
	runId: number | string;
	resultId: number | null;
	state: ReturnType<typeof useRunningRunLog>;
	page: {
		hasData: boolean;
		isLoading: boolean;
		error: unknown;
		refetch: () => void;
	};
	/** The run is past the shown test: what lists its tests is read again. */
	onRunMovedOn?: () => void;
	/** The log page, as for a finished run. */
	children: ReactNode;
}

/** How long a test's page is kept at the reader's place once shown, in ms. */
const PLACE_SETTLES_MS = 2000;

/**
 * Longest a test's page or rows stay hidden while the row the reader was at
 * is not drawn yet, in ms: then they are shown wherever they are.
 */
const PLACE_WAIT_MS = 1200;

/** The fade the page comes in with, once at the reader's place. */
const PLACE_FADE: Keyframe[] = [{ opacity: 0 }, { opacity: 1 }];
const PLACE_FADE_TIMING: KeyframeAnimationOptions = {
	duration: 180,
	easing: 'ease-out'
};

/** The events of a reader moving the log by themselves. */
const READER_MOVES = ['wheel', 'touchstart', 'keydown', 'pointerdown'] as const;

interface KeepsPlaceProps {
	/** Where the reader was in the live view; taken once the page settles. */
	place: MutableRefObject<LogPlace | null>;
	/** The page of the test: it is kept there for a moment, then let go. */
	isPage?: boolean;
	children: ReactNode;
}

/**
 * Opens what replaces the live view of a test where the reader was in it:
 * the log body it is drawn in starts at the top. It is hidden until the row
 * the reader was at is drawn and put back where it was on the screen, then
 * fades in, so the log does not jump from its top to there. It is kept there
 * as it grows (its rows come in, its tables are drawn), until the reader
 * moves it or, for the page, a moment after it is shown.
 */
function KeepsPlace(props: KeepsPlaceProps) {
	const { place, isPage = false, children } = props;
	const ref = useRef<HTMLDivElement>(null);
	// Hidden at first: the live view it replaces leaves (and says where the
	// reader was) as this is drawn, so only its effect knows. Shown at once,
	// before it is painted, when there is no place to keep.
	const [isShown, setShown] = useState(false);

	useLayoutEffect(() => {
		const content = ref.current;
		const view = content ? scrollParentOf(content) : null;

		if (!content || !view || !place.current) {
			setShown(true);

			return;
		}

		let shown = false;
		let settle: ReturnType<typeof setTimeout> | undefined;
		const show = () => {
			if (shown) return;
			shown = true;
			clearTimeout(wait);
			setShown(true);
			if (isPage) settle = setTimeout(forget, PLACE_SETTLES_MS);
			if (!prefersReducedMotion() && typeof content.animate === 'function') {
				content.animate(PLACE_FADE, PLACE_FADE_TIMING);
			}
		};
		const apply = () => {
			if (place.current && restoreLogPlace(content, place.current)) show();
		};
		const observer =
			typeof ResizeObserver === 'function' ? new ResizeObserver(apply) : null;
		const stop = () => {
			observer?.disconnect();
			clearTimeout(wait);
			clearTimeout(settle);
			READER_MOVES.forEach((type) => view.removeEventListener(type, forget));
		};
		const forget = () => {
			place.current = null;
			stop();
			show();
		};
		const wait = setTimeout(show, PLACE_WAIT_MS);

		apply();
		observer?.observe(content);
		READER_MOVES.forEach((type) =>
			view.addEventListener(type, forget, { passive: true })
		);

		return stop;
	}, [isPage, place]);

	return (
		<div ref={ref} style={isShown ? undefined : { opacity: 0 }}>
			{children}
		</div>
	);
}

/**
 * A result's log while its run is RUNNING: the live view of the running test,
 * the page of a finished one (its rows while the page is built), or a "no log
 * yet" state when there is nothing to read until the run ends.
 */
function RunningRunLog(props: RunningRunLogProps) {
	const { runId, resultId, state, page, onRunMovedOn, children } = props;
	const view = getRunningLogView({ ...state, page });
	// Where the reader was in the live view of the test, for its page.
	const place = useRef<LogPlace | null>(null);
	const handleLeave = useCallback((at: LogPlace) => {
		place.current = at;
	}, []);
	// The test last shown live. Once it ends, its live view, with all its
	// rows, stays while its page is read or built, and goes only when the page
	// can take its place: rather than an empty panel or the page's first rows.
	const lastLive = useRef<number | null>(null);

	if (view === 'live') lastLive.current = state.tailResultId;

	if (
		(view === 'loading' || view === 'building') &&
		resultId !== null &&
		lastLive.current === resultId
	) {
		return (
			<LiveLogContainer
				key={resultId}
				runId={runId}
				resultId={resultId}
				runDetails={state.details}
				onTestEnded={state.markEnded}
				onRunMovedOn={onRunMovedOn}
				onLeave={handleLeave}
			/>
		);
	}

	switch (view) {
		case 'live':
			// Only a running test is shown live, so the tail has its result.
			return state.tailResultId === null ? null : (
				<LiveLogContainer
					key={state.tailResultId}
					runId={runId}
					resultId={state.tailResultId}
					runDetails={state.details}
					onTestEnded={state.markEnded}
					onRunMovedOn={onRunMovedOn}
					onLeave={handleLeave}
				/>
			);
		case 'page':
			return (
				<KeepsPlace place={place} isPage>
					{children}
				</KeepsPlace>
			);
		case 'loading':
			return <SessionLoading />;
		case 'building':
			return (
				<KeepsPlace place={place}>
					<PageBeingBuilt
						runId={runId}
						resultId={resultId}
						runDetails={state.details}
						error={page.error}
						onRetry={page.refetch}
					/>
				</KeepsPlace>
			);
		case 'not-yet':
			return (
				<LogNotYet
					isRunning={state.isRunning}
					hasLiveLogs={state.hasLiveLogs}
					target={state.target}
					tree={state.tree}
					// A page not asked for cannot be asked for again.
					onRetry={state.fetchPage ? page.refetch : undefined}
				/>
			);
	}
}

export {
	LiveLogContainer,
	LogNotYet,
	PageBeingBuilt,
	RunningRunLog,
	useRunningRunLog
};
export type { RunningRunLogProps, UseRunningRunLogOptions };
