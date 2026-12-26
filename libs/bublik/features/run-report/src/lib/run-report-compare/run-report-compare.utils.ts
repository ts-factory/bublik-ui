/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: 2026 OKTET LTD */
import type {
	ReportComparePoint,
	ReportCompareRecordBlock,
	ReportCompareTestBlock
} from '@/shared/types';

/** A change smaller than this many percent is noise by default. */
const DEFAULT_COMPARE_THRESHOLD = 5;
const COMPARE_THRESHOLDS = [1, 2, 5, 10] as const;

/**
 * A report does not know whether a larger value is better, so a change is
 * coloured by its direction, never as good or bad.
 */
const COMPARE_COLORS = {
	increase: '#257de0',
	decrease: '#f47230'
} as const;

/**
 * - `increase` / `decrease`: every change beyond the threshold goes one way
 * - `mixed`: changes beyond the threshold go both ways
 * - `partial`: nothing changed, but a series or a point is in one run only
 * - `base` / `target`: only that run has the record
 */
type RecordChange =
	| 'increase'
	| 'decrease'
	| 'mixed'
	| 'unchanged'
	| 'partial'
	| 'base'
	| 'target';

interface RecordStats {
	change: RecordChange;
	/** The largest change by magnitude, signed; `null` when nothing compares. */
	maxDeltaPercent: number | null;
	/** Points both runs have a value for. */
	comparedPoints: number;
	/** Compared points that changed beyond the threshold. */
	changedPoints: number;
	/** Points that only one of the runs has a value for. */
	unmatchedPoints: number;
}

interface CompareSummary {
	records: number;
	changed: number;
	increased: number;
	decreased: number;
	mixed: number;
	onlyBase: number;
	onlyTarget: number;
	/** Records both runs have, but not every series or point of them. */
	partial: number;
	comparedPoints: number;
	changedPoints: number;
}

interface RecordLocation {
	test: ReportCompareTestBlock;
	argsValLabel: string;
	measurementLabel: string;
}

interface LargestChange {
	recordId: string;
	recordLabel: string;
	testLabel: string;
	argsValLabel: string;
	measurementLabel: string;
	series: string;
	xLabel: string;
	point: ReportComparePoint;
}

function isRecordChanged(stats: RecordStats | undefined): boolean {
	return Boolean(stats) && stats?.change !== 'unchanged';
}

/** Whether the point changed by the threshold or more. */
function isPointChanged(point: ReportComparePoint, threshold: number): boolean {
	if (point.delta_percent !== null) {
		return Math.abs(point.delta_percent) >= threshold;
	}

	// No percentage from a zero base: any change from it counts.
	return point.delta !== null && point.delta !== 0;
}

function getRecordStats(
	record: ReportCompareRecordBlock,
	threshold: number
): RecordStats {
	let maxDeltaPercent: number | null = null;
	let comparedPoints = 0;
	let changedPoints = 0;
	let unmatchedPoints = 0;
	let hasIncrease = false;
	let hasDecrease = false;

	for (const series of record.data) {
		for (const point of series.points) {
			if (!point.base || !point.target) {
				unmatchedPoints += 1;
				continue;
			}

			comparedPoints += 1;

			const deltaPercent = point.delta_percent;
			if (
				deltaPercent !== null &&
				(maxDeltaPercent === null ||
					Math.abs(deltaPercent) > Math.abs(maxDeltaPercent))
			) {
				maxDeltaPercent = deltaPercent;
			}

			if (!isPointChanged(point, threshold)) continue;

			changedPoints += 1;
			if ((point.delta ?? 0) > 0) hasIncrease = true;
			if ((point.delta ?? 0) < 0) hasDecrease = true;
		}
	}

	let change: RecordChange = 'unchanged';
	if (record.presence !== 'both') change = record.presence;
	else if (hasIncrease && hasDecrease) change = 'mixed';
	else if (hasIncrease) change = 'increase';
	else if (hasDecrease) change = 'decrease';
	else if (unmatchedPoints > 0) change = 'partial';

	return {
		change,
		maxDeltaPercent,
		comparedPoints,
		changedPoints,
		unmatchedPoints
	};
}

function forEachRecord(
	content: ReportCompareTestBlock[],
	callback: (record: ReportCompareRecordBlock, location: RecordLocation) => void
): void {
	for (const test of content) {
		for (const argsValBlock of test.content) {
			for (const measurement of argsValBlock.content) {
				for (const record of measurement.content) {
					callback(record, {
						test,
						argsValLabel: argsValBlock.label,
						measurementLabel: measurement.label
					});
				}
			}
		}
	}
}

function getRecordStatsById(
	content: ReportCompareTestBlock[],
	threshold: number
): Map<string, RecordStats> {
	const statsById = new Map<string, RecordStats>();

	forEachRecord(content, (record) => {
		statsById.set(record.id, getRecordStats(record, threshold));
	});

	return statsById;
}

function getCompareSummary(
	statsById: Map<string, RecordStats>
): CompareSummary {
	const summary: CompareSummary = {
		records: statsById.size,
		changed: 0,
		increased: 0,
		decreased: 0,
		mixed: 0,
		onlyBase: 0,
		onlyTarget: 0,
		partial: 0,
		comparedPoints: 0,
		changedPoints: 0
	};

	for (const stats of statsById.values()) {
		summary.comparedPoints += stats.comparedPoints;
		summary.changedPoints += stats.changedPoints;

		if (stats.change === 'increase') summary.increased += 1;
		if (stats.change === 'decrease') summary.decreased += 1;
		if (stats.change === 'mixed') summary.mixed += 1;
		if (stats.change === 'base') summary.onlyBase += 1;
		if (stats.change === 'target') summary.onlyTarget += 1;
		if (stats.change === 'partial') summary.partial += 1;
	}

	summary.changed = summary.increased + summary.decreased + summary.mixed;

	return summary;
}

/**
 * The points that changed the most, at most one per record so one noisy
 * record does not fill the list.
 */
function getLargestChanges(
	content: ReportCompareTestBlock[],
	threshold: number,
	limit: number
): LargestChange[] {
	const changes: LargestChange[] = [];

	forEachRecord(content, (record, location) => {
		let largest: LargestChange | undefined;

		for (const series of record.data) {
			for (const point of series.points) {
				if (point.delta_percent === null) continue;
				if (Math.abs(point.delta_percent) < threshold) continue;
				if (
					largest &&
					Math.abs(largest.point.delta_percent ?? 0) >=
						Math.abs(point.delta_percent)
				) {
					continue;
				}

				largest = {
					recordId: record.id,
					recordLabel: record.label,
					testLabel: location.test.label,
					argsValLabel: location.argsValLabel,
					measurementLabel: location.measurementLabel,
					series: series.series,
					xLabel: record.axis_x.label,
					point
				};
			}
		}

		if (largest) changes.push(largest);
	});

	return changes
		.sort(
			(a, b) =>
				Math.abs(b.point.delta_percent ?? 0) -
				Math.abs(a.point.delta_percent ?? 0)
		)
		.slice(0, limit);
}

/** Keep the records that are not the same in both runs, and their parents. */
function filterChangedContent(
	content: ReportCompareTestBlock[],
	statsById: Map<string, RecordStats>
): ReportCompareTestBlock[] {
	return content
		.map((test) => ({
			...test,
			content: test.content
				.map((argsValBlock) => ({
					...argsValBlock,
					content: argsValBlock.content
						.map((measurement) => ({
							...measurement,
							content: measurement.content.filter((record) =>
								isRecordChanged(statsById.get(record.id))
							)
						}))
						.filter((measurement) => measurement.content.length > 0)
				}))
				.filter((argsValBlock) => argsValBlock.content.length > 0)
		}))
		.filter((test) => test.content.length > 0);
}

function countChangedRecords(
	records: ReportCompareRecordBlock[],
	statsById: Map<string, RecordStats>
): number {
	return records.filter((record) => isRecordChanged(statsById.get(record.id)))
		.length;
}

function getTestRecords(
	test: ReportCompareTestBlock
): ReportCompareRecordBlock[] {
	return test.content.flatMap((argsValBlock) =>
		argsValBlock.content.flatMap((measurement) => measurement.content)
	);
}

/**
 * How many records every test and argument values block has, whatever the
 * filter hides: "2 of 8 differ" has to stay true with the same records hidden.
 */
function getRecordTotalsById(
	content: ReportCompareTestBlock[]
): Map<string, number> {
	const totals = new Map<string, number>();

	content.forEach((test) => {
		totals.set(test.id, getTestRecords(test).length);
		test.content.forEach((argsValBlock) => {
			totals.set(
				argsValBlock.id,
				argsValBlock.content.flatMap((measurement) => measurement.content)
					.length
			);
		});
	});

	return totals;
}

const valueFormatter = new Intl.NumberFormat('en-US', {
	maximumFractionDigits: 2
});

function formatCompareValue(value: unknown): string {
	if (value === null || value === undefined || value === '') return '–';
	if (typeof value === 'number') return valueFormatter.format(value);

	const numeric = Number(value);

	return Number.isFinite(numeric) ? valueFormatter.format(numeric) : `${value}`;
}

/** `+3.2%`, `−12%`: the sign is always shown, a real minus for a decrease. */
function formatDeltaPercent(value: number | null): string {
	if (value === null) return '–';
	if (value === 0) return '0%';

	const magnitude = Math.abs(value);
	const digits = magnitude >= 100 ? 0 : magnitude >= 10 ? 1 : 2;
	const rounded = Number(magnitude.toFixed(digits));

	return `${value > 0 ? '+' : '−'}${valueFormatter.format(rounded)}%`;
}

export {
	COMPARE_COLORS,
	COMPARE_THRESHOLDS,
	DEFAULT_COMPARE_THRESHOLD,
	countChangedRecords,
	filterChangedContent,
	forEachRecord,
	formatCompareValue,
	formatDeltaPercent,
	getCompareSummary,
	getLargestChanges,
	getRecordStats,
	getRecordStatsById,
	getRecordTotalsById,
	getTestRecords,
	isPointChanged,
	isRecordChanged
};
export type { CompareSummary, LargestChange, RecordChange, RecordStats };
