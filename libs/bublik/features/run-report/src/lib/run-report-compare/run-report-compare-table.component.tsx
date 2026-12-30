/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: 2026 OKTET LTD */
import { useMemo, useRef } from 'react';

import type {
	ReportComparePoint,
	ReportCompareRecordBlock,
	ReportCompareRunPoint
} from '@/shared/types';
import { cn } from '@/shared/tailwind-ui';

import {
	getHoverMatch,
	REPORT_HOVER_CELL_STYLES,
	ReportHoverLink,
	useChartHoverPoint
} from '../run-report-hover-link';
import { DeltaChip } from './run-report-compare-badge.component';
import { getCompareXValues } from './run-report-compare-chart.utils';
import {
	CompareGain,
	formatGainDelta,
	getCompareColumns,
	getCompareGain,
	getGainBaseIndex,
	getGainName
} from './run-report-compare-gain.utils';
import {
	formatCompareValue,
	formatDeltaPercent
} from './run-report-compare.utils';

type CompareSide = 'base' | 'target';

const headerCellStyles =
	'border-b border-border-primary bg-primary-wash px-2 py-1 text-[0.6875rem] font-semibold leading-[0.875rem]';
const cellStyles =
	'border-b border-border-primary px-2 py-1 text-right text-[0.6875rem] font-semibold leading-[0.875rem] tabular-nums';
/** The x values stay in view when a wide table is scrolled sideways. */
const xCellStyles = 'sticky left-0 z-[1] border-r text-right';

/**
 * Width of the widest value of a record, in digits. The changes are put
 * before the values, so they line up only when the values take the same
 * width in every row.
 */
function getValueWidth(record: ReportCompareRecordBlock): number {
	// A separator of a number is about half as wide as a digit
	const getWidth = (value: string) =>
		value.length - (value.match(/[.,]/g)?.length ?? 0) / 2;
	const widths = record.data.flatMap((series) =>
		series.points.flatMap((point) => [
			getWidth(formatCompareValue(point.base?.y_value)),
			getWidth(formatCompareValue(point.target?.y_value))
		])
	);

	return Math.max(1, ...widths);
}

interface RunReportCompareTableProps {
	record: ReportCompareRecordBlock;
	threshold: number;
	/** Open the result a value was measured in. */
	onValueClick?: (side: CompareSide, resultId: number) => void;
	/** Links the table to the chart of the record. */
	hoverLink?: ReportHoverLink;
	/** The series the gain columns are counted against, if the test has one. */
	gainBaseSeries?: string;
	/** Put every gain column next to its series instead of after them all. */
	pairGainColumns?: boolean;
}

function RunReportCompareTable(props: RunReportCompareTableProps) {
	const { record, threshold, onValueClick, hoverLink } = props;
	const { gainBaseSeries, pairGainColumns = false } = props;
	const tableRef = useRef<HTMLTableElement>(null);
	const hovered = useChartHoverPoint(hoverLink, tableRef);
	const valueWidth = useMemo(() => getValueWidth(record), [record]);

	const xValues = useMemo(() => getCompareXValues(record), [record]);
	const pointsBySeries = useMemo(
		() =>
			record.data.map((series) => {
				const points = new Map<string, ReportComparePoint>();
				for (const point of series.points) {
					points.set(String(point.x_value), point);
				}
				return points;
			}),
		[record]
	);
	const columns = useMemo(
		() => getCompareColumns(record, gainBaseSeries, pairGainColumns),
		[record, gainBaseSeries, pairGainColumns]
	);
	const gainBaseIndex = getGainBaseIndex(record, gainBaseSeries);
	const hasSeries = record.data.length > 1 || Boolean(record.series_label);
	// One series is laid out as in the report: the x values next to theirs
	const isSingleSeries = record.data.length === 1;
	const xColumnWidth = isSingleSeries ? '50%' : '1%';

	return (
		<table
			className="relative w-full border-separate border-spacing-0"
			data-testid="run-report-compare-table"
			ref={tableRef}
			onMouseLeave={() => hoverLink?.emit('table', null)}
		>
			<thead className="sticky top-0 z-[2]">
				{hasSeries ? (
					<tr>
						<th
							className={cn(headerCellStyles, xCellStyles)}
							rowSpan={2}
							style={{ width: xColumnWidth }}
						>
							{record.axis_x.label}
						</th>
						<th
							className={cn(headerCellStyles, 'h-9 text-center')}
							colSpan={columns.length}
						>
							{/* Kept in view over columns that run out of it */}
							<span className="sticky left-[20%] right-[20%] inline-block">
								{record.series_label || 'Series'}
							</span>
						</th>
					</tr>
				) : null}
				<tr>
					{!hasSeries ? (
						<th
							className={cn(headerCellStyles, xCellStyles, 'h-9')}
							style={{ width: xColumnWidth }}
						>
							{record.axis_x.label}
						</th>
					) : null}
					{columns.map(({ kind, index }, idx, arr) => {
						const series = record.data[index];

						return (
							<th
								key={`${kind}-${series.series}`}
								className={cn(
									headerCellStyles,
									'h-9 text-right',
									idx !== arr.length - 1 && 'border-r'
								)}
								data-testid={`run-report-compare-${kind}-column`}
							>
								{kind === 'gain' ? (
									<span className="whitespace-nowrap">
										{getGainName(series.series)}
									</span>
								) : (
									<div className="flex items-center justify-end gap-2 whitespace-nowrap">
										{series.presence !== 'both' ? (
											<span className="rounded border border-dashed border-border-primary px-1 text-[0.625rem] font-medium leading-[1rem] text-text-menu">
												only in {series.presence}
											</span>
										) : null}
										<span>{series.series || record.axis_y.label}</span>
									</div>
								)}
							</th>
						);
					})}
				</tr>
			</thead>
			<tbody>
				{xValues.map((xValue) => (
					<tr key={xValue}>
						<td
							className={cn(
								cellStyles,
								xCellStyles,
								'whitespace-nowrap',
								// Half of a table of one series is too much to tint
								isSingleSeries ? 'bg-bg-primary' : 'bg-primary-wash'
							)}
							onMouseEnter={() => hoverLink?.emit('table', { x: xValue })}
						>
							{xValue}
						</td>
						{columns.map(({ kind, index }, idx, arr) => {
							const series = record.data[index];
							const point = pointsBySeries[index].get(xValue);
							const border = idx !== arr.length - 1 && 'border-r';

							if (kind === 'gain') {
								return (
									<td
										key={`gain-${series.series}`}
										className={cn(cellStyles, 'h-11', border)}
										onMouseEnter={() => hoverLink?.emit('table', { x: xValue })}
									>
										<GainCell
											gain={getCompareGain(
												point,
												pointsBySeries[gainBaseIndex]?.get(xValue)
											)}
										/>
									</td>
								);
							}

							return (
								<td
									key={`series-${series.series}`}
									className={cn(
										cellStyles,
										REPORT_HOVER_CELL_STYLES,
										'h-11',
										border
									)}
									data-hover={getHoverMatch(hovered, xValue, series.series)}
									onMouseEnter={() =>
										hoverLink?.emit('table', {
											x: xValue,
											series: series.series
										})
									}
								>
									<CompareCell
										point={point}
										threshold={threshold}
										valueWidth={valueWidth}
										onValueClick={onValueClick}
									/>
								</td>
							);
						})}
					</tr>
				))}
			</tbody>
		</table>
	);
}

interface CompareCellProps {
	point?: ReportComparePoint;
	threshold: number;
	/** Width of the widest value of the record, in digits. */
	valueWidth: number;
	onValueClick?: (side: CompareSide, resultId: number) => void;
}

/** The target value over the base one, with the change between them. */
function CompareCell(props: CompareCellProps) {
	const { point, threshold, valueWidth, onValueClick } = props;

	if (!point) return <span className="text-text-menu">&ndash;</span>;

	return (
		<div className="flex items-center justify-end gap-2">
			<DeltaChip
				className="min-w-[3.875rem] justify-end"
				deltaPercent={point.delta_percent}
				threshold={threshold}
			/>
			<div
				className="flex shrink-0 flex-col items-end gap-0.5"
				style={{ minWidth: `calc(${valueWidth}ch + 0.375rem)` }}
			>
				<CompareValue
					side="target"
					point={point.target}
					onValueClick={onValueClick}
				/>
				<CompareValue
					side="base"
					point={point.base}
					onValueClick={onValueClick}
				/>
			</div>
		</div>
	);
}

/**
 * The gain of a series over the base one in the target run, over the same in
 * the base run, with the change between the two in percentage points.
 */
function GainCell({ gain }: { gain: CompareGain }) {
	return (
		<div
			className="flex items-center justify-end gap-2"
			data-testid="run-report-compare-gain"
		>
			{gain.delta !== null ? (
				<span
					className="whitespace-nowrap font-medium text-text-menu"
					title="Change of the gain, in percentage points"
				>
					{formatGainDelta(gain.delta)}
				</span>
			) : null}
			<div className="flex min-w-[3.5rem] shrink-0 flex-col items-end gap-0.5">
				<span className="px-0.5" title="Gain in the target run">
					{formatDeltaPercent(gain.target)}
				</span>
				<span
					className="px-0.5 font-medium text-text-menu"
					title="Gain in the base run"
				>
					{formatDeltaPercent(gain.base)}
				</span>
			</div>
		</div>
	);
}

interface CompareValueProps {
	side: CompareSide;
	point: ReportCompareRunPoint | null;
	onValueClick?: (side: CompareSide, resultId: number) => void;
}

function CompareValue({ side, point, onValueClick }: CompareValueProps) {
	const className = cn(
		'rounded px-0.5',
		side === 'base' && 'font-medium text-text-menu',
		point?.metadata?.has_error && 'text-text-unexpected'
	);
	const resultId = point?.metadata?.result_id;

	if (!point) {
		return (
			<span
				className={cn(className, 'text-text-menu')}
				title={`The ${side} run has no value`}
			>
				&ndash;
			</span>
		);
	}

	if (!resultId || !onValueClick) {
		return (
			<span className={className} title={`${side} run`}>
				{formatCompareValue(point.y_value)}
			</span>
		);
	}

	return (
		<button
			type="button"
			className={cn(className, 'hover:underline')}
			title={`Open the result of the ${side} run`}
			data-testid="run-report-compare-value"
			data-side={side}
			data-result-id={resultId}
			onClick={() => onValueClick(side, resultId)}
		>
			{formatCompareValue(point.y_value)}
		</button>
	);
}

export { RunReportCompareTable, getValueWidth };
export type { CompareSide };
