/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: 2026 OKTET LTD */
import { chartStyles, EChartsOption, getColorByIdx } from '@/shared/charts';
import type {
	ReportComparePoint,
	ReportCompareRecordBlock
} from '@/shared/types';

import type {
	ChartPointIndexes,
	ReportHoverPoint
} from '../run-report-hover-link';
import {
	formatCompareValue,
	formatDeltaPercent
} from './run-report-compare.utils';

/** `values` overlays the two runs, `delta` plots the change between them. */
type CompareChartMode = 'values' | 'delta';

interface CompareChartOptions {
	record: ReportCompareRecordBlock;
	mode: CompareChartMode;
	threshold: number;
}

function escapeHtml(value: string): string {
	return value
		.replace(/&/g, '&amp;')
		.replace(/</g, '&lt;')
		.replace(/>/g, '&gt;')
		.replace(/"/g, '&quot;');
}

/**
 * An x value can be a long list, e.g. the sizes of the packets of a burst: a
 * label that long runs out of the chart at its first tick.
 */
const X_AXIS_LABEL = {
	hideOverlap: true,
	width: 104,
	overflow: 'truncate'
} as const;

/** A point the table of the record points at has to stand out on its line. */
const POINT_EMPHASIS = { scale: 2 } as const;

/** ECharts leaves a gap where the value is `'-'`. */
const NO_VALUE = '-';

function toNumber(value: unknown): number | null {
	if (value === null || value === undefined || value === '') return null;

	const numeric = Number(value);

	return Number.isFinite(numeric) ? numeric : null;
}

/**
 * Numbers in ascending order, then the values that are not numbers, e.g. the
 * sizes of the packets of a burst, in the order of the report. A report leaves
 * a mix of the two unsorted, which draws a line that jumps back and forth.
 */
function sortXValues<T extends string | number>(values: T[]): T[] {
	const numbers = values.filter((value) => toNumber(value) !== null);

	return [
		...numbers.sort((a, b) => Number(a) - Number(b)),
		...values.filter((value) => toNumber(value) === null)
	];
}

/** X values of every series, each once, in the order of `sortXValues`. */
function getCompareXValues(record: ReportCompareRecordBlock): string[] {
	const xValues: Array<string | number> = [];
	const seen = new Set<string>();

	for (const series of record.data) {
		for (const point of series.points) {
			const key = String(point.x_value);
			if (seen.has(key)) continue;

			seen.add(key);
			xValues.push(point.x_value);
		}
	}

	return sortXValues(xValues).map(String);
}

function getSeriesName(record: ReportCompareRecordBlock, series: string) {
	return series || record.axis_y.label;
}

/** A series of the record has two lines in `values` mode: base, then target. */
function getCompareChartPoint(
	record: ReportCompareRecordBlock,
	mode: CompareChartMode,
	seriesIndex: number,
	dataIndex: number
): ReportHoverPoint | null {
	const series =
		record.data[mode === 'values' ? Math.floor(seriesIndex / 2) : seriesIndex];
	const x = getCompareXValues(record)[dataIndex];

	return series && x !== undefined ? { x, series: series.series } : null;
}

/** The result a value was measured in, and the run it belongs to. */
interface CompareChartResult {
	side: 'base' | 'target';
	resultId: number;
}

/**
 * The result behind a point of the chart. A line is of one run; a bar is the
 * change between the two, so it leads to the run the changes are counted
 * towards, or to the base one when only that one has a result.
 */
function getCompareChartResult(
	record: ReportCompareRecordBlock,
	mode: CompareChartMode,
	seriesIndex: number,
	dataIndex: number
): CompareChartResult | null {
	const hoverPoint = getCompareChartPoint(record, mode, seriesIndex, dataIndex);
	if (!hoverPoint) return null;

	const point = record.data
		.find((series) => series.series === hoverPoint.series)
		?.points.find((item) => String(item.x_value) === hoverPoint.x);
	if (!point) return null;

	const sides: CompareChartResult['side'][] =
		mode === 'delta'
			? ['target', 'base']
			: [seriesIndex % 2 === 0 ? 'base' : 'target'];

	for (const side of sides) {
		const resultId = point[side]?.metadata?.result_id;
		if (resultId) return { side, resultId };
	}

	return null;
}

/** Where the chart has a point, or an x value when the point has no series. */
function getCompareChartIndexes(
	record: ReportCompareRecordBlock,
	mode: CompareChartMode,
	point: ReportHoverPoint
): ChartPointIndexes | null {
	const dataIndex = getCompareXValues(record).indexOf(point.x);
	const getPoint = (idx: number) =>
		record.data[idx]?.points.find((item) => String(item.x_value) === point.x);
	const hasValue = (idx: number) => {
		const item = getPoint(idx);
		if (!item) return false;

		return mode === 'delta'
			? item.delta_percent !== null
			: toNumber(item.target?.y_value ?? item.base?.y_value) !== null;
	};

	const indexes = record.data.map((_, idx) => idx);
	const idx =
		point.series === undefined
			? indexes.find(hasValue)
			: indexes.find((item) => record.data[item].series === point.series);
	const seriesPoint = idx === undefined ? undefined : getPoint(idx);

	if (dataIndex < 0 || idx === undefined || !seriesPoint) return null;

	// A tooltip needs a series that has a value at the point
	const tooltipIdx = hasValue(idx) ? idx : indexes.find(hasValue) ?? idx;

	if (mode === 'delta') {
		return { seriesIndex: [idx], dataIndex, tooltipSeriesIndex: tooltipIdx };
	}

	const tooltipPoint = getPoint(tooltipIdx);
	const hasTarget = toNumber(tooltipPoint?.target?.y_value) !== null;

	return {
		seriesIndex: [2 * idx, 2 * idx + 1],
		dataIndex,
		tooltipSeriesIndex: hasTarget ? 2 * tooltipIdx + 1 : 2 * tooltipIdx
	};
}

function resolveCompareChartOptions(
	options: CompareChartOptions
): EChartsOption {
	const { record, mode, threshold } = options;
	const xValues = getCompareXValues(record);
	const hasSeries = record.data.length > 1 || Boolean(record.series_label);

	const pointsBySeries = record.data.map((series) => {
		const points = new Map<string, ReportComparePoint>();
		for (const point of series.points) points.set(String(point.x_value), point);
		return points;
	});

	const valueSeries = record.data.flatMap((series, idx) => {
		const color = getColorByIdx(idx);
		const name = getSeriesName(record, series.series);
		const points = pointsBySeries[idx];

		return [
			{
				// The same name as the target line, so the legend toggles both
				name,
				type: 'line' as const,
				data: xValues.map(
					(x) => toNumber(points.get(x)?.base?.y_value) ?? NO_VALUE
				),
				color,
				lineStyle: { type: 'dashed' as const, width: 1.5, opacity: 0.7 },
				itemStyle: { opacity: 0.7 },
				symbol: 'emptyCircle',
				symbolSize: 6,
				emphasis: POINT_EMPHASIS,
				z: 2
			},
			{
				name,
				type: 'line' as const,
				data: xValues.map(
					(x) => toNumber(points.get(x)?.target?.y_value) ?? NO_VALUE
				),
				color,
				lineStyle: { width: 2 },
				symbol: 'circle',
				symbolSize: 6,
				emphasis: POINT_EMPHASIS,
				z: 3
			}
		];
	});

	const deltaSeries = record.data.map((series, idx) => ({
		name: getSeriesName(record, series.series),
		type: 'bar' as const,
		data: xValues.map(
			(x) => pointsBySeries[idx].get(x)?.delta_percent ?? NO_VALUE
		),
		color: getColorByIdx(idx),
		barMaxWidth: 18,
		itemStyle: { borderRadius: 2 },
		// The band a change has to leave to count as one
		markLine:
			idx === 0
				? {
						silent: true,
						symbol: 'none',
						label: { show: false },
						lineStyle: { type: 'dashed' as const, color: '#8c93a3', width: 1 },
						data: [{ yAxis: threshold }, { yAxis: -threshold }]
				  }
				: undefined
	}));

	const formatTooltip = (params: unknown): string => {
		const first = Array.isArray(params) ? params[0] : params;
		const x = String((first as { axisValue?: unknown })?.axisValue ?? '');

		const rows = record.data
			.map((series, idx) => {
				const point = pointsBySeries[idx].get(x);
				if (!point) return '';

				const name = escapeHtml(getSeriesName(record, series.series));
				const base = escapeHtml(formatCompareValue(point.base?.y_value));
				const target = escapeHtml(formatCompareValue(point.target?.y_value));
				const delta = escapeHtml(formatDeltaPercent(point.delta_percent));

				return (
					'<tr>' +
					`<td style="padding-right:12px"><span style="display:inline-block;width:8px;height:8px;border-radius:50%;margin-right:6px;background:${getColorByIdx(
						idx
					)}"></span>${name}</td>` +
					`<td style="text-align:right;padding-right:12px;opacity:0.7">${base}</td>` +
					`<td style="text-align:right;padding-right:12px;font-weight:600">${target}</td>` +
					`<td style="text-align:right;font-weight:600">${delta}</td>` +
					'</tr>'
				);
			})
			.join('');

		return (
			`<div style="font-weight:600;margin-bottom:4px">${escapeHtml(
				record.axis_x.label
			)}: ${escapeHtml(x)}</div>` +
			'<table style="border-collapse:collapse">' +
			'<tr style="opacity:0.7"><td></td>' +
			'<td style="text-align:right;padding-right:12px">base</td>' +
			'<td style="text-align:right;padding-right:12px">target</td>' +
			'<td style="text-align:right">change</td></tr>' +
			rows +
			'</table>'
		);
	};

	return {
		tooltip: {
			trigger: 'axis',
			textStyle: chartStyles.text,
			extraCssText: chartStyles.tooltip,
			axisPointer: { type: mode === 'delta' ? 'shadow' : 'line' },
			formatter: formatTooltip
		},
		legend: {
			show: hasSeries,
			type: 'scroll',
			// One marker for the two lines of a series
			icon: 'circle',
			top: 0,
			data: record.data.map((series) => getSeriesName(record, series.series)),
			textStyle: chartStyles.text
		},
		grid: {
			containLabel: true,
			// A legend too long for its row starts above the name of the y axis
			top: hasSeries ? 56 : 28,
			right: 24,
			left: 16,
			bottom: 32
		},
		xAxis: {
			type: 'category',
			data: xValues,
			name: record.axis_x.label,
			nameLocation: 'middle',
			nameGap: 28,
			nameTextStyle: chartStyles.text,
			axisLabel: { ...chartStyles.text, ...X_AXIS_LABEL },
			axisTick: { alignWithLabel: true },
			boundaryGap: mode === 'delta'
		},
		yAxis: {
			type: 'value',
			name: mode === 'delta' ? 'change, %' : record.axis_y.label,
			nameGap: 12,
			nameLocation: 'end',
			scale: mode === 'values',
			axisLabel: chartStyles.text,
			nameTextStyle: { ...chartStyles.text, align: 'left' }
		},
		series: mode === 'delta' ? deltaSeries : valueSeries
	};
}

export {
	escapeHtml,
	getCompareChartIndexes,
	getCompareChartPoint,
	getCompareChartResult,
	getCompareXValues,
	NO_VALUE,
	resolveCompareChartOptions,
	sortXValues,
	toNumber,
	X_AXIS_LABEL
};
export type { CompareChartMode, CompareChartResult };
