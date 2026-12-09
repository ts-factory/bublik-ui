/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: 2026 OKTET LTD */
import { describe, expect, it } from 'vitest';

import { ReportPoint, ReportSeries } from '@/shared/types';

import {
	formatStackedTooltipValue,
	getStackedDatasetSource
} from './run-report-stacked.utils';

const chart = {
	axis_x: { key: 'x_value', label: 'Packet size', values: [64, 128, 256] },
	axis_y: { key: 'y_value', label: 'Throughput' }
};

function createPoint(
	x: string,
	y: ReportPoint['y_value'],
	resultId: number
): ReportPoint {
	// The index signature of ReportPoint leaves out its metadata object
	return {
		series: 'Suricata Rules',
		x_value: x,
		y_value: y,
		metadata: { iteration_id: resultId * 10, result_id: resultId }
	} as ReportPoint;
}

describe('getStackedDatasetSource', () => {
	it('keeps an undefined value as null rather than turning it into zero', () => {
		const series: ReportSeries = {
			points: [
				createPoint('64', '1.5', 1),
				createPoint('128', null, 2),
				createPoint('256', 0, 3)
			]
		};

		expect(getStackedDatasetSource(chart, series)).toEqual([
			{ x_value: 64, y_value: 1.5, iteration_id: 10, result_id: 1 },
			{ x_value: 128, y_value: null, iteration_id: 20, result_id: 2 },
			{ x_value: 256, y_value: 0, iteration_id: 30, result_id: 3 }
		]);
	});

	it('falls back to zero ids for a point without metadata', () => {
		const series: ReportSeries = {
			points: [{ series: 'Suricata Rules', x_value: '64', y_value: '2' }]
		};

		expect(getStackedDatasetSource(chart, series)).toEqual([
			{ x_value: 64, y_value: 2, iteration_id: 0, result_id: 0 }
		]);
	});
});

describe('formatStackedTooltipValue', () => {
	it('shows an undefined value as N/A', () => {
		expect(formatStackedTooltipValue(null)).toBe('N/A');
		expect(formatStackedTooltipValue(undefined)).toBe('N/A');
	});

	it('rounds a number to two decimals', () => {
		expect(formatStackedTooltipValue(1.23456)).toBe(
			(1.23).toLocaleString(undefined, { maximumFractionDigits: 2 })
		);
		expect(formatStackedTooltipValue(0)).toBe('0');
	});

	it('shows any other value as is', () => {
		expect(formatStackedTooltipValue('N/A')).toBe('N/A');
	});
});
