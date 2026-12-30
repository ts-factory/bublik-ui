/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: 2026 OKTET LTD */
import { CSSProperties, ReactNode } from 'react';

import type { ReportCompareTestBlock } from '@/shared/types';
import { CardHeader, cn, Tooltip } from '@/shared/tailwind-ui';

import {
	DeltaChip,
	DirectionArrow,
	getDirectionTint
} from './run-report-compare-badge.component';
import {
	CompareSummary,
	countChangedRecords,
	formatCompareValue,
	formatDeltaPercent,
	getTestRecords,
	LargestChange,
	RecordStats
} from './run-report-compare.utils';

// The same look as the tables of the records below
const headerCellStyles =
	'border-b border-border-primary bg-primary-wash px-3 py-1.5 text-left text-[0.6875rem] font-semibold leading-[0.875rem] text-text-primary whitespace-nowrap';
const cellStyles =
	'border-b border-border-primary px-3 py-1.5 text-[0.6875rem] font-medium leading-[0.875rem] text-text-primary';
const linkStyles =
	'max-w-full truncate text-left font-semibold hover:underline';
/** Keeps a long table of the summary from pushing the report down the page. */
const tableScrollStyles = 'max-h-[21.5rem] overflow-auto';

interface RunReportCompareSummaryProps {
	content: ReportCompareTestBlock[];
	summary: CompareSummary;
	statsById: Map<string, RecordStats>;
	largestChanges: LargestChange[];
	threshold: number;
	onNavigate: (id: string) => void;
}

function RunReportCompareSummary(props: RunReportCompareSummaryProps) {
	const { content, summary, statsById, largestChanges, threshold } = props;
	const { onNavigate } = props;
	const onlyInOneRun = summary.onlyBase + summary.onlyTarget;

	return (
		<div
			className="flex flex-col gap-1"
			data-testid="run-report-compare-summary"
		>
			<SummaryCard label="What Changed">
				<ul className="grid grid-cols-5 divide-x divide-border-primary">
					<SummaryTile
						label="Records compared"
						value={summary.records - onlyInOneRun}
						hint={`${summary.comparedPoints} points`}
					/>
					<SummaryTile
						label={`Changed by ±${threshold}% or more`}
						value={summary.changed}
						hint={`${summary.changedPoints} points`}
					/>
					<SummaryTile
						label="Increased"
						value={summary.increased}
						icon={<DirectionArrow direction="increase" />}
					/>
					<SummaryTile
						label="Decreased"
						value={summary.decreased}
						icon={<DirectionArrow direction="decrease" />}
						hint={
							summary.mixed ? `${summary.mixed} more go both ways` : undefined
						}
					/>
					<SummaryTile
						label="In one run only"
						value={onlyInOneRun}
						hint={[
							onlyInOneRun
								? `${summary.onlyBase} in base, ${summary.onlyTarget} in target`
								: '',
							summary.partial ? `${summary.partial} more in part` : ''
						]
							.filter(Boolean)
							.join(', ')}
					/>
				</ul>
			</SummaryCard>
			<div className="grid gap-1 lg:grid-cols-[2fr_3fr]">
				<ChangeMap
					content={content}
					statsById={statsById}
					threshold={threshold}
					onNavigate={onNavigate}
				/>
				<LargestChanges
					changes={largestChanges}
					threshold={threshold}
					onNavigate={onNavigate}
				/>
			</div>
		</div>
	);
}

interface SummaryTileProps {
	label: string;
	value: number;
	hint?: string;
	icon?: ReactNode;
}

function SummaryTile({ label, value, hint, icon }: SummaryTileProps) {
	return (
		<li
			className="flex flex-col gap-1 px-4 py-3"
			data-testid="run-report-compare-tile"
		>
			<span className="text-[0.6875rem] font-medium leading-[0.875rem] text-text-menu">
				{label}
			</span>
			<span className="flex items-center gap-1.5 text-xl font-semibold leading-6 tabular-nums text-text-primary">
				{icon}
				{value}
			</span>
			<span className="min-h-[0.875rem] text-[0.6875rem] font-medium leading-[0.875rem] text-text-menu">
				{hint}
			</span>
		</li>
	);
}

interface SummaryCardProps {
	label: string;
	/** Shown at the end of the card's header. */
	aside?: ReactNode;
	children: ReactNode;
	'data-testid'?: string;
}

/** A part of the summary as a card of its own. */
function SummaryCard(props: SummaryCardProps) {
	const { label, aside, children } = props;

	return (
		<section
			className="flex min-w-0 flex-col overflow-hidden rounded bg-bg-primary"
			data-testid={props['data-testid']}
		>
			<CardHeader
				label={label}
				className="h-auto min-h-9 flex-wrap gap-x-4 gap-y-1"
			>
				{aside}
			</CardHeader>
			{children}
		</section>
	);
}

/** Fill of a change map cell: stronger for a change further off the threshold. */
function getCellStyle(
	stats: RecordStats | undefined,
	threshold: number
): CSSProperties {
	if (!stats) return {};

	if (stats.change === 'mixed') {
		return {
			background: `linear-gradient(135deg, ${getDirectionTint(
				'increase',
				0.75
			)} 50%, ${getDirectionTint('decrease', 0.75)} 50%)`
		};
	}

	if (stats.change !== 'increase' && stats.change !== 'decrease') return {};

	const magnitude = Math.abs(stats.maxDeltaPercent ?? threshold);
	const alpha =
		magnitude >= threshold * 4 ? 1 : magnitude >= threshold * 2 ? 0.7 : 0.4;

	return { backgroundColor: getDirectionTint(stats.change, alpha) };
}

function describeChange(stats: RecordStats | undefined): string {
	if (!stats) return '';

	switch (stats.change) {
		case 'unchanged':
			return 'no change';
		case 'partial':
			return 'partly in one run';
		case 'base':
		case 'target':
			return `only in ${stats.change}`;
		case 'mixed':
			return `changes both ways, up to ${formatDeltaPercent(
				stats.maxDeltaPercent
			)}`;
		default:
			return `up to ${formatDeltaPercent(stats.maxDeltaPercent)}`;
	}
}

interface ChangeMapProps {
	content: ReportCompareTestBlock[];
	statsById: Map<string, RecordStats>;
	threshold: number;
	onNavigate: (id: string) => void;
}

/** Every record of the report as a cell, to see where the changes are. */
function ChangeMap(props: ChangeMapProps) {
	const { content, statsById, threshold, onNavigate } = props;

	return (
		<SummaryCard
			label="Change Map"
			aside={<ChangeMapLegend />}
			data-testid="run-report-compare-map"
		>
			<div className={tableScrollStyles}>
				<table className="w-full border-separate border-spacing-0">
					<thead className="sticky top-0 z-[1]">
						<tr>
							<th className={headerCellStyles}>Test</th>
							<th className={headerCellStyles}>Records</th>
							<th className={cn(headerCellStyles, 'text-right')}>Differ</th>
						</tr>
					</thead>
					<tbody>
						{content.map((test) => {
							const records = getTestRecords(test);

							return (
								<tr key={test.id} className="hover:bg-primary-wash/50">
									<td className={cn(cellStyles, 'max-w-[14rem]')}>
										<button
											type="button"
											className={cn(linkStyles, 'block')}
											title={test.label}
											onClick={() => onNavigate(test.id)}
										>
											{test.label}
										</button>
									</td>
									<td className={cn(cellStyles, 'w-full')}>
										<div className="flex flex-wrap gap-x-2 gap-y-1">
											{test.content.map((argsValBlock) => (
												<div key={argsValBlock.id} className="flex gap-0.5">
													{argsValBlock.content.flatMap((measurement) =>
														measurement.content.map((record) => {
															const stats = statsById.get(record.id);
															const isMissing =
																stats?.change === 'base' ||
																stats?.change === 'target' ||
																stats?.change === 'partial';

															return (
																<Tooltip
																	key={record.id}
																	content={[
																		argsValBlock.label,
																		`${measurement.label}: ${record.label}`,
																		describeChange(stats)
																	]
																		.filter(Boolean)
																		.join(' · ')}
																>
																	<button
																		type="button"
																		aria-label={`${
																			record.label
																		}: ${describeChange(stats)}`}
																		data-testid="run-report-compare-map-cell"
																		data-change={stats?.change}
																		className={cn(
																			'size-4 rounded-sm bg-border-primary hover:ring-2 hover:ring-primary',
																			isMissing &&
																				'border border-dashed border-text-menu bg-transparent'
																		)}
																		style={getCellStyle(stats, threshold)}
																		onClick={() => onNavigate(record.id)}
																	/>
																</Tooltip>
															);
														})
													)}
												</div>
											))}
										</div>
									</td>
									<td
										className={cn(
											cellStyles,
											'whitespace-nowrap text-right tabular-nums'
										)}
									>
										<span className="font-semibold">
											{countChangedRecords(records, statsById)}
										</span>
										<span className="text-text-menu"> of {records.length}</span>
									</td>
								</tr>
							);
						})}
					</tbody>
				</table>
			</div>
		</SummaryCard>
	);
}

function ChangeMapLegend() {
	const swatch = 'size-3 rounded-sm';

	return (
		<div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[0.625rem] font-medium leading-[0.875rem] text-text-menu">
			<span className="flex items-center gap-1">
				decrease
				{[1, 0.7, 0.4].map((alpha) => (
					<span
						key={alpha}
						className={swatch}
						style={{ backgroundColor: getDirectionTint('decrease', alpha) }}
					/>
				))}
				<span className={cn(swatch, 'bg-border-primary')} />
				{[0.4, 0.7, 1].map((alpha) => (
					<span
						key={alpha}
						className={swatch}
						style={{ backgroundColor: getDirectionTint('increase', alpha) }}
					/>
				))}
				increase
			</span>
			<span className="flex items-center gap-1">
				<span className={cn(swatch, 'border border-dashed border-text-menu')} />
				in one run only
			</span>
		</div>
	);
}

interface LargestChangesProps {
	changes: LargestChange[];
	threshold: number;
	onNavigate: (id: string) => void;
}

function LargestChanges({
	changes,
	threshold,
	onNavigate
}: LargestChangesProps) {
	return (
		<SummaryCard
			label="Largest Changes"
			data-testid="run-report-compare-largest"
		>
			{changes.length ? (
				<div className={tableScrollStyles}>
					<table className="w-full border-separate border-spacing-0">
						<thead className="sticky top-0 z-[1]">
							<tr>
								<th className={cn(headerCellStyles, 'text-right')}>Change</th>
								<th className={headerCellStyles}>Record</th>
								<th className={headerCellStyles}>Point</th>
								<th className={cn(headerCellStyles, 'text-right')}>Base</th>
								<th className={cn(headerCellStyles, 'text-right')}>Target</th>
							</tr>
						</thead>
						<tbody>
							{changes.map((change) => (
								<tr
									key={change.recordId}
									className="hover:bg-primary-wash/50"
									data-testid="run-report-compare-largest-row"
								>
									<td className={cn(cellStyles, 'text-right')}>
										<DeltaChip
											deltaPercent={change.point.delta_percent}
											threshold={threshold}
										/>
									</td>
									<td className={cn(cellStyles, 'w-1/2 max-w-0')}>
										<button
											type="button"
											className={cn(linkStyles, 'block')}
											title={`${change.testLabel} · ${change.recordLabel}`}
											onClick={() => onNavigate(change.recordId)}
										>
											{change.testLabel} · {change.recordLabel}
										</button>
										{change.argsValLabel ? (
											<span
												className="mt-0.5 block truncate text-[0.625rem] text-text-menu"
												title={change.argsValLabel}
											>
												{change.argsValLabel}
											</span>
										) : null}
									</td>
									<td className={cn(cellStyles, 'w-1/2 max-w-0')}>
										<span
											className="block truncate"
											title={`${change.xLabel}: ${change.point.x_value}`}
										>
											{change.xLabel}: {change.point.x_value}
										</span>
										{change.series ? (
											<span
												className="mt-0.5 block truncate text-[0.625rem] text-text-menu"
												title={change.series}
											>
												{change.series}
											</span>
										) : null}
									</td>
									<td
										className={cn(
											cellStyles,
											'whitespace-nowrap text-right tabular-nums text-text-menu'
										)}
									>
										{formatCompareValue(change.point.base?.y_value)}
									</td>
									<td
										className={cn(
											cellStyles,
											'whitespace-nowrap text-right font-semibold tabular-nums'
										)}
									>
										{formatCompareValue(change.point.target?.y_value)}
									</td>
								</tr>
							))}
						</tbody>
					</table>
				</div>
			) : (
				<p className="px-4 py-3 text-[0.6875rem] font-medium leading-4 text-text-menu">
					Nothing changed by ±{threshold}% or more.
				</p>
			)}
		</SummaryCard>
	);
}

export { RunReportCompareSummary };
