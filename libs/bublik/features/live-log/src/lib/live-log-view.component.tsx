/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: 2026 OKTET LTD */
import {
	memo,
	UIEvent,
	useCallback,
	useEffect,
	useLayoutEffect,
	useMemo,
	useRef,
	useState
} from 'react';

import {
	BlockLogMeta,
	BlockLogTable,
	LogMetaContextProvider
} from '@/bublik/features/session-log';
import { ButtonTw, cn, Icon } from '@/shared/tailwind-ui';
import type { LiveTailRow } from '@/services/bublik-api';
import type { LogHeaderBlock, RunDetailsAPIResponse } from '@/shared/types';

import { LiveLogPace, prefersReducedMotion } from './live-log-pace.component';
import type { LiveTailPace, LiveTailStatus } from './live-tail-state';
import { LogPlace, readLogPlace } from './log-place';

/** How close to the bottom still counts as "at the latest row", in px. */
const AT_BOTTOM_SLACK = 48;

/** How long the view may take to glide to the latest row, in ms. */
const GLIDE_MAX_MS = 1000;

/** More new rows than this at once come in without moving. */
const ARRIVING_ROWS_MAX = 150;

/** A new row rises into place, tinted for a moment so it is told apart. */
const ROW_ARRIVES: Keyframe[] = [
	{
		opacity: 0,
		transform: 'translateY(6px)',
		backgroundColor: 'hsl(var(--colors-primary-wash))'
	},
	{
		opacity: 1,
		transform: 'translateY(0)',
		backgroundColor: 'hsl(var(--colors-primary-wash))',
		offset: 0.25
	},
	{ opacity: 1, transform: 'translateY(0)' }
];

const ROW_ARRIVES_TIMING: KeyframeAnimationOptions = {
	duration: 900,
	easing: 'ease-out'
};

/** The log of a test comes in once the first of it is read. */
const LOG_COMES_IN: Keyframe[] = [
	{ opacity: 0, transform: 'translateY(8px)' },
	{ opacity: 1, transform: 'translateY(0)' }
];

const LOG_COMES_IN_TIMING: KeyframeAnimationOptions = {
	duration: 240,
	easing: 'ease-out'
};

/** What the header of a log says of a test that has not ended. */
const RUNNING_RESULT = 'RUNNING';

/** What it says of a test that ended, until its page tells the result. */
const ENDED_RESULT = 'ENDED';

interface LiveLogHeaderProps {
	/** The header of the log, as of the start of the test. */
	header: LogHeaderBlock;
	/** The run of the test: its start dates the times of the header. */
	runDetails?: RunDetailsAPIResponse;
	/** The test has ended, and its result is not known here. */
	hasEnded?: boolean;
}

/**
 * The header of a test's log before the test has a log page: what the test
 * is, its parameters and its scenario, drawn as the page draws them, so the
 * page takes the place of the live view without moving what is read.
 */
function LiveLogHeader(props: LiveLogHeaderProps) {
	const { header, runDetails, hasEnded = false } = props;
	const result = hasEnded ? ENDED_RESULT : RUNNING_RESULT;
	const shown = useMemo<LogHeaderBlock>(
		() => ({
			...header,
			entity_model: { ...header.entity_model, result, error: undefined }
		}),
		[header, result]
	);

	return (
		<div
			className="pb-4 mb-6 font-mono border-b border-border-primary"
			data-testid="live-log-header"
		>
			<LogMetaContextProvider runDetails={runDetails}>
				<BlockLogMeta {...shown} />
			</LogMetaContextProvider>
		</div>
	);
}

interface LiveRowsProps {
	rows: LiveTailRow[];
	/** New rows rise into place; those shown first just appear. */
	animateNew?: boolean;
}

/**
 * The rows of a live log, in the same table the log page uses. Drawn again
 * only when the rows change: the tail answers every few seconds, mostly with
 * nothing new.
 */
const LiveRows = memo(function LiveRows(props: LiveRowsProps) {
	const { rows, animateNew = false } = props;
	const ref = useRef<HTMLDivElement>(null);
	/** The row elements drawn before, and whether any were. */
	const drawn = useRef({ rows: new WeakSet<Element>(), any: false });

	useLayoutEffect(() => {
		const body = ref.current?.querySelector('tbody');

		if (!body) return;

		// New rows come at the end: back from the last one to one drawn before.
		const arrived: Element[] = [];

		for (let i = body.children.length - 1; i >= 0; i--) {
			const row = body.children[i];

			if (drawn.current.rows.has(row)) break;

			drawn.current.rows.add(row);
			arrived.push(row);
		}

		const first = !drawn.current.any;

		drawn.current.any = drawn.current.any || arrived.length > 0;

		if (!animateNew || first || arrived.length > ARRIVING_ROWS_MAX) return;
		if (prefersReducedMotion()) return;

		for (const row of arrived) {
			if (typeof row.animate === 'function') {
				row.animate(ROW_ARRIVES, ROW_ARRIVES_TIMING);
			}
		}
	}, [animateNew, rows]);

	return (
		<div ref={ref}>
			<BlockLogTable id="live" type="te-log-table" data={rows} />
		</div>
	);
});

interface LiveLogViewProps {
	status: LiveTailStatus;
	/** The header of the test's log; none until the tail sends it. */
	header?: LogHeaderBlock | null;
	/** The run of the test: its start dates the times of the header. */
	runDetails?: RunDetailsAPIResponse;
	rows: LiveTailRow[];
	/** Rows dropped from the top to keep the view small. */
	trimmed: number;
	/** Rows received so far, those dropped included. */
	received: number;
	/** The last error the tail answered with; polling goes on. */
	hasError?: boolean;
	/** When rows are asked for next and when they last came. */
	pace?: LiveTailPace;
	/** Starts reading the tail again after it was refused. */
	onRetry?: () => void;
	/** The view goes: where the reader was in it, for what comes after. */
	onLeave?: (place: LogPlace) => void;
}

/** What a screen reader hears when the state of the live view changes. */
function statusAnnouncement(status: LiveTailStatus): string {
	switch (status) {
		case 'starting':
		case 'live':
			return 'The log of the running test is shown as it is written.';
		case 'waiting':
			return 'The test has ended. Waiting for the next one.';
		case 'ended':
			return 'The test has ended.';
		case 'unavailable':
			return 'This run has no live log any more.';
		case 'denied':
			return 'The live log could not be read.';
	}
}

/** What was shown when the reader scrolled up: it holds still meanwhile. */
interface Held {
	rows: LiveTailRow[];
	trimmed: number;
	received: number;
}

/**
 * The log of the running test as it is written. It keeps to the newest row
 * while the reader is at the bottom: new rows rise into place and the view
 * glides down to them. Scrolled up, it holds still, so rows dropped from the
 * top do not move what is being read, and "Jump to latest" says how many rows
 * came meanwhile. That the test is running shows in the log header; the foot
 * says when rows last came and shows the wait for the next request.
 *
 * The header of the test's log is above its rows from the start, as on the
 * log page. Nothing is drawn until the first of the log is read; it comes in
 * then.
 */
function LiveLogView(props: LiveLogViewProps) {
	const { status, rows, trimmed, received, hasError, pace, onRetry } = props;
	const { header = null, runDetails, onLeave } = props;

	const scrollRef = useRef<HTMLDivElement>(null);
	const contentRef = useRef<HTMLDivElement>(null);
	const isRead = status !== 'starting' || Boolean(header) || rows.length > 0;

	useLayoutEffect(() => {
		const content = contentRef.current;

		if (!isRead || !content || prefersReducedMotion()) return;
		if (typeof content.animate !== 'function') return;

		content.animate(LOG_COMES_IN, LOG_COMES_IN_TIMING);
	}, [isRead]);

	const [held, setHeld] = useState<Held | null>(null);
	const isFollowing = held === null;
	const shown = held ?? { rows, trimmed, received };
	const unseen = held ? Math.max(0, received - held.received) : 0;

	/** The view is gliding to the latest row by itself, until this timer. */
	const glide = useRef<ReturnType<typeof setTimeout>>();
	const lastScrollTop = useRef(0);

	const endGlide = useCallback(() => {
		clearTimeout(glide.current);
		glide.current = undefined;
	}, []);

	useEffect(() => endGlide, [endGlide]);

	/**
	 * Goes to the latest row: gliding when asked to and it is less than a
	 * screen away, at once otherwise (the first rows, a jump, reduced motion).
	 */
	const scrollToLatest = useCallback(
		(gliding: boolean) => {
			const el = scrollRef.current;

			if (!el) return;

			const away = el.scrollHeight - el.clientHeight - el.scrollTop;

			if (
				gliding &&
				away > 0 &&
				away <= el.clientHeight &&
				typeof el.scrollTo === 'function' &&
				!prefersReducedMotion()
			) {
				endGlide();
				glide.current = setTimeout(endGlide, GLIDE_MAX_MS);
				el.scrollTo({ top: el.scrollHeight, behavior: 'smooth' });

				return;
			}

			endGlide();
			el.scrollTop = el.scrollHeight;
		},
		[endGlide]
	);

	useLayoutEffect(() => {
		if (isFollowing) scrollToLatest(true);
	}, [isFollowing, rows, scrollToLatest]);

	// Read as the view goes, while its rows are still drawn.
	const leave = useRef({ onLeave, isFollowing });

	leave.current = { onLeave, isFollowing };

	useLayoutEffect(() => {
		const view = scrollRef.current;

		return () => {
			const { onLeave, isFollowing } = leave.current;

			if (view && onLeave) onLeave(readLogPlace(view, isFollowing));
		};
	}, []);

	const handleScroll = (event: UIEvent<HTMLDivElement>) => {
		const el = event.currentTarget;
		const atBottom =
			el.scrollHeight - el.scrollTop - el.clientHeight <= AT_BOTTOM_SLACK;
		const wentUp = el.scrollTop < lastScrollTop.current - 1;

		lastScrollTop.current = el.scrollTop;

		if (atBottom) {
			endGlide();
			if (held) setHeld(null);

			return;
		}

		// On its way down by itself the view is not at the bottom yet: only
		// the reader going up holds it then.
		if (glide.current !== undefined && !wentUp) return;

		endGlide();
		if (!held) setHeld({ rows, trimmed, received });
	};

	const handleJumpToLatest = () => {
		setHeld(null);
		scrollToLatest(false);
	};

	return (
		<div
			className="relative flex flex-col h-full"
			data-testid="live-log-view"
			data-live-status={status}
			data-following={isFollowing ? 'true' : 'false'}
		>
			<p className="sr-only" role="status">
				{statusAnnouncement(status)}
			</p>
			{status === 'denied' ? (
				<div
					className="flex items-center gap-2 px-4 py-1.5 text-xs text-text-menu border-b border-border-primary"
					role="alert"
					data-testid="live-log-denied"
				>
					<span>
						The live log could not be read: you may have been signed out, or
						have no access to this run.
					</span>
					{onRetry ? (
						<ButtonTw variant="secondary" size="xss" onClick={onRetry}>
							<Icon name="Refresh" className="mr-1" />
							Try again
						</ButtonTw>
					) : null}
				</div>
			) : hasError ? (
				<p
					className="px-4 py-1.5 text-xs text-text-menu border-b border-border-primary"
					role="status"
					data-testid="live-log-error"
				>
					The last update of the live log failed; retrying.
				</p>
			) : null}
			<div className="relative flex flex-col flex-grow min-h-0">
				<div
					ref={scrollRef}
					className="flex-grow overflow-auto p-4 [overflow-anchor:none]"
					onScroll={handleScroll}
					role="region"
					aria-label="Live log rows"
					// Scrollable by keyboard too.
					// eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex
					tabIndex={0}
					data-testid="live-log-rows"
				>
					{isRead ? (
						<div ref={contentRef}>
							{header ? (
								<LiveLogHeader header={header} runDetails={runDetails} />
							) : null}
							{shown.trimmed ? (
								<p className="mb-2 text-xs text-text-menu">
									{shown.trimmed} earlier rows are not kept here. The full log
									of the test has them once it ends.
								</p>
							) : null}
							{shown.rows.length ? (
								<LiveRows rows={shown.rows} animateNew />
							) : (
								<p className="py-6 text-sm text-center text-text-menu">
									No rows yet. They appear here as the test writes them.
								</p>
							)}
						</div>
					) : null}
				</div>
				{!isFollowing ? (
					<ButtonTw
						variant="primary"
						size="xs"
						className={cn('absolute bottom-6 left-1/2 -translate-x-1/2 shadow')}
						onClick={handleJumpToLatest}
						data-testid="live-log-jump-to-latest"
					>
						<Icon name="ArrowShortSmall" className="mr-1" />
						{unseen ? `Jump to latest (${unseen} new)` : 'Jump to latest'}
					</ButtonTw>
				) : null}
			</div>
			{pace ? (
				<LiveLogPace status={status} pace={pace} hasError={hasError} />
			) : null}
		</div>
	);
}

export { LiveLogHeader, LiveLogView, LiveRows };
export type { LiveLogHeaderProps, LiveLogViewProps };
