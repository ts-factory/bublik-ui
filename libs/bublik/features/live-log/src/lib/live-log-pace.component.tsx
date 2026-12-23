/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: 2026 OKTET LTD */
import { useEffect, useRef, useState } from 'react';

import { LIVE_TAIL_POLL_MS } from '@/services/bublik-api';
import { cn } from '@/shared/tailwind-ui';

import {
	paceLabel,
	type LiveTailPace,
	type LiveTailStatus
} from './live-tail-state';

const RING_RADIUS = 5;
const RING_LENGTH = 2 * Math.PI * RING_RADIUS;

/** Whether the reader asked the system for less motion. */
function prefersReducedMotion(): boolean {
	return (
		typeof window !== 'undefined' &&
		typeof window.matchMedia === 'function' &&
		window.matchMedia('(prefers-reduced-motion: reduce)').matches
	);
}

/** The time now, read again every `everyMs`. */
function useNow(everyMs: number): number {
	const [now, setNow] = useState(() => Date.now());

	useEffect(() => {
		const timer = setInterval(() => setNow(Date.now()), everyMs);

		return () => clearInterval(timer);
	}, [everyMs]);

	return now;
}

interface NextRequestRingProps {
	pace: LiveTailPace;
}

/**
 * A ring that closes as the next request for rows comes nearer, and pulses
 * while the request is under way. With reduced motion it stays closed.
 */
function NextRequestRing({ pace }: NextRequestRingProps) {
	const ref = useRef<SVGCircleElement>(null);
	const { nextAt, waitMs } = pace;

	useEffect(() => {
		const circle = ref.current;

		if (!circle || nextAt === null || waitMs <= 0) return;
		if (prefersReducedMotion() || typeof circle.animate !== 'function') return;

		const left = nextAt - Date.now();

		if (left <= 0) return;

		// The wait may be part over already: start where it stands.
		const open = RING_LENGTH * Math.min(1, left / waitMs);
		const animation = circle.animate(
			[{ strokeDashoffset: open }, { strokeDashoffset: 0 }],
			{ duration: left, easing: 'linear', fill: 'forwards' }
		);

		return () => animation.cancel();
	}, [nextAt, waitMs]);

	return (
		<svg
			viewBox="0 0 14 14"
			className="flex-shrink-0 -rotate-90 size-3.5"
			aria-hidden
			data-testid="live-log-next-request"
			data-waiting={nextAt === null ? 'false' : 'true'}
		>
			<circle
				cx="7"
				cy="7"
				r={RING_RADIUS}
				fill="none"
				strokeWidth="2"
				className="stroke-border-primary"
			/>
			<circle
				ref={ref}
				cx="7"
				cy="7"
				r={RING_RADIUS}
				fill="none"
				strokeWidth="2"
				strokeLinecap="round"
				strokeDasharray={RING_LENGTH}
				strokeDashoffset={0}
				className={cn(
					'stroke-primary',
					nextAt === null && 'animate-pulse motion-reduce:animate-none'
				)}
			/>
		</svg>
	);
}

interface LiveLogPaceProps {
	status: LiveTailStatus;
	pace: LiveTailPace;
	hasError?: boolean;
}

/**
 * The foot of the live view: when rows last came, and a ring for the wait
 * until rows are asked for again, so a quiet test is not taken for a view
 * that stopped. Gone once nothing more will be asked.
 */
function LiveLogPace({ status, pace, hasError = false }: LiveLogPaceProps) {
	const now = useNow(1000);
	const label = paceLabel(status, pace, hasError, now);

	if (!label) return null;

	return (
		<div
			className="flex items-center gap-2 px-4 py-1 text-xs border-t text-text-menu border-border-primary"
			title={`New rows are asked for every ${LIVE_TAIL_POLL_MS / 1000} s`}
			data-testid="live-log-pace"
		>
			<NextRequestRing pace={pace} />
			<span className="tabular-nums">{label}</span>
		</div>
	);
}

export { LiveLogPace, prefersReducedMotion };
export type { LiveLogPaceProps };
