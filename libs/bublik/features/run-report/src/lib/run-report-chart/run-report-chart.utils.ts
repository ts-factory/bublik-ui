/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: 2024-2025 OKTET LTD */
import { ComponentProps } from 'react';
import { z } from 'zod';

import {
	ChartState,
	chartStyles,
	EChartsOption,
	getColorByIdx,
	Plot
} from '@/shared/charts';
import { ReportChart } from '@/shared/types';
import { DataZoomComponentOption } from 'echarts';

import {
	ChartPointIndexes,
	getHoverX,
	ReportHoverPoint
} from '../run-report-hover-link';

const ParamsSchema = z.object({
	seriesIndex: z.number(),
	dataIndex: z.number()
});

/** The point a series of the chart has at a data index. */
function getReportChartPoint(
	chart: ReportChart,
	seriesIndex: number,
	dataIndex: number
): ReportHoverPoint | null {
	const series = chart.data[seriesIndex];
	const point = series?.points[dataIndex];

	if (!point) return null;

	return { x: getHoverX(point[chart.axis_x.key]), series: series.series ?? '' };
}

/** Where the chart has a point, or an x value when the point has no series. */
function getReportChartIndexes(
	chart: ReportChart,
	point: ReportHoverPoint
): ChartPointIndexes | null {
	const findPoint = (series: ReportChart['data'][number]) =>
		series.points.findIndex(
			(item) => getHoverX(item[chart.axis_x.key]) === point.x
		);
	const seriesIndex = chart.data.findIndex((series) =>
		point.series === undefined
			? findPoint(series) >= 0
			: (series.series ?? '') === point.series
	);
	const dataIndex = seriesIndex < 0 ? -1 : findPoint(chart.data[seriesIndex]);

	if (dataIndex < 0) return null;

	return {
		seriesIndex: [seriesIndex],
		dataIndex,
		tooltipSeriesIndex: seriesIndex
	};
}

interface RunReportChartConfigOptions {
	chart: ReportChart;
	state: ChartState;
	isCtrlPressed: boolean;
	isFullScreen: boolean;
	idx: number;
}

function resolveRunReportChartOptions(
	options: RunReportChartConfigOptions
): EChartsOption {
	const { chart, isCtrlPressed, state, isFullScreen } = options;

	const dataZoom: DataZoomComponentOption[] = state.isSlidersVisible
		? [{ left: '8%' }, { type: 'inside', zoomLock: !isCtrlPressed }]
		: [{ left: -999999999999 }, { type: 'inside', zoomLock: !isCtrlPressed }];

	const series: ComponentProps<typeof Plot>['options']['series'] =
		chart.data.map((d, idx) => ({
			name:
				chart.series_label === null && chart.data.length === 1
					? chart.axis_y.label
					: d.series,
			type: state.mode === 'scatter' ? 'scatter' : 'line',
			// ECharts draws an undefined (null) value as a gap, though its types
			// leave null out
			data: d.points.map((d) => [
				d?.[chart.axis_x.key],
				d?.[chart.axis_y.key]
			]) as (string | number)[][],
			color: getColorByIdx(idx),
			// A point the table of the record points at has to stand out
			emphasis: { scale: 1.8 },
			itemStyle: {
				color: (params: unknown) => {
					const parsedParams = ParamsSchema.safeParse(params);
					if (!parsedParams.success) return '#65cd84';

					const point = d.points[parsedParams.data.dataIndex];
					const hasError = point?.metadata?.has_error;

					if (hasError) return '#f95c78';
					return getColorByIdx(idx);
				}
			},
			symbol: (_, params: unknown) => {
				const parsedParams = ParamsSchema.safeParse(params);
				if (!parsedParams.success) return 'emptyCircle';

				const point = d.points[parsedParams.data.dataIndex];
				const hasError = point?.metadata?.has_error;

				if (hasError) return 'diamond';
				return 'emptyCircle';
			},
			symbolSize: (_, params: unknown) => {
				const parsedParams = ParamsSchema.safeParse(params);
				if (!parsedParams.success) return 8;

				const point = d.points[parsedParams.data.dataIndex];
				const hasError = point?.metadata?.has_error;

				if (hasError) return 16;
				return 8;
			}
		}));

	return {
		toolbox: { top: 9999, feature: { dataZoom: {} } },
		title: {
			show: Boolean(chart.series_label),
			text: chart.series_label,
			left: 'center',
			textStyle: { fontSize: 12, fontFamily: 'Inter' }
		},
		tooltip: {
			trigger: 'axis',
			textStyle: chartStyles.text,
			extraCssText: chartStyles.tooltip,
			axisPointer: { type: 'line' }
		},
		legend: {
			data: chart.data.map((s) => s.series ?? ''),
			show: Boolean(chart.series_label),
			padding: chart.series_label ? [25, 0, 0, 0] : undefined
		},
		grid: {
			containLabel: true,
			top: !isFullScreen
				? Boolean(chart.series_label) && chart.data.length >= 4
					? '28%'
					: '15%'
				: '7%',
			right: '3%',
			left: '5%',
			bottom: isFullScreen ? '10%' : state.isSlidersVisible ? '21%' : '10%'
		},
		dataZoom,
		xAxis: {
			type: 'value',
			name: chart.axis_x.label,
			nameLocation: 'middle',
			nameGap: 30,
			nameTextStyle: chartStyles.text,
			axisLabel: { ...chartStyles.text },
			scale: true
		},
		yAxis: {
			type: 'value',
			name: chart.axis_y.label,
			nameGap: 20,
			nameLocation: 'end',
			min: state.limitYAxis ? 'dataMin' : undefined,
			max: state.limitYAxis ? 'dataMax' : undefined,
			axisLabel: chartStyles.text,
			nameTextStyle: { ...chartStyles.text, align: 'left' }
		},
		series
	};
}

export {
	getReportChartIndexes,
	getReportChartPoint,
	resolveRunReportChartOptions,
	ParamsSchema
};
