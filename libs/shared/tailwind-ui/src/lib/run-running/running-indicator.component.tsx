/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: 2026 OKTET LTD */
import { ComponentPropsWithoutRef } from 'react';

import { cn } from '../utils';

interface RunningIndicatorProps extends ComponentPropsWithoutRef<'span'> {
	/** Shown next to the dot; without it the dot carries it for screen readers. */
	label?: string;
	size?: 'sm' | 'md';
}

/**
 * Marks something that is going on right now: the test a run is executing,
 * or a run still in progress. A pulsing dot in the primary colour, so it reads
 * as "live" next to the result colours, which it must not be mistaken for.
 */
function RunningIndicator(props: RunningIndicatorProps) {
	const { label, size = 'sm', className, ...rest } = props;
	const dot = size === 'sm' ? 'size-2' : 'size-2.5';

	return (
		<span
			className={cn(
				'inline-flex items-center gap-1.5 flex-shrink-0 text-primary',
				className
			)}
			data-testid="running-indicator"
			{...rest}
		>
			<span className={cn('relative inline-flex', dot)} aria-hidden>
				<span className="absolute inline-flex h-full w-full rounded-full bg-primary opacity-60 animate-ping motion-reduce:animate-none" />
				<span
					className={cn('relative inline-flex rounded-full bg-primary', dot)}
				/>
			</span>
			{label ? (
				<span className="text-[0.6875rem] font-semibold uppercase tracking-wide leading-none">
					{label}
				</span>
			) : (
				<span className="sr-only">Running</span>
			)}
		</span>
	);
}

export { RunningIndicator };
export type { RunningIndicatorProps };
