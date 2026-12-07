/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: 2026 OKTET LTD */
import type {
	ReportComparePoint,
	ReportCompareRecordBlock,
	ReportCompareTestBlock
} from '@/shared/types';

import {
	getCompareStackedRecords,
	getCompareStackedSeries,
	getCompareStackedXValues,
	resolveCompareStackedOptions
} from './run-report-compare-stacked.utils';

function point(
	x: number | string,
	base: number | null,
	target: number | null
): ReportComparePoint {
	const hasBoth = base !== null && target !== null;

	return {
		x_value: x,
		base: base === null ? null : { y_value: base },
		target: target === null ? null : { y_value: target },
		delta: hasBoth ? target - base : null,
		delta_percent: hasBoth && base ? (100 * (target - base)) / base : null
	};
}

interface RecordConfig {
	id: string;
	yLabel?: string;
	xLabel?: string;
	seriesLabel?: string;
	series: Record<string, ReportComparePoint[]>;
}

function record(config: RecordConfig): ReportCompareRecordBlock {
	const { id, yLabel = 'pps', xLabel = 'packet size' } = config;

	return {
		type: 'record-block',
		id,
		label: yLabel,
		presence: 'both',
		axis_x: { label: xLabel, key: 'x_value' },
		axis_y: { label: yLabel, key: 'y_value' },
		series_label: config.seriesLabel ?? '',
		data: Object.entries(config.series).map(([series, points]) => ({
			series,
			presence: 'both',
			points
		}))
	};
}

interface BlockConfig {
	burst: number;
	records: ReportCompareRecordBlock[];
}

function test(
	id: string,
	blocks: BlockConfig[],
	enableChartView = true
): ReportCompareTestBlock {
	return {
		type: 'test-block',
		id,
		label: id,
		enable_chart_view: enableChartView,
		enable_table_view: true,
		common_args: {},
		differing_args: {},
		presence: 'both',
		content: blocks.map((block) => ({
			type: 'arg-val-block',
			id: `${id}_burst:${block.burst}`,
			label: `burst: ${block.burst}`,
			args_vals: { burst: block.burst, mode: 'io' },
			presence: 'both',
			content: block.records.map((item) => ({
				type: 'measurement-block',
				id: `${item.id}_measurement`,
				label: `${item.axis_y.label} by queues`,
				presence: 'both',
				content: [item]
			}))
		}))
	};
}

const POINTS = [point(64, 100, 110), point(1514, 50, 50)];

describe('getCompareStackedRecords', () => {
	it('lists the records of the tests that are shown as charts', () => {
		const content = [
			test('rxonly', [
				{ burst: 32, records: [record({ id: 'a', series: { '': POINTS } })] }
			]),
			test(
				'txonly',
				[{ burst: 32, records: [record({ id: 'b', series: { '': POINTS } })] }],
				false
			)
		];

		const records = getCompareStackedRecords(content);

		expect(records.map((item) => item.record.id)).toEqual(['a']);
		expect(records[0].test.id).toBe('rxonly');
		expect(records[0].argsVals.label).toBe('burst: 32');
		expect(records[0].measurement.label).toBe('pps by queues');
	});
});

describe('getCompareStackedSeries', () => {
	it('names a series by its record', () => {
		const records = getCompareStackedRecords([
			test('rxonly', [
				{
					burst: 32,
					records: [
						record({
							id: 'pps',
							seriesLabel: 'queues',
							series: { '1': POINTS, '2': POINTS }
						}),
						record({
							id: 'mbps',
							yLabel: 'throughput',
							series: { '': POINTS }
						})
					]
				}
			])
		]);

		expect(getCompareStackedSeries(records).map((item) => item.name)).toEqual([
			'queues: 1 - pps',
			'queues: 2 - pps',
			'throughput'
		]);
	});

	it('adds the arguments that differ between the records of a test', () => {
		const records = getCompareStackedRecords([
			test('rxonly', [
				{ burst: 32, records: [record({ id: 'a', series: { '': POINTS } })] },
				{ burst: 64, records: [record({ id: 'b', series: { '': POINTS } })] }
			])
		]);

		expect(getCompareStackedSeries(records).map((item) => item.name)).toEqual([
			'pps (burst: 32)',
			'pps (burst: 64)'
		]);
	});

	it('adds the test when the records come from several tests', () => {
		const records = getCompareStackedRecords([
			test('rxonly', [
				{ burst: 32, records: [record({ id: 'a', series: { '': POINTS } })] }
			]),
			test('txonly', [
				{ burst: 64, records: [record({ id: 'b', series: { '': POINTS } })] }
			])
		]);

		expect(getCompareStackedSeries(records).map((item) => item.name)).toEqual([
			'pps (rxonly)',
			'pps (txonly)'
		]);
	});

	it('never gives two series the same name', () => {
		const records = getCompareStackedRecords([
			test('rxonly', [
				{
					burst: 32,
					records: [
						record({ id: 'a', series: { '': POINTS } }),
						record({ id: 'b', series: { '': POINTS } })
					]
				}
			])
		]);
		const names = getCompareStackedSeries(records).map((item) => item.name);

		expect(new Set(names).size).toBe(2);
	});
});

describe('getCompareStackedXValues', () => {
	const numeric = record({ id: 'a', series: { '': POINTS } });
	const lists = record({
		id: 'b',
		series: { '': [point('1700,500', 1, 1), point(9014, 2, 2)] }
	});
	const series = getCompareStackedSeries(
		getCompareStackedRecords([
			test('rxonly', [{ burst: 32, records: [lists, numeric] }])
		])
	);

	it('puts the numbers in ascending order before the other values', () => {
		expect(getCompareStackedXValues(series)).toEqual([
			'64',
			'1514',
			'9014',
			'1700,500'
		]);
	});
});

describe('resolveCompareStackedOptions', () => {
	const records = getCompareStackedRecords([
		test('rxonly', [
			{
				burst: 32,
				records: [
					record({ id: 'pps', series: { '': POINTS } }),
					record({
						id: 'mbps',
						yLabel: 'throughput',
						series: { '': [point(64, 10, null), point(9014, 20, 30)] }
					})
				]
			}
		])
	]);

	it('draws the base and the target line of every series', () => {
		const options = resolveCompareStackedOptions({
			records,
			mode: 'values',
			threshold: 5
		});
		const series = options.series as Array<{
			name: string;
			yAxisIndex: number;
			data: unknown[];
		}>;

		expect(series.map((item) => item.name)).toEqual([
			'pps',
			'pps',
			'throughput',
			'throughput'
		]);
		// One value axis per unit
		expect(options.yAxis).toHaveLength(2);
		expect(series.map((item) => item.yAxisIndex)).toEqual([0, 0, 1, 1]);
		// A series goes through its own x values only
		expect(series[0].data).toEqual([
			['64', 100],
			['1514', 50]
		]);
		// A value one run does not have is a gap in the line of that run
		expect(series[3].data).toEqual([
			['64', '-'],
			['9014', 30]
		]);
	});

	it('draws the change of every series on one axis', () => {
		const options = resolveCompareStackedOptions({
			records,
			mode: 'delta',
			threshold: 5
		});
		const series = options.series as Array<{ name: string; data: unknown[] }>;

		expect(series.map((item) => item.name)).toEqual(['pps', 'throughput']);
		expect(Array.isArray(options.yAxis)).toBe(false);
		expect(series[0].data).toEqual([
			['64', 10],
			['1514', 0]
		]);
		expect(series[1].data).toEqual([
			['64', '-'],
			['9014', 50]
		]);
	});
});
