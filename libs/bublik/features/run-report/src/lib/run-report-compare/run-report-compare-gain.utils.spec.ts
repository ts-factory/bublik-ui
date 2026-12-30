/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: 2026 OKTET LTD */
import { describe, expect, it } from 'vitest';

import type {
	ReportComparePoint,
	ReportCompareRecordBlock,
	ReportRoot,
	ReportTable
} from '@/shared/types';

import {
	formatGainDelta,
	getCompareColumns,
	getCompareGain,
	getGainBaseSeries
} from './run-report-compare-gain.utils';

function point(
	x: number,
	base: number | null,
	target: number | null
): ReportComparePoint {
	return {
		x_value: x,
		base: base === null ? null : { y_value: base },
		target: target === null ? null : { y_value: target },
		delta: null,
		delta_percent: null
	};
}

function record(series: string[]): ReportCompareRecordBlock {
	return {
		type: 'record-block',
		id: 'pps',
		label: 'pps',
		presence: 'both',
		axis_x: { label: 'packet size', key: 'x_value' },
		axis_y: { label: 'pps', key: 'y_value' },
		series_label: 'queues',
		data: series.map((name) => ({
			series: name,
			presence: 'both',
			points: [point(64, 100, 100)]
		}))
	};
}

function table(series: string[], gains: string[]): ReportTable {
	return {
		warnings: [],
		formatters: Object.fromEntries(gains.map((name) => [name, '%'])),
		data: [...series, ...gains].map((name) => ({ series: name, points: [] }))
	};
}

function test(id: string, tables: Array<ReportTable | undefined>) {
	return {
		type: 'test-block',
		id,
		label: id,
		enable_table_view: true,
		enable_chart_view: true,
		common_args: {},
		content: [
			{
				id: `${id}_args`,
				type: 'arg-val-block',
				label: '',
				args_vals: {},
				content: [
					{
						id: `${id}_pps`,
						type: 'measurement-block',
						label: 'pps',
						content: tables.map((item, idx) => ({
							type: 'record-block',
							id: `${id}_${idx}`,
							table: item
						}))
					}
				]
			}
		]
	} satisfies ReportRoot['content'][number];
}

describe('getGainBaseSeries', () => {
	it('finds the series the tables of a test have no gain column for', () => {
		const content = [
			test('rxonly', [
				undefined,
				table(['1, 1', '8, 8', '4, 4'], ['8, 8 gain', '4, 4 gain'])
			]),
			test('l2fwd', [{ warnings: [], data: [{ points: [] }] }])
		];

		expect(getGainBaseSeries(content)).toEqual(new Map([['rxonly', '1, 1']]));
	});
});

describe('getCompareColumns', () => {
	const item = record(['8, 8', '4, 4', '1, 1']);

	it('keeps the series of a record that has no gains', () => {
		expect(getCompareColumns(item)).toEqual([
			{ kind: 'series', index: 0 },
			{ kind: 'series', index: 1 },
			{ kind: 'series', index: 2 }
		]);
		// The base series is not in the record: there is nothing to count from
		expect(getCompareColumns(item, '2, 2')).toHaveLength(3);
		expect(getCompareColumns(record(['1, 1']), '1, 1')).toHaveLength(1);
	});

	it('puts the base series first and the gains after the series', () => {
		expect(getCompareColumns(item, '1, 1')).toEqual([
			{ kind: 'series', index: 2 },
			{ kind: 'series', index: 0 },
			{ kind: 'series', index: 1 },
			{ kind: 'gain', index: 0 },
			{ kind: 'gain', index: 1 }
		]);
	});

	it('puts every gain next to its series when they are paired', () => {
		expect(getCompareColumns(item, '1, 1', true)).toEqual([
			{ kind: 'series', index: 2 },
			{ kind: 'series', index: 0 },
			{ kind: 'gain', index: 0 },
			{ kind: 'series', index: 1 },
			{ kind: 'gain', index: 1 }
		]);
	});
});

describe('getCompareGain', () => {
	it('counts the gain of each run and how it changed', () => {
		expect(getCompareGain(point(64, 150, 180), point(64, 100, 150))).toEqual({
			base: 50,
			target: 20,
			delta: -30
		});
	});

	it('has no gain where a value is missing or the base one is zero', () => {
		expect(getCompareGain(point(64, 150, null), point(64, 100, 150))).toEqual({
			base: 50,
			target: null,
			delta: null
		});
		expect(getCompareGain(point(64, 150, 180), point(64, 0, 150))).toEqual({
			base: null,
			target: 20,
			delta: null
		});
		expect(getCompareGain(point(64, 150, 180))).toEqual({
			base: null,
			target: null,
			delta: null
		});
	});
});

describe('formatGainDelta', () => {
	it('shows the change in percentage points, with its sign', () => {
		expect(formatGainDelta(3.24)).toBe('+3.24 pp');
		expect(formatGainDelta(-12.34)).toBe('−12.3 pp');
		expect(formatGainDelta(0)).toBe('0 pp');
	});
});
