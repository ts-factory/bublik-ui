/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: 2026 OKTET LTD */
import {
	memo,
	UIEvent,
	useCallback,
	useLayoutEffect,
	useRef,
	useState
} from 'react';

import { BlockLogTable } from '@/bublik/features/session-log';
import { ButtonTw, cn, Icon } from '@/shared/tailwind-ui';
import type { LiveTailRow } from '@/services/bublik-api';

import type { LiveTailStatus } from './live-tail-state';

/** How close to the bottom still counts as "at the latest row", in px. */
const AT_BOTTOM_SLACK = 48;

interface LiveRowsProps {
	rows: LiveTailRow[];
}

/**
 * The rows of a live log, in the same table the log page uses. Drawn again
 * only when the rows change: the tail answers every few seconds, mostly with
 * nothing new.
 */
const LiveRows = memo(function LiveRows({ rows }: LiveRowsProps) {
	return <BlockLogTable id="live" type="te-log-table" data={rows} />;
});

interface LiveLogViewProps {
	status: LiveTailStatus;
	rows: LiveTailRow[];
	/** Rows dropped from the top to keep the view small. */
	trimmed: number;
	/** Rows received so far, those dropped included. */
	received: number;
	/** The last error the tail answered with; polling goes on. */
	hasError?: boolean;
	/** Starts reading the tail again after it was refused. */
	onRetry?: () => void;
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
 * while the reader is at the bottom; scrolled up, it holds still, so rows
 * dropped from the top do not move what is being read, and "Jump to latest"
 * says how many rows came meanwhile. That the test is running shows in the
 * log header.
 */
function LiveLogView(props: LiveLogViewProps) {
	const { status, rows, trimmed, received, hasError, onRetry } = props;

	const scrollRef = useRef<HTMLDivElement>(null);
	const [held, setHeld] = useState<Held | null>(null);
	const isFollowing = held === null;
	const shown = held ?? { rows, trimmed, received };
	const unseen = held ? Math.max(0, received - held.received) : 0;

	const scrollToLatest = useCallback(() => {
		const el = scrollRef.current;

		if (el) el.scrollTop = el.scrollHeight;
	}, []);

	useLayoutEffect(() => {
		if (isFollowing) scrollToLatest();
	}, [isFollowing, rows, scrollToLatest]);

	const handleScroll = (event: UIEvent<HTMLDivElement>) => {
		const el = event.currentTarget;
		const atBottom =
			el.scrollHeight - el.scrollTop - el.clientHeight <= AT_BOTTOM_SLACK;

		if (atBottom && held) setHeld(null);
		if (!atBottom && !held) setHeld({ rows, trimmed, received });
	};

	const handleJumpToLatest = () => {
		setHeld(null);
		scrollToLatest();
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
			<div
				ref={scrollRef}
				className="flex-grow overflow-auto px-4 py-2"
				onScroll={handleScroll}
				role="region"
				aria-label="Live log rows"
				// Scrollable by keyboard too.
				// eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex
				tabIndex={0}
				data-testid="live-log-rows"
			>
				{shown.trimmed ? (
					<p className="mb-2 text-xs text-text-menu">
						{shown.trimmed} earlier rows are not kept here. The full log of the
						test has them once it ends.
					</p>
				) : null}
				{shown.rows.length ? (
					<LiveRows rows={shown.rows} />
				) : (
					<p className="py-6 text-sm text-center text-text-menu">
						No rows yet. They appear here as the test writes them.
					</p>
				)}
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
	);
}

export { LiveLogView, LiveRows };
export type { LiveLogViewProps };
