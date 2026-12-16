/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: 2026 OKTET LTD */
import { useEffect, useState } from 'react';

import { cn } from '@/shared/tailwind-ui';

/** How long since `start`, as m:ss or h:mm:ss; empty for a bad date. */
function formatElapsed(start: string, now: number): string {
	const from = Date.parse(start);

	if (Number.isNaN(from)) return '';

	const seconds = Math.max(0, Math.floor((now - from) / 1000));
	const h = Math.floor(seconds / 3600);
	const m = Math.floor((seconds % 3600) / 60);
	const s = String(seconds % 60).padStart(2, '0');

	return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${s}` : `${m}:${s}`;
}

/** The time now, a new value every second. */
function useNow(): number {
	const [now, setNow] = useState(() => Date.now());

	useEffect(() => {
		const timer = setInterval(() => setNow(Date.now()), 1000);

		return () => clearInterval(timer);
	}, []);

	return now;
}

/**
 * The obtained result of an iteration still running: none yet, so how long
 * it has run, in the running colour.
 */
function RunningResultBadge({ start }: { start?: string | null }) {
	const now = useNow();
	const elapsed = start ? formatElapsed(start, now) : '';

	return (
		<span
			className="inline-flex items-center gap-1.5 rounded px-2 py-0.5 bg-bg-running/10 text-bg-running text-[0.6875rem] font-semibold uppercase tracking-wide leading-[0.875rem] whitespace-nowrap"
			data-testid="result-running"
		>
			<span className="relative inline-flex size-1.5" aria-hidden>
				<span className="absolute inline-flex h-full w-full rounded-full bg-bg-running opacity-60 animate-ping motion-reduce:animate-none" />
				<span className="relative inline-flex size-1.5 rounded-full bg-bg-running" />
			</span>
			Running
			{elapsed ? (
				<span className="tabular-nums tracking-normal">· {elapsed}</span>
			) : null}
		</span>
	);
}

/** The few words of a test's iterations yet to run; none if none. */
function getPendingIterationsLabel(
	testName: string,
	count: number | undefined
): string | null {
	if (!count || count <= 0) return null;

	return `${count} more ${
		count === 1 ? 'iteration' : 'iterations'
	} of ${testName} to run · parameters shown when each starts`;
}

/**
 * After a running test's iterations in the result table: those it has yet to
 * run, as one row, as nothing but their count is known before they start.
 */
function PendingIterationsRow({
	label,
	className
}: {
	label: string;
	className?: string;
}) {
	return (
		<div
			className={cn(
				'col-span-full mt-1 rounded-md border border-dashed border-text-menu/35 bg-badge-0 px-3.5 py-2.5 text-xs font-medium text-text-menu',
				className
			)}
			data-testid="result-table-pending"
		>
			{label}
		</div>
	);
}

export {
	formatElapsed,
	getPendingIterationsLabel,
	PendingIterationsRow,
	RunningResultBadge
};
