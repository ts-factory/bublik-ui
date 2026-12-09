/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: 2026 OKTET LTD */
import { describe, expect, it } from 'vitest';

import { SingleMeasurementChart } from '@/services/bublik-api';

import {
	resolveOptions,
	resolveStackedOptions,
	resolveXAxisType
} from './measurement-chart.component.utils';

function createChart(
	dataset: SingleMeasurementChart['dataset']
): SingleMeasurementChart {
	return {
		id: 1,
		title: 'Throughput',
		subtitle: '',
		axis_x: { key: 'start', label: 'Start' },
		axis_y: { key: 'value', label: 'Throughput' },
		dataset
	};
}

const state = {
	mode: 'line',
	isGlobalZoomEnabled: false,
	isSlidersVisible: false,
	isFullScreen: false
};

describe('resolveXAxisType', () => {
	it('is a time axis for dates, also when a Y value is undefined', () => {
		const dataset: SingleMeasurementChart['dataset'] = [
			['start', 'value'],
			['2026-12-01T10:00:00Z', 1.5],
			['2026-12-02T10:00:00Z', null]
		];

		expect(resolveXAxisType('start', dataset)).toBe('time');
	});

	it('is a value axis for numbers and for an undefined X value', () => {
		expect(
			resolveXAxisType('start', [
				['start', 'value'],
				[1, 1.5],
				[2, null]
			])
		).toBe('value');
		expect(
			resolveXAxisType('start', [
				['start', 'value'],
				['2026-12-01T10:00:00Z', 1.5],
				[null, 2]
			])
		).toBe('value');
	});
});

describe('resolveOptions', () => {
	it('passes an undefined value to ECharts as null, to leave a gap', () => {
		const dataset: SingleMeasurementChart['dataset'] = [
			['start', 'value'],
			[1, 1.5],
			[2, null],
			[3, 2.5]
		];

		const options = resolveOptions(createChart(dataset), state, {});

		expect(options.dataset).toEqual({ source: dataset });
		expect(options.series).toEqual([
			expect.objectContaining({
				type: 'line',
				encode: { x: 'start', y: 'value' }
			})
		]);
	});
});

describe('resolveStackedOptions', () => {
	it('passes an undefined value of each chart to ECharts as null', () => {
		const first = createChart([
			['start', 'value'],
			[1, null],
			[2, 2]
		]);
		const second = createChart([
			['start', 'value'],
			[1, 3],
			[2, null]
		]);

		const options = resolveStackedOptions([first, second]);

		expect(options.dataset).toEqual([
			{ id: 'dataset_0', source: first.dataset },
			{ id: 'dataset_1', source: second.dataset }
		]);
	});
});
