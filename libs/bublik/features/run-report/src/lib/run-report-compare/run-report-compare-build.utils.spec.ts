/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: 2026 OKTET LTD */
import { describe, expect, it } from 'vitest';

import type {
	ArgsValBlock,
	RecordBlock,
	ReportCompareRecordBlock,
	ReportCompareRoot,
	ReportPoint,
	ReportRoot,
	ReportSeries,
	TestBlock
} from '@/shared/types';

import {
	buildReportCompare,
	getDelta,
	splitCommonArgs
} from './run-report-compare-build.utils';

type Points = Array<[x: number | string, y: number | null]>;

function points(values: Points, resultId = 1): ReportPoint[] {
	return values.map(
		([x, y]) =>
			({
				x_value: x,
				y_value: y,
				metadata: { result_id: resultId, has_error: false }
			} as unknown as ReportPoint)
	);
}

interface RecordConfig {
	/** The measurement the record is of: the last part of its ID. */
	measurement?: number;
	label?: string;
	seriesLabel?: string;
	series: Record<string, Points>;
	gains?: string[];
	view?: 'chart' | 'table' | 'both';
	/** The report has folded the only series into the arguments. */
	folded?: boolean;
}

function record(config: RecordConfig): RecordBlock {
	const { measurement = 8, label = 'pps (pps)', view = 'both' } = config;
	const { seriesLabel = '', gains = [], folded = false } = config;
	const data = Object.entries(config.series).map(
		([name, values]): ReportSeries =>
			folded
				? { points: points(values) }
				: { series: name, points: points(values) }
	);
	const numeric = (series: ReportSeries): ReportSeries => ({
		...series,
		points: series.points.filter((point) => typeof point.x_value === 'number')
	});

	return {
		type: 'record-block',
		id: `block_${measurement}_${measurement}`,
		label,
		chart:
			view === 'table'
				? undefined
				: {
						warnings: [],
						axis_x: { label: 'packet size', key: 'x_value', values: [] },
						axis_y: { label, key: 'y_value' },
						...(folded ? {} : { series_label: seriesLabel }),
						data: data.map(numeric)
				  },
		table:
			view === 'chart'
				? undefined
				: {
						warnings: [],
						formatters: gains.length
							? Object.fromEntries(gains.map((name) => [name, '%']))
							: undefined,
						labels: {
							x_value: 'packet size',
							y_value: label,
							...(folded ? {} : { series: seriesLabel })
						},
						data: [
							...data,
							...gains.map((name) => ({
								series: name,
								points: [{ x_value: 64, y_value: 5 } as unknown as ReportPoint]
							}))
						]
				  }
	};
}

function block(
	args: Record<string, string | number>,
	records: RecordBlock[],
	subtitle = 'Pps (pps, mean)'
): ArgsValBlock {
	const label = Object.entries(args)
		.map(([name, value]) => `${name}: ${value}`)
		.join(' | ');

	return {
		type: 'arg-val-block',
		id: `test_${label.replace(/ /g, '')}`,
		label,
		args_vals: args,
		content: [
			{ type: 'measurement-block', id: 'm', label: subtitle, content: records }
		]
	};
}

function test(
	id: string,
	blocks: ArgsValBlock[],
	commonArgs: Record<string, string> = {}
): TestBlock {
	return {
		type: 'test-block',
		id,
		label: id,
		enable_table_view: true,
		enable_chart_view: true,
		common_args: commonArgs,
		content: blocks
	};
}

function report(content: TestBlock[], warnings: string[] = []): ReportRoot {
	return {
		content,
		warnings,
		unprocessed_iters: [],
		config: { name: 'Performance', description: '', version: 0 }
	};
}

function compare(base: ReportRoot, target: ReportRoot): ReportCompareRoot {
	return buildReportCompare({ base, target, baseRunId: 1, targetRunId: 2 });
}

function getRecords(result: ReportCompareRoot): ReportCompareRecordBlock[] {
	return result.content.flatMap((item) =>
		item.content.flatMap((argsVal) =>
			argsVal.content.flatMap((measurement) => measurement.content)
		)
	);
}

describe('getDelta', () => {
	it('counts the change from the base value', () => {
		expect(getDelta(100, 130)).toEqual({ delta: 30, delta_percent: 30 });
		expect(getDelta(-200, -150)).toEqual({ delta: 50, delta_percent: 25 });
		expect(getDelta(714946.7, 714869.3)).toEqual({
			delta: -77.3999999999,
			delta_percent: -0.01
		});
	});

	it('has no percentage from zero, and none without two numbers', () => {
		expect(getDelta(0, 5)).toEqual({ delta: 5, delta_percent: null });
		expect(getDelta(0, 0)).toEqual({ delta: 0, delta_percent: 0 });
		expect(getDelta('N/A', 5)).toEqual({ delta: null, delta_percent: null });
		expect(getDelta(5, null)).toEqual({ delta: null, delta_percent: null });
	});
});

describe('splitCommonArgs', () => {
	it('tells the arguments both runs keep from the ones they differ in', () => {
		expect(
			splitCommonArgs(
				{ burst: '32', mode: 'rxonly', txd: '512' },
				{ burst: '64', mode: 'rxonly', env: 'peer' }
			)
		).toEqual({
			common: { mode: 'rxonly' },
			differing: { burst: { base: '32', target: '64' } }
		});
	});

	it('keeps the arguments of the only run a test has results in', () => {
		expect(splitCommonArgs(undefined, { burst: '64' })).toEqual({
			common: { burst: '64' },
			differing: {}
		});
	});
});

describe('buildReportCompare', () => {
	it('matches the points of the two runs and counts their change', () => {
		const result = compare(
			report([
				test('rxonly', [
					block({ burst: 32 }, [
						record({
							seriesLabel: 'queues',
							series: {
								one: [
									[64, 100],
									[1514, 50]
								],
								two: [[64, 200]]
							}
						})
					])
				])
			]),
			report([
				test('rxonly', [
					block({ burst: 32 }, [
						record({
							seriesLabel: 'queues',
							series: {
								four: [[64, 400]],
								one: [
									[9014, 10],
									[64, 130]
								]
							}
						})
					])
				])
			])
		);

		expect(result).toMatchObject({ base_run_id: 1, target_run_id: 2 });
		expect(result.content[0]).toMatchObject({
			id: 'rxonly',
			presence: 'both',
			content: [{ id: 'rxonly_burst:32', label: 'burst: 32' }]
		});

		const [item] = getRecords(result);

		expect(item).toMatchObject({
			id: 'rxonly_burst:32_Pps(pps,mean)_pps(pps)',
			label: 'pps (pps)',
			presence: 'both',
			axis_x: { label: 'packet size', key: 'x_value' },
			axis_y: { label: 'pps (pps)', key: 'y_value' },
			series_label: 'queues'
		});
		// The series of the target run come first, then the ones it lacks
		expect(item.data.map((series) => [series.series, series.presence])).toEqual(
			[
				['four', 'target'],
				['one', 'both'],
				['two', 'base']
			]
		);
		expect(item.data[1].points).toEqual([
			{
				x_value: 64,
				base: { y_value: 100, metadata: { result_id: 1, has_error: false } },
				target: { y_value: 130, metadata: { result_id: 1, has_error: false } },
				delta: 30,
				delta_percent: 30
			},
			{
				x_value: 1514,
				base: { y_value: 50, metadata: { result_id: 1, has_error: false } },
				target: null,
				delta: null,
				delta_percent: null
			},
			{
				x_value: 9014,
				base: null,
				target: { y_value: 10, metadata: { result_id: 1, has_error: false } },
				delta: null,
				delta_percent: null
			}
		]);
	});

	it('leaves out the gain columns and the x values a table fills in', () => {
		const table = record({
			view: 'table',
			seriesLabel: 'queues',
			series: {
				'1': [
					[64, 100],
					['1700,500', 7]
				],
				'2': [[64, 150]]
			},
			gains: ['2 gain']
		});
		// A table has every x value in every series: the missing ones are empty
		table.table?.data[1].points.push({
			x_value: '1700,500',
			y_value: null
		} as unknown as ReportPoint);

		const source = report([test('rxonly', [block({}, [table])])]);
		const [item] = getRecords(compare(source, source));

		expect(item.data.map((series) => series.series)).toEqual(['1', '2']);
		expect(item.data[0].points.map((point) => point.x_value)).toEqual([
			64,
			'1700,500'
		]);
		expect(item.data[1].points.map((point) => point.x_value)).toEqual([64]);
	});

	it('keeps the order of the report where a table puts a series first', () => {
		const both = record({
			seriesLabel: 'queues',
			series: { eight: [[64, 1]], one: [[64, 2]] },
			gains: ['eight gain']
		});
		// The series the gains are counted against is the first one of a table
		both.table?.data.reverse();

		const source = report([test('rxonly', [block({}, [both])])]);
		const [item] = getRecords(compare(source, source));

		expect(item.data.map((series) => series.series)).toEqual(['eight', 'one']);
	});

	it('marks what one run only has, at every level', () => {
		const series = { '': [[64, 1]] as Points };
		const result = compare(
			report([
				test('rxonly', [
					block({ burst: 32 }, [record({ series })]),
					block({ burst: 64 }, [record({ series })])
				]),
				test('l2fwd', [block({}, [record({ series })])]),
				test('txonly', [block({}, [record({ series })])])
			]),
			report([
				test('rxonly', [
					block({ burst: 32 }, [
						record({ series }),
						record({ series, label: 'throughput (Mbps)', measurement: 9 })
					])
				]),
				test('txonly', [block({}, [record({ series })])])
			])
		);

		// A test of the base run only goes after the one it follows there
		expect(result.content.map((item) => [item.id, item.presence])).toEqual([
			['rxonly', 'both'],
			['l2fwd', 'base'],
			['txonly', 'both']
		]);
		expect(
			result.content[0].content.map((item) => [item.label, item.presence])
		).toEqual([
			['burst: 32', 'both'],
			['burst: 64', 'base']
		]);
		expect(
			getRecords(result)
				.slice(0, 2)
				.map((item) => [item.label, item.presence])
		).toEqual([
			['pps (pps)', 'both'],
			['throughput (Mbps)', 'target']
		]);
	});

	it('pairs records of one name by their measurement', () => {
		const first = { '': [[64, 1]] as Points };
		const second = { '': [[64, 2]] as Points };
		const result = compare(
			report([
				test('rxonly', [
					block({}, [
						record({ series: second, measurement: 9 }),
						record({ series: first, measurement: 8 })
					])
				])
			]),
			report([
				test('rxonly', [
					block({}, [
						record({ series: first, measurement: 8 }),
						record({ series: second, measurement: 9 })
					])
				])
			])
		);

		expect(
			getRecords(result).map((item) => [
				item.id,
				item.data[0].points[0].delta_percent
			])
		).toEqual([
			['rxonly__Pps(pps,mean)_pps(pps)', 0],
			['rxonly__Pps(pps,mean)_pps(pps)_1', 0]
		]);
	});

	it('reports the arguments that are constant in both runs', () => {
		const series = { '': [[64, 1]] as Points };
		const result = compare(
			report([
				test('rxonly', [block({}, [record({ series })])], {
					burst: '32',
					mode: 'rxonly'
				})
			]),
			report([
				test('rxonly', [block({}, [record({ series })])], {
					burst: '64',
					mode: 'rxonly'
				})
			])
		);

		expect(result.content[0]).toMatchObject({
			common_args: { mode: 'rxonly' },
			differing_args: { burst: { base: '32', target: '64' } },
			content: [{ label: '', presence: 'both' }]
		});
	});

	it('keeps an argument that is constant in one run among the values', () => {
		const series = { '': [[64, 1]] as Points };
		const result = compare(
			// The burst is the same in every result of the base run: its report
			// has it among the common arguments
			report([
				test('rxonly', [block({ txd: 512 }, [record({ series })])], {
					burst: '32'
				})
			]),
			report([
				test('rxonly', [
					block({ burst: 32, txd: 512 }, [record({ series })]),
					block({ burst: 64, txd: 512 }, [record({ series })])
				])
			])
		);

		expect(result.content[0]).toMatchObject({
			common_args: {},
			differing_args: {}
		});
		expect(
			result.content[0].content.map((item) => [
				item.label,
				item.args_vals,
				item.presence
			])
		).toEqual([
			['burst: 32 | txd: 512', { burst: 32, txd: 512 }, 'both'],
			['burst: 64 | txd: 512', { burst: 64, txd: 512 }, 'target']
		]);
	});

	it('puts back a series the report of one run folded into a block', () => {
		const result = compare(
			// One series in the block: the report shows its arguments with the
			// ones of the block and leaves the series without a name
			report([
				test('txonly', [
					block({ cores: 4, queues: 'four' }, [
						record({ folded: true, series: { '': [[64, 100]] } })
					])
				])
			]),
			report([
				test('txonly', [
					block({ cores: 4 }, [
						record({
							seriesLabel: 'TX queues',
							series: { four: [[64, 110]], two: [[64, 50]] }
						})
					])
				])
			])
		);

		expect(result.content[0].content).toHaveLength(1);
		expect(result.content[0].content[0]).toMatchObject({
			label: 'cores: 4',
			args_vals: { cores: 4 },
			presence: 'both'
		});

		const [item] = getRecords(result);

		expect(item.series_label).toBe('TX queues');
		expect(item.data.map((series) => [series.series, series.presence])).toEqual(
			[
				['four', 'both'],
				['two', 'target']
			]
		);
		expect(item.data[0].points[0].delta_percent).toBe(10);
	});

	it('leaves a folded series as the reports have it when both fold it', () => {
		const folded = (value: number) =>
			report([
				test('txonly', [
					block({ cores: 4, queues: 8 }, [
						record({ folded: true, series: { '': [[64, value]] } })
					])
				])
			]);
		const result = compare(folded(100), folded(120));

		expect(result.content[0].content[0]).toMatchObject({
			label: 'cores: 4 | queues: 8',
			presence: 'both'
		});
		expect(getRecords(result)[0]).toMatchObject({
			series_label: '',
			data: [{ series: '', presence: 'both' }]
		});
	});

	it('takes the points of a test without tables from its charts', () => {
		const chart = record({
			view: 'chart',
			seriesLabel: 'queues',
			series: {
				'1': [
					[64, 100],
					['1700,500', 7]
				]
			}
		});
		const source = report([test('rxonly', [block({}, [chart])])]);
		const [item] = getRecords(compare(source, source));

		// A chart has no points for x values that are not numbers
		expect(item.data[0].points.map((point) => point.x_value)).toEqual([64]);
		expect(item.series_label).toBe('queues');
	});

	it('collects the warnings and the unprocessed iterations of both', () => {
		const base = report([], ['no results', 'bad config']);
		const target = report([], ['bad config']);
		const iteration = {
			test_name: 'rxonly',
			args_vals: {},
			common_args: {},
			reasons: ['The test has no argument burst']
		};
		target.unprocessed_iters = [iteration];

		expect(compare(base, target)).toMatchObject({
			warnings: ['no results', 'bad config'],
			unprocessed_iters: { base: [], target: [iteration] },
			content: []
		});
	});
});
