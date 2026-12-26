/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: 2026 OKTET LTD */
import { describe, expect, it } from 'vitest';

import type { ReportChart, ReportPoint } from '@/shared/types';

import {
	getReportChartIndexes,
	getReportChartPoint,
	resolveRunReportChartOptions
} from './run-report-chart.utils';

const chart: ReportChart = {
	warnings: [],
	axis_x: { key: 'x_value', label: 'Packet size', values: [64, 128, 256] },
	axis_y: { key: 'y_value', label: 'Throughput' },
	data: [
		{
			series: 'TCP',
			points: [
				{ series: 'Suricata Rules', x_value: '64', y_value: 1.5 },
				{ series: 'Suricata Rules', x_value: '128', y_value: null },
				{ series: 'Suricata Rules', x_value: '256', y_value: 3 }
			]
		}
	]
};

const state = {
	mode: 'line',
	isGlobalZoomEnabled: false,
	isSlidersVisible: false,
	isFullScreen: false
};

describe('resolveRunReportChartOptions', () => {
	it.each(['line', 'scatter'])(
		'passes an undefined value to the %s series as null, to leave a gap',
		(mode) => {
			const options = resolveRunReportChartOptions({
				chart,
				state: { ...state, mode },
				isCtrlPressed: false,
				isFullScreen: false,
				idx: 0
			});

			const series = options.series as Array<{ type: string; data: unknown }>;

			expect(series[0].type).toBe(mode);
			expect(series[0].data).toEqual([
				['64', 1.5],
				['128', null],
				['256', 3]
			]);
		}
	);
});

function points(values: Array<[string | number, number]>): ReportPoint[] {
	return values.map(
		([x, y]) => ({ x_value: x, y_value: y } as unknown as ReportPoint)
	);
}

const linkedChart: ReportChart = {
	warnings: [],
	axis_x: { label: 'packet size', key: 'x_value', values: [] },
	axis_y: { label: 'pps', key: 'y_value' },
	series_label: 'queues',
	data: [
		{
			series: '1',
			points: points([
				['60.0', 10],
				[1514, 20]
			])
		},
		{ series: '2', points: points([[1514, 30]]) }
	]
};

describe('report chart points', () => {
	it('names the point of a series at a data index', () => {
		expect(getReportChartPoint(linkedChart, 0, 0)).toEqual({
			x: '60',
			series: '1'
		});
		expect(getReportChartPoint(linkedChart, 1, 0)).toEqual({
			x: '1514',
			series: '2'
		});
		expect(getReportChartPoint(linkedChart, 1, 5)).toBeNull();
		expect(getReportChartPoint(linkedChart, 7, 0)).toBeNull();
	});

	it('finds where the chart has a point', () => {
		expect(
			getReportChartIndexes(linkedChart, { x: '1514', series: '2' })
		).toEqual({
			seriesIndex: [1],
			dataIndex: 0,
			tooltipSeriesIndex: 1
		});
		expect(
			getReportChartIndexes(linkedChart, { x: '60', series: '1' })
		).toEqual({
			seriesIndex: [0],
			dataIndex: 0,
			tooltipSeriesIndex: 0
		});
	});

	it('takes the first series that has an x value given alone', () => {
		expect(getReportChartIndexes(linkedChart, { x: '1514' })).toEqual({
			seriesIndex: [0],
			dataIndex: 1,
			tooltipSeriesIndex: 0
		});
	});

	it('finds nothing for a point the chart does not have', () => {
		// The table of a record can have series its chart does not, e.g. a gain
		expect(
			getReportChartIndexes(linkedChart, { x: '60', series: '2' })
		).toBeNull();
		expect(
			getReportChartIndexes(linkedChart, { x: '60', series: '1 gain' })
		).toBeNull();
		expect(getReportChartIndexes(linkedChart, { x: '9014' })).toBeNull();
	});
});
