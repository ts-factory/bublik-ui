/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: 2026 OKTET LTD */
import type {
	ReportComparePoint,
	ReportCompareRecordBlock,
	ReportCompareTestBlock
} from '@/shared/types';

import {
	filterChangedContent,
	formatCompareValue,
	formatDeltaPercent,
	getCompareSummary,
	getLargestChanges,
	getRecordStats,
	getRecordStatsById,
	getRecordTotalsById
} from './run-report-compare.utils';
import {
	getCompareChartIndexes,
	getCompareChartPoint,
	getCompareChartResult,
	getCompareXValues
} from './run-report-compare-chart.utils';
import { getValueWidth } from './run-report-compare-table.component';

function point(
	x: number | string,
	base: number | null,
	target: number | null
): ReportComparePoint {
	const hasBoth = base !== null && target !== null;
	const delta = hasBoth ? target - base : null;

	return {
		x_value: x,
		base: base === null ? null : { y_value: base },
		target: target === null ? null : { y_value: target },
		delta,
		delta_percent:
			delta === null || base === null
				? null
				: base === 0
				? delta === 0
					? 0
					: null
				: Number(((100 * delta) / Math.abs(base)).toFixed(2))
	};
}

function record(
	id: string,
	points: ReportComparePoint[],
	presence: ReportCompareRecordBlock['presence'] = 'both'
): ReportCompareRecordBlock {
	return {
		type: 'record-block',
		id,
		label: id,
		presence,
		axis_x: { label: 'packet size', key: 'x_value' },
		axis_y: { label: 'pps', key: 'y_value' },
		series_label: 'queues',
		data: [{ series: '1', presence, points }]
	};
}

function test(records: ReportCompareRecordBlock[]): ReportCompareTestBlock {
	return {
		type: 'test-block',
		id: 'rxonly',
		label: 'rxonly',
		enable_chart_view: true,
		enable_table_view: true,
		common_args: {},
		differing_args: {},
		presence: 'both',
		content: [
			{
				type: 'arg-val-block',
				id: 'rxonly_burst:32',
				label: 'burst: 32',
				args_vals: { burst: 32 },
				presence: 'both',
				content: [
					{
						type: 'measurement-block',
						id: 'rxonly_burst:32_pps',
						label: 'pps',
						presence: 'both',
						content: records
					}
				]
			}
		]
	};
}

describe('getRecordStats', () => {
	it('ignores changes below the threshold', () => {
		const stats = getRecordStats(
			record('r', [point(64, 100, 103), point(128, 100, 98)]),
			5
		);

		expect(stats.change).toBe('unchanged');
		expect(stats.changedPoints).toBe(0);
		expect(stats.comparedPoints).toBe(2);
		expect(stats.maxDeltaPercent).toBe(3);
	});

	it('tells the direction of the changes beyond the threshold', () => {
		expect(getRecordStats(record('r', [point(64, 100, 110)]), 5).change).toBe(
			'increase'
		);
		expect(getRecordStats(record('r', [point(64, 100, 80)]), 5).change).toBe(
			'decrease'
		);
		expect(
			getRecordStats(record('r', [point(64, 100, 80), point(128, 100, 120)]), 5)
				.change
		).toBe('mixed');
	});

	it('keeps the sign of the largest change', () => {
		const stats = getRecordStats(
			record('r', [point(64, 100, 106), point(128, 100, 80)]),
			5
		);

		expect(stats.maxDeltaPercent).toBe(-20);
	});

	it('counts a change from zero although it has no percentage', () => {
		const stats = getRecordStats(record('r', [point(64, 0, 5)]), 5);

		expect(stats.change).toBe('increase');
		expect(stats.maxDeltaPercent).toBeNull();
	});

	it('reports a record or a point that only one run has', () => {
		expect(
			getRecordStats(record('r', [point(64, 100, null)], 'base'), 5).change
		).toBe('base');

		const partial = getRecordStats(
			record('r', [point(64, 100, 100), point(128, null, 50)]),
			5
		);

		expect(partial.change).toBe('partial');
		expect(partial.unmatchedPoints).toBe(1);
	});

	it('follows the threshold', () => {
		const changed = record('r', [point(64, 100, 103)]);

		expect(getRecordStats(changed, 2).change).toBe('increase');
		expect(getRecordStats(changed, 5).change).toBe('unchanged');
	});
});

describe('report comparison summary', () => {
	const content = [
		test([
			record('up', [point(64, 100, 130)]),
			record('down', [point(64, 100, 60), point(128, 100, 93)]),
			record('same', [point(64, 100, 101)]),
			record('gone', [point(64, 100, null)], 'base')
		])
	];
	const statsById = getRecordStatsById(content, 5);

	it('counts the records by what happened to them', () => {
		expect(getCompareSummary(statsById)).toEqual({
			records: 4,
			changed: 2,
			increased: 1,
			decreased: 1,
			mixed: 0,
			onlyBase: 1,
			onlyTarget: 0,
			partial: 0,
			comparedPoints: 4,
			changedPoints: 3
		});
	});

	it('lists the largest change of each record, the largest first', () => {
		const changes = getLargestChanges(content, 5, 10);

		expect(changes.map((change) => change.recordId)).toEqual(['down', 'up']);
		expect(changes[0].point.delta_percent).toBe(-40);
		expect(changes[0].argsValLabel).toBe('burst: 32');
		expect(getLargestChanges(content, 5, 1)).toHaveLength(1);
	});

	it('keeps only what differs between the runs', () => {
		const filtered = filterChangedContent(content, statsById);
		const ids = filtered[0].content[0].content[0].content.map((r) => r.id);

		expect(ids).toEqual(['up', 'down', 'gone']);
		expect(
			filterChangedContent(
				[test([record('same', [point(64, 100, 100)])])],
				getRecordStatsById(content, 5)
			)
		).toEqual([]);
	});

	it('counts the records of a block whatever the filter hides', () => {
		const totals = getRecordTotalsById(content);

		expect(totals.get('rxonly')).toBe(4);
		expect(totals.get('rxonly_burst:32')).toBe(4);
		expect(
			filterChangedContent(content, statsById)[0].content[0].content[0].content
		).toHaveLength(3);
	});
});

describe('formatting', () => {
	it('always shows the sign of a change', () => {
		expect(formatDeltaPercent(3.24)).toBe('+3.24%');
		expect(formatDeltaPercent(-12.34)).toBe('−12.3%');
		expect(formatDeltaPercent(-150.6)).toBe('−151%');
		expect(formatDeltaPercent(249999900)).toBe('+249,999,900%');
		expect(formatDeltaPercent(0)).toBe('0%');
		expect(formatDeltaPercent(null)).toBe('–');
	});

	it('groups the digits of a value', () => {
		expect(formatCompareValue(14880952.381)).toBe('14,880,952.38');
		expect(formatCompareValue('9870.1')).toBe('9,870.1');
		expect(formatCompareValue(null)).toBe('–');
		expect(formatCompareValue('n/a')).toBe('n/a');
	});
});

describe('comparison chart points', () => {
	const item = record('pps', [point(64, 100, 130), point(1514, 100, null)]);
	item.data.push({
		series: '2',
		presence: 'both',
		points: [point(1514, 50, 55)]
	});

	it('names the point of a line: every series has a base and a target one', () => {
		expect(getCompareChartPoint(item, 'values', 0, 0)).toEqual({
			x: '64',
			series: '1'
		});
		expect(getCompareChartPoint(item, 'values', 3, 1)).toEqual({
			x: '1514',
			series: '2'
		});
		expect(getCompareChartPoint(item, 'delta', 1, 1)).toEqual({
			x: '1514',
			series: '2'
		});
		expect(getCompareChartPoint(item, 'values', 9, 0)).toBeNull();
	});

	it('finds the result behind a point: a line is of one run, a bar of the target one', () => {
		const measured = record('pps', [point(64, 100, 130), point(1514, 100, 90)]);
		const [first, second] = measured.data[0].points;
		first.base = { y_value: 100, metadata: { result_id: 11 } };
		first.target = { y_value: 130, metadata: { result_id: 21 } };
		second.base = { y_value: 100, metadata: { result_id: 12 } };

		// The base line of a series comes before its target one
		expect(getCompareChartResult(measured, 'values', 0, 0)).toEqual({
			side: 'base',
			resultId: 11
		});
		expect(getCompareChartResult(measured, 'values', 1, 0)).toEqual({
			side: 'target',
			resultId: 21
		});
		expect(getCompareChartResult(measured, 'delta', 0, 0)).toEqual({
			side: 'target',
			resultId: 21
		});
		// The target value has no result: a bar falls back to the base one
		expect(getCompareChartResult(measured, 'values', 1, 1)).toBeNull();
		expect(getCompareChartResult(measured, 'delta', 0, 1)).toEqual({
			side: 'base',
			resultId: 12
		});
		expect(getCompareChartResult(measured, 'values', 9, 0)).toBeNull();
	});

	it('finds both lines of a point and shows the tooltip at the target one', () => {
		expect(
			getCompareChartIndexes(item, 'values', { x: '64', series: '1' })
		).toEqual({ seriesIndex: [0, 1], dataIndex: 0, tooltipSeriesIndex: 1 });
		// The target run has no value here: the base line has the tooltip
		expect(
			getCompareChartIndexes(item, 'values', { x: '1514', series: '1' })
		).toEqual({ seriesIndex: [0, 1], dataIndex: 1, tooltipSeriesIndex: 0 });
	});

	it('shows the tooltip of a change at a series that has one', () => {
		expect(
			getCompareChartIndexes(item, 'delta', { x: '1514', series: '1' })
		).toEqual({ seriesIndex: [0], dataIndex: 1, tooltipSeriesIndex: 1 });
		expect(getCompareChartIndexes(item, 'delta', { x: '1514' })).toEqual({
			seriesIndex: [1],
			dataIndex: 1,
			tooltipSeriesIndex: 1
		});
	});

	it('finds nothing for a point the chart does not have', () => {
		expect(
			getCompareChartIndexes(item, 'values', { x: '64', series: '2' })
		).toBeNull();
		expect(getCompareChartIndexes(item, 'values', { x: '9014' })).toBeNull();
	});
});

describe('getCompareXValues', () => {
	it('puts the numbers in ascending order before the other values', () => {
		const item = record('pps', [
			point('1728,374', 1, 1),
			point(9014, 1, 1),
			point('42,1472', 1, 1),
			point(60, 1, 1)
		]);
		item.data.push({
			series: '2',
			presence: 'both',
			points: [point(1514, 1, 1), point(60, 1, 1)]
		});

		expect(getCompareXValues(item)).toEqual([
			'60',
			'1514',
			'9014',
			'1728,374',
			'42,1472'
		]);
	});
});

describe('getValueWidth', () => {
	it('counts a separator of a number as half a digit', () => {
		// 1,000.5 and 130: the first is 5 digits and 2 separators wide
		expect(getValueWidth(record('pps', [point(64, 1000.5, 130)]))).toBe(6);
	});
});
