/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: 2026 OKTET LTD */
import {
	getCompareTagsDiff,
	getRunsDistance
} from './run-report-compare-header.utils';

describe('tags of the compared runs', () => {
	it('pairs the tags by name and tells which values differ', () => {
		expect(
			getCompareTagsDiff(
				['arch=x86_64', 'kernel=6.6.30', 'nightly', 'turbo=off'],
				['arch=x86_64', 'kernel=6.8.12', 'nightly', 'debug-build']
			)
		).toEqual({
			changed: [{ key: 'kernel', base: '6.6.30', target: '6.8.12' }],
			onlyBase: ['turbo=off'],
			onlyTarget: ['debug-build'],
			shared: ['arch=x86_64', 'nightly']
		});
	});

	it('keeps the order of the base run', () => {
		const diff = getCompareTagsDiff(
			['b=1', 'a=1', 'c=1'],
			['a=2', 'c=1', 'b=2']
		);

		expect(diff.changed.map((change) => change.key)).toEqual(['b', 'a']);
	});

	it('splits a tag at its first equals sign', () => {
		expect(getCompareTagsDiff(['opts=a=1'], ['opts=a=2']).changed).toEqual([
			{ key: 'opts', base: 'a=1', target: 'a=2' }
		]);
	});

	it('does not pair a name a run has more than once', () => {
		expect(
			getCompareTagsDiff(['nic=a', 'nic=b', 'os=x'], ['nic=a', 'nic=c', 'os=x'])
		).toEqual({
			changed: [],
			onlyBase: ['nic=b'],
			onlyTarget: ['nic=c'],
			shared: ['nic=a', 'os=x']
		});
	});

	it('does not pair a tag that has a value with one that has none', () => {
		expect(getCompareTagsDiff(['debug'], ['debug=1'])).toEqual({
			changed: [],
			onlyBase: ['debug'],
			onlyTarget: ['debug=1'],
			shared: []
		});
	});

	it('has nothing to tell of runs without tags', () => {
		expect(getCompareTagsDiff([], [])).toEqual({
			changed: [],
			onlyBase: [],
			onlyTarget: [],
			shared: []
		});
	});
});

describe('distance between the compared runs', () => {
	const base = '2026-04-24T09:09:00Z';

	it('is told in the largest unit that fits', () => {
		expect(getRunsDistance(base, '2026-04-24T09:10:00Z')).toBe('1 min later');
		expect(getRunsDistance(base, '2026-04-24T14:09:00Z')).toBe('5 h later');
		expect(getRunsDistance(base, '2026-04-25T09:09:00Z')).toBe('24 h later');
		expect(getRunsDistance(base, '2026-05-08T09:09:00Z')).toBe('14 days later');
	});

	it('says which way round the runs are', () => {
		expect(getRunsDistance(base, '2026-04-22T09:09:00Z')).toBe(
			'2 days earlier'
		);
		expect(getRunsDistance(base, '2026-04-24T09:09:20Z')).toBe(
			'at the same time'
		);
	});

	it('is not told without both starts', () => {
		expect(getRunsDistance(base, undefined)).toBeNull();
		expect(getRunsDistance('', base)).toBeNull();
		expect(getRunsDistance(base, 'not a date')).toBeNull();
	});
});
