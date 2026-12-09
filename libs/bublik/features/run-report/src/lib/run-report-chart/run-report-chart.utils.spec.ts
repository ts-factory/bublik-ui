/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: 2026 OKTET LTD */
import { describe, expect, it } from 'vitest';

import { ReportChart } from '@/shared/types';

import { resolveRunReportChartOptions } from './run-report-chart.utils';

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
