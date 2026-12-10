/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: 2026 OKTET LTD */
import { describe, expect, it } from 'vitest';

import { fitRunTabs } from './run-tabs.utils';

const TAB = 90;
const GAP = 4;
const MORE = 60;

function fit(count: number, available: number, selectedIndex = 0): number[] {
	return fitRunTabs({
		tabWidths: Array.from({ length: count }, () => TAB),
		available,
		gap: GAP,
		moreWidth: MORE,
		selectedIndex
	});
}

describe('fitRunTabs', () => {
	it('keeps every tab when they all fit', () => {
		expect(fit(3, 3 * TAB + 2 * GAP)).toEqual([0, 1, 2]);
	});

	it('keeps the tabs that fit beside the "+N" button', () => {
		// Room for three tabs and the button, not for four tabs.
		const available = 3 * TAB + 3 * GAP + MORE;

		expect(fit(14, available)).toEqual([0, 1, 2]);
	});

	it('keeps the selected tab when it would have overflowed', () => {
		const available = 3 * TAB + 3 * GAP + MORE;

		expect(fit(14, available, 9)).toEqual([0, 1, 9]);
	});

	it('keeps the selected tab even when nothing else fits', () => {
		expect(fit(14, TAB, 5)).toEqual([5]);
	});

	it('falls back to the first tab when the selection is not listed', () => {
		expect(fit(14, TAB, -1)).toEqual([0]);
	});
});
