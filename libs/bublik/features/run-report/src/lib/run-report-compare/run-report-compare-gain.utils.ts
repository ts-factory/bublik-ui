/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: 2026 OKTET LTD */
import type {
	ReportComparePoint,
	ReportCompareRecordBlock,
	ReportRoot
} from '@/shared/types';

import { toNumber } from './run-report-compare-chart.utils';

/** A report names a gain column after the series it is counted for. */
const GAIN_POSTFIX = ' gain';

/**
 * The series the gain is counted against, by the ID of the test.
 *
 * A comparison does not say which series that is. The report of a run does:
 * its tables have a gain column for every series but that one.
 */
function getGainBaseSeries(
	content: ReportRoot['content']
): Map<string, string> {
	const baseSeriesByTestId = new Map<string, string>();

	for (const test of content) {
		const tables = test.content
			.flatMap((argsValBlock) => argsValBlock.content)
			.flatMap((measurement) => measurement.content)
			.map((record) => record.table);

		for (const table of tables) {
			const gainNames = Object.keys(table?.formatters ?? {}).filter((name) =>
				name.endsWith(GAIN_POSTFIX)
			);
			if (!table || !gainNames.length) continue;

			const baseSeries = table.data
				.map((series) => series.series ?? '')
				.find(
					(name) =>
						!gainNames.includes(name) &&
						!gainNames.includes(`${name}${GAIN_POSTFIX}`)
				);
			if (baseSeries === undefined) continue;

			baseSeriesByTestId.set(test.id, baseSeries);
			break;
		}
	}

	return baseSeriesByTestId;
}

/** A column of the table of a record: a series of it, or the gain of one. */
interface CompareColumn {
	kind: 'series' | 'gain';
	/** Index of the series in the record. */
	index: number;
}

function getGainBaseIndex(
	record: ReportCompareRecordBlock,
	baseSeries?: string
): number {
	if (baseSeries === undefined || record.data.length < 2) return -1;

	return record.data.findIndex((series) => series.series === baseSeries);
}

/**
 * The columns in the order of a report: the base series, the other series,
 * then their gains. `paired` puts every gain next to its series instead.
 * A record without the base series has no gains to show.
 */
function getCompareColumns(
	record: ReportCompareRecordBlock,
	baseSeries?: string,
	paired = false
): CompareColumn[] {
	const series = record.data.map(
		(_, index): CompareColumn => ({ kind: 'series', index })
	);
	const baseIndex = getGainBaseIndex(record, baseSeries);

	if (baseIndex < 0) return series;

	const others = series.filter((column) => column.index !== baseIndex);
	const gains = others.map(
		({ index }): CompareColumn => ({ kind: 'gain', index })
	);

	return paired
		? [series[baseIndex], ...others.flatMap((item, idx) => [item, gains[idx]])]
		: [series[baseIndex], ...others, ...gains];
}

function getGainName(series: string): string {
	return `${series}${GAIN_POSTFIX}`;
}

/** How much a value is above the base series' one, in percent. */
function getGain(value: unknown, baseValue: unknown): number | null {
	const numeric = toNumber(value);
	const base = toNumber(baseValue);

	if (numeric === null || base === null || base === 0) return null;

	return Number((100 * (numeric / base - 1)).toFixed(2));
}

interface CompareGain {
	base: number | null;
	target: number | null;
	/** The change of the gain between the runs, in percentage points. */
	delta: number | null;
}

/** The gain of a point in each run: `basePoint` is the base series' one. */
function getCompareGain(
	point?: ReportComparePoint,
	basePoint?: ReportComparePoint
): CompareGain {
	const base = getGain(point?.base?.y_value, basePoint?.base?.y_value);
	const target = getGain(point?.target?.y_value, basePoint?.target?.y_value);
	const delta =
		base === null || target === null
			? null
			: Number((target - base).toFixed(2));

	return { base, target, delta };
}

/** `+3.2 pp`, `−12 pp`: a gain is a percentage, so its change is in points. */
function formatGainDelta(value: number): string {
	if (value === 0) return '0 pp';

	const magnitude = Math.abs(value);
	const digits = magnitude >= 100 ? 0 : magnitude >= 10 ? 1 : 2;

	return `${value > 0 ? '+' : '−'}${Number(magnitude.toFixed(digits))} pp`;
}

export {
	formatGainDelta,
	getCompareColumns,
	getCompareGain,
	getGainBaseIndex,
	getGainBaseSeries,
	getGainName
};
export type { CompareColumn, CompareGain };
