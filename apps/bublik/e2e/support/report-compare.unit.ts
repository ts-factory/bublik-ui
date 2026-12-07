/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: 2026 OKTET LTD */
// Run with `pnpm run e2e:unit`. Named `.unit.ts` so Playwright never collects it.
/* eslint-disable playwright/expect-expect -- node:assert, not Playwright's expect */
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import { compareReports, compareTags } from './report-compare.ts';
import type { Report } from './report-compare.ts';

type Series = Record<string, Array<[x: number, y: number]>>;

function report(records: Record<string, Series>, gains: string[] = []): Report {
	return {
		content: [
			{
				id: 'rxonly',
				label: 'rxonly',
				enable_chart_view: true,
				enable_table_view: true,
				content: [
					{
						id: 'rxonly_burst:32',
						label: 'burst: 32',
						content: [
							{
								id: 'rxonly_burst:32_8-9',
								label: 'Pps (pps, mean)',
								content: Object.entries(records).map(([label, series]) => ({
									label,
									table: {
										formatters: Object.fromEntries(
											gains.map((name) => [name, '%'])
										),
										data: Object.entries(series).map(([name, points]) => ({
											series: name,
											points: points.map(([x, y]) => ({
												x_value: x,
												y_value: y,
												metadata: {}
											}))
										}))
									}
								}))
							}
						]
					}
				]
			}
		]
	};
}

describe('compareReports', () => {
	test('matches the points of two reports and counts their change', () => {
		const [rxonly] = compareReports(
			report({ 'pps (pps)': { one: [[64, 100]], two: [[64, 50]] } }),
			report({
				'pps (pps)': { one: [[64, 130]] },
				'throughput (Mbps)': { one: [[64, 7]] }
			})
		);

		assert.deepEqual(
			rxonly.records.map((record) => [record.id, record.presence]),
			[
				['rxonly_burst:32_Pps(pps,mean)_pps(pps)', 'both'],
				['rxonly_burst:32_Pps(pps,mean)_throughput(Mbps)', 'target']
			]
		);
		assert.deepEqual(rxonly.records[0].data[0].points, [
			{
				base: { y_value: 100 },
				target: { y_value: 130 },
				delta: 30,
				delta_percent: 30
			},
			{
				base: { y_value: 50 },
				target: null,
				delta: null,
				delta_percent: null
			}
		]);
	});

	test('leaves the gain columns of a table out', () => {
		const source = report(
			{ 'pps (pps)': { one: [[64, 100]], 'two gain': [[64, 5]] } },
			['two gain']
		);
		const [rxonly] = compareReports(source, source);

		assert.equal(rxonly.records[0].data[0].points.length, 1);
	});
});

describe('tags of the compared runs', () => {
	test('tells the changed, the one-sided and the shared tags apart', () => {
		assert.deepEqual(
			compareTags(
				['arch=x86_64', 'kernel=6.6.30', 'nightly', 'turbo=off'],
				['arch=x86_64', 'kernel=6.8.12', 'nightly', 'debug-build']
			),
			{
				changed: ['kernel'],
				onlyBase: ['turbo=off'],
				onlyTarget: ['debug-build'],
				shared: ['arch=x86_64', 'nightly']
			}
		);
	});

	test('does not pair a name a run has twice or has without a value', () => {
		assert.deepEqual(
			compareTags(['nic=a', 'nic=b', 'debug'], ['nic=a', 'nic=c', 'debug=1']),
			{
				changed: [],
				onlyBase: ['nic=b', 'debug'],
				onlyTarget: ['nic=c', 'debug=1'],
				shared: ['nic=a']
			}
		);
	});
});
