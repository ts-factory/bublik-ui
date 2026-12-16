/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: 2026 OKTET LTD */
import { describe, expect, it } from 'vitest';

import { formatElapsed, getPendingIterationsLabel } from './pending-results';

describe('formatElapsed', () => {
	const start = '2026-12-16T03:28:13Z';
	const after = (seconds: number) => Date.parse(start) + seconds * 1000;

	it('counts minutes and seconds', () => {
		expect(formatElapsed(start, after(42))).toBe('0:42');
		expect(formatElapsed(start, after(605))).toBe('10:05');
	});

	it('counts hours past one', () => {
		expect(formatElapsed(start, after(3 * 3600 + 7 * 60 + 9))).toBe('3:07:09');
	});

	it('does not go below zero or read a bad date', () => {
		expect(formatElapsed(start, after(-5))).toBe('0:00');
		expect(formatElapsed('not a date', after(5))).toBe('');
	});
});

describe('getPendingIterationsLabel', () => {
	it('says how many iterations of the test are yet to run', () => {
		expect(getPendingIterationsLabel('stress', 12)).toBe(
			'12 more iterations of stress to run · parameters shown when each starts'
		);
		expect(getPendingIterationsLabel('stress', 1)).toMatch(
			/^1 more iteration of/
		);
	});

	it('has nothing to say when none is', () => {
		expect(getPendingIterationsLabel('stress', 0)).toBeNull();
		expect(getPendingIterationsLabel('stress', undefined)).toBeNull();
	});
});
