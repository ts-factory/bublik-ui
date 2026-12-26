/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: 2026 OKTET LTD */
import {
	chartStyles,
	EChartsOption,
	estimateLegendTopOffset,
	getColorByIdx,
	sanitizeLegendLabel
} from '@/shared/charts';
import type {
	ReportCompareArgsValBlock,
	ReportCompareMeasurementBlock,
	ReportComparePoint,
	ReportCompareRecordBlock,
	ReportCompareSeries,
	ReportCompareTestBlock
} from '@/shared/types';

import {
	CompareChartMode,
	escapeHtml,
	X_AXIS_LABEL,
	NO_VALUE,
	sortXValues,
	toNumber
} from './run-report-compare-chart.utils';
import {
	formatCompareValue,
	formatDeltaPercent
} from './run-report-compare.utils';

/** A record together with the blocks it belongs to. */
interface CompareStackedRecord {
	record: ReportCompareRecordBlock;
	test: ReportCompareTestBlock;
	argsVals: ReportCompareArgsValBlock;
	measurement: ReportCompareMeasurementBlock;
}

/** One series of one selected record, as the stacked chart draws it. */
interface CompareStackedSeries {
	name: string;
	color: string;
	yLabel: string;
	series: ReportCompareSeries;
	points: Map<string, ReportComparePoint>;
}

/** Records that are shown as a chart, in the order of the report. */
function getCompareStackedRecords(
	content: ReportCompareTestBlock[]
): CompareStackedRecord[] {
	return content
		.filter((test) => test.enable_chart_view)
		.flatMap((test) =>
			test.content.flatMap((argsVals) =>
				argsVals.content.flatMap((measurement) =>
					measurement.content.map((record) => ({
						record,
						test,
						argsVals,
						measurement
					}))
				)
			)
		);
}

/** Names of the arguments whose value is not the same in every record. */
function getDifferingArgs(records: CompareStackedRecord[]): string[] {
	const [first, ...rest] = records.map((item) => item.argsVals.args_vals);
	if (!first || !rest.length) return [];

	const names = new Set(
		[first, ...rest].flatMap((argsVals) => Object.keys(argsVals))
	);

	return Array.from(names).filter((name) =>
		rest.some((argsVals) => argsVals[name] !== first[name])
	);
}

/**
 * Series of the selected records. A name says what tells the series apart
 * from the others: its record, the test when the selection spans several
 * tests, and the arguments that differ between the records of its test.
 */
function getCompareStackedSeries(
	records: CompareStackedRecord[]
): CompareStackedSeries[] {
	const hasSeveralTests = new Set(records.map((item) => item.test.id)).size > 1;
	const differingArgsByTest = new Map<string, string[]>();
	for (const { test } of records) {
		if (differingArgsByTest.has(test.id)) continue;

		differingArgsByTest.set(
			test.id,
			getDifferingArgs(records.filter((item) => item.test.id === test.id))
		);
	}

	const stacked = records.flatMap((item) => {
		const { record, test, argsVals, measurement } = item;
		const qualifier = [
			hasSeveralTests ? test.label : '',
			...(differingArgsByTest.get(test.id) ?? [])
				.filter((name) => name in argsVals.args_vals)
				.map((name) => `${name}: ${argsVals.args_vals[name]}`)
		]
			.filter(Boolean)
			.join(' | ');

		return record.data.map((series) => {
			const seriesPart =
				series.series && record.series_label
					? `${record.series_label}: ${series.series}`
					: series.series;
			const name = [seriesPart, record.axis_y.label]
				.filter(Boolean)
				.join(' - ');
			const points = new Map<string, ReportComparePoint>();
			for (const point of series.points) {
				points.set(String(point.x_value), point);
			}

			return {
				name: qualifier ? `${name} (${qualifier})` : name,
				measurementLabel: measurement.label,
				yLabel: record.axis_y.label,
				series,
				points
			};
		});
	});

	// The legend toggles series by name, so two series cannot share one
	const count = (names: string[]) => {
		const counts = new Map<string, number>();
		for (const name of names) counts.set(name, (counts.get(name) ?? 0) + 1);
		return counts;
	};
	const counts = count(stacked.map((item) => item.name));
	const withMeasurement = stacked.map((item) =>
		(counts.get(item.name) ?? 0) > 1 && item.measurementLabel
			? `${item.name} · ${item.measurementLabel}`
			: item.name
	);
	const measurementCounts = count(withMeasurement);
	const seen = new Map<string, number>();

	return stacked.map((item, idx) => {
		let name = withMeasurement[idx];

		if ((measurementCounts.get(name) ?? 0) > 1) {
			const number = (seen.get(name) ?? 0) + 1;
			seen.set(name, number);
			name = `${name} #${number}`;
		}

		return {
			name: sanitizeLegendLabel(name),
			color: getColorByIdx(idx),
			yLabel: item.yLabel,
			series: item.series,
			points: item.points
		};
	});
}

/**
 * X values of every series, each once: numbers in ascending order, then the
 * values that are not numbers, as on the chart of a record.
 */
function getCompareStackedXValues(series: CompareStackedSeries[]): string[] {
	return sortXValues(
		Array.from(
			new Set(series.flatMap((item) => Array.from(item.points.keys())))
		)
	);
}

interface CompareStackedChartOptions {
	records: CompareStackedRecord[];
	mode: CompareChartMode;
	threshold: number;
	containerWidth?: number;
	containerHeight?: number;
}

const LEGEND_TOP = 8;
const SIDE_PADDING = 16;
/** Room for one more value axis on the right. */
const EXTRA_AXIS_WIDTH = 84;
const MIN_PLOT_HEIGHT = 180;

function resolveCompareStackedOptions(
	options: CompareStackedChartOptions
): EChartsOption {
	const { records, mode, threshold, containerWidth, containerHeight } = options;
	const stacked = getCompareStackedSeries(records);
	const names = stacked.map((item) => item.name);

	// Values of different units cannot share an axis: one axis per unit
	const yLabels = Array.from(new Set(stacked.map((item) => item.yLabel)));
	const xLabels = Array.from(
		new Set(records.map((item) => item.record.axis_x.label))
	);
	const xValues = getCompareStackedXValues(stacked);

	// A series is drawn through its own x values only: on an axis shared with
	// other records the values it does not have are not gaps in it
	const getData = (
		item: CompareStackedSeries,
		getValue: (point: ReportComparePoint) => number | null
	): Array<[string, number | typeof NO_VALUE]> =>
		xValues.flatMap((x) => {
			const point = item.points.get(x);

			return point ? [[x, getValue(point) ?? NO_VALUE]] : [];
		});

	const valueSeries = stacked.flatMap((item) => {
		const yAxisIndex = yLabels.indexOf(item.yLabel);

		return [
			{
				// The same name as the target line, so the legend toggles both
				name: item.name,
				type: 'line' as const,
				yAxisIndex,
				data: getData(item, (point) => toNumber(point.base?.y_value)),
				color: item.color,
				lineStyle: { type: 'dashed' as const, width: 1.5, opacity: 0.7 },
				itemStyle: { opacity: 0.7 },
				symbol: 'emptyCircle',
				symbolSize: 6,
				z: 2
			},
			{
				name: item.name,
				type: 'line' as const,
				yAxisIndex,
				data: getData(item, (point) => toNumber(point.target?.y_value)),
				color: item.color,
				lineStyle: { width: 2 },
				symbol: 'circle',
				symbolSize: 6,
				z: 3
			}
		];
	});

	const deltaSeries = stacked.map((item, idx) => ({
		name: item.name,
		type: 'line' as const,
		data: getData(item, (point) => point.delta_percent),
		color: item.color,
		lineStyle: { width: 2 },
		symbol: 'circle',
		symbolSize: 6,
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

		const rows = stacked
			.map((item) => {
				const point = item.points.get(x);
				if (!point) return '';

				const base = escapeHtml(formatCompareValue(point.base?.y_value));
				const target = escapeHtml(formatCompareValue(point.target?.y_value));
				const delta = escapeHtml(formatDeltaPercent(point.delta_percent));

				return (
					'<tr>' +
					`<td style="padding-right:12px"><span style="display:inline-block;width:8px;height:8px;border-radius:50%;margin-right:6px;background:${
						item.color
					}"></span>${escapeHtml(item.name)}</td>` +
					`<td style="text-align:right;padding-right:12px;opacity:0.7">${base}</td>` +
					`<td style="text-align:right;padding-right:12px;font-weight:600">${target}</td>` +
					`<td style="text-align:right;font-weight:600">${delta}</td>` +
					'</tr>'
				);
			})
			.join('');

		return (
			`<div style="font-weight:600;margin-bottom:4px">${escapeHtml(
				xLabels.join(' / ')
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

	const valueAxes = yLabels.map((label, idx) => ({
		type: 'value' as const,
		name: label,
		nameGap: 12,
		nameLocation: 'end' as const,
		position: idx === 0 ? ('left' as const) : ('right' as const),
		offset: idx <= 1 ? 0 : (idx - 1) * EXTRA_AXIS_WIDTH,
		scale: true,
		axisLine: { show: true },
		axisTick: { show: true },
		// The grid lines of one axis are enough
		splitLine: { show: idx === 0 },
		axisLabel: chartStyles.text,
		nameTextStyle: {
			...chartStyles.text,
			align: idx === 0 ? ('left' as const) : ('right' as const)
		}
	}));
	const extraAxes = mode === 'values' ? Math.max(0, yLabels.length - 2) : 0;

	return {
		tooltip: {
			trigger: 'axis',
			textStyle: chartStyles.text,
			extraCssText: chartStyles.tooltip,
			axisPointer: { type: 'line' },
			formatter: formatTooltip
		},
		legend: {
			type: 'plain',
			// One marker for the two lines of a series
			icon: 'circle',
			top: LEGEND_TOP,
			left: SIDE_PADDING,
			right: SIDE_PADDING,
			itemGap: 12,
			data: names,
			textStyle: { ...chartStyles.text, overflow: 'break', lineHeight: 14 }
		},
		grid: {
			containLabel: true,
			top: estimateLegendTopOffset({
				labels: names,
				containerWidth,
				legendTop: LEGEND_TOP,
				leftPaddingPx: SIDE_PADDING,
				rightPaddingPx: SIDE_PADDING,
				fontFamily: chartStyles.text.fontFamily,
				fontSize: chartStyles.text.fontSize,
				fontWeight: chartStyles.text.fontWeight,
				itemHeight: 14,
				lineHeight: 14,
				// ECharts puts the rows of a legend an item gap apart
				rowGap: 12,
				itemGap: 12,
				gridGap: 18,
				safetyRows: 1,
				safetyPaddingPx: 12,
				minTop: 64,
				maxTop: containerHeight
					? Math.max(220, containerHeight - MIN_PLOT_HEIGHT)
					: 320
			}),
			left: SIDE_PADDING,
			right: 24 + extraAxes * EXTRA_AXIS_WIDTH,
			bottom: 32
		},
		xAxis: {
			type: 'category',
			data: xValues,
			name: xLabels.join(' / '),
			nameLocation: 'middle',
			nameGap: 28,
			nameTextStyle: chartStyles.text,
			axisLabel: { ...chartStyles.text, ...X_AXIS_LABEL },
			axisTick: { alignWithLabel: true },
			boundaryGap: false
		},
		yAxis:
			mode === 'delta'
				? {
						type: 'value',
						name: 'change, %',
						// Keep the threshold band in sight however small the changes
						min: (extent: { min: number }) =>
							Math.floor(Math.min(extent.min, -threshold)),
						max: (extent: { max: number }) =>
							Math.ceil(Math.max(extent.max, threshold)),
						nameGap: 12,
						nameLocation: 'end',
						axisLabel: chartStyles.text,
						nameTextStyle: { ...chartStyles.text, align: 'left' }
				  }
				: valueAxes,
		series: mode === 'delta' ? deltaSeries : valueSeries
	};
}

export {
	getCompareStackedRecords,
	getCompareStackedSeries,
	getCompareStackedXValues,
	resolveCompareStackedOptions
};
export type { CompareStackedRecord, CompareStackedSeries };
