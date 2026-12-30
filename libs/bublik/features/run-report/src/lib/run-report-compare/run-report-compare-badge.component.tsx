/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: 2026 OKTET LTD */
import { cn } from '@/shared/tailwind-ui';

import {
	COMPARE_COLORS,
	formatDeltaPercent,
	RecordStats
} from './run-report-compare.utils';

const badgeStyles =
	'inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded px-1.5 text-[0.625rem] font-semibold leading-[1.125rem] tabular-nums text-text-primary';

/** Fill of a change in the colour of its direction; the text stays readable. */
function getDirectionTint(direction: 'increase' | 'decrease', alpha = 0.16) {
	const [r, g, b] = direction === 'increase' ? [37, 125, 224] : [244, 114, 48];

	return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

interface DirectionArrowProps {
	direction: 'increase' | 'decrease';
}

function DirectionArrow({ direction }: DirectionArrowProps) {
	return (
		<svg
			width="8"
			height="8"
			viewBox="0 0 8 8"
			aria-hidden="true"
			className="shrink-0"
		>
			<path
				d={direction === 'increase' ? 'M4 1 7.5 7h-7z' : 'M4 7 .5 1h7z'}
				fill={COMPARE_COLORS[direction]}
			/>
		</svg>
	);
}

interface DeltaChipProps {
	deltaPercent: number | null;
	/** A change below it is shown, but not highlighted. */
	threshold: number;
	className?: string;
}

/** One change in percent, highlighted when it is beyond the threshold. */
function DeltaChip({ deltaPercent, threshold, className }: DeltaChipProps) {
	if (deltaPercent === null) return null;

	const isChanged = Math.abs(deltaPercent) >= threshold && deltaPercent !== 0;
	const direction = deltaPercent > 0 ? 'increase' : 'decrease';

	return (
		<span
			className={cn(badgeStyles, !isChanged && 'text-text-menu', className)}
			style={
				isChanged ? { backgroundColor: getDirectionTint(direction) } : undefined
			}
			data-testid="run-report-compare-delta"
			data-changed={isChanged}
		>
			{isChanged ? <DirectionArrow direction={direction} /> : null}
			{formatDeltaPercent(deltaPercent)}
		</span>
	);
}

interface RecordChangeBadgeProps {
	stats?: RecordStats;
	className?: string;
}

/** What happened to a record between the runs; nothing when it is the same. */
function RecordChangeBadge({ stats, className }: RecordChangeBadgeProps) {
	if (!stats || stats.change === 'unchanged') return null;

	const { change, maxDeltaPercent } = stats;

	if (change === 'increase' || change === 'decrease') {
		return (
			<span
				className={cn(badgeStyles, className)}
				style={{ backgroundColor: getDirectionTint(change) }}
				data-testid="run-report-compare-badge"
				data-change={change}
			>
				<DirectionArrow direction={change} />
				{formatDeltaPercent(maxDeltaPercent)}
			</span>
		);
	}

	if (change === 'mixed') {
		return (
			<span
				className={cn(badgeStyles, 'bg-primary-wash', className)}
				data-testid="run-report-compare-badge"
				data-change={change}
			>
				<DirectionArrow direction="increase" />
				<DirectionArrow direction="decrease" />
				up to {formatDeltaPercent(maxDeltaPercent)}
			</span>
		);
	}

	return (
		<span
			className={cn(
				badgeStyles,
				'border border-dashed border-border-primary text-text-menu',
				className
			)}
			data-testid="run-report-compare-badge"
			data-change={change}
		>
			{change === 'partial' ? 'partly in one run' : `only in ${change}`}
		</span>
	);
}

interface ChangedCountBadgeProps {
	changed: number;
	total: number;
	className?: string;
}

/** How many of the records below differ between the runs. */
function ChangedCountBadge(props: ChangedCountBadgeProps) {
	const { changed, total, className } = props;

	if (!changed) return null;

	return (
		<span
			className={cn(badgeStyles, 'bg-primary-wash', className)}
			data-testid="run-report-compare-count"
		>
			{changed} of {total} differ
		</span>
	);
}

export {
	ChangedCountBadge,
	DeltaChip,
	DirectionArrow,
	RecordChangeBadge,
	getDirectionTint
};
