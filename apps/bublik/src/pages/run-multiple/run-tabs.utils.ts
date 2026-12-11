/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: 2026 OKTET LTD */

interface FitRunTabsOptions {
	/** Rendered width of each run's tab, in the order the link lists the runs. */
	tabWidths: readonly number[];
	/** Width the strip of tabs may take. */
	available: number;
	/** Space between two neighbouring tabs. */
	gap: number;
	/** Width of the "+N" button that opens the rest of the runs. */
	moreWidth: number;
	/** The run whose details are shown; its tab is never hidden. */
	selectedIndex: number;
}

/**
 * Which tabs stay in the strip, by index, when they do not all fit: as many as
 * fit from the start of the list beside the "+N" button, with the selected run
 * always among them, so the run whose details are shown keeps its tab.
 */
function fitRunTabs(options: FitRunTabsOptions): number[] {
	const { tabWidths, available, gap, moreWidth, selectedIndex } = options;
	const all = tabWidths.map((_, index) => index);
	const total =
		tabWidths.reduce((sum, width) => sum + width, 0) +
		gap * Math.max(tabWidths.length - 1, 0);

	if (total <= available) return all;

	const selected =
		selectedIndex >= 0 && selectedIndex < tabWidths.length ? selectedIndex : 0;
	const budget = available - moreWidth - gap;
	const visible = new Set([selected]);
	let used = tabWidths[selected] ?? 0;

	for (const index of all) {
		if (index === selected) continue;

		const next = used + gap + tabWidths[index];
		if (next > budget) break;

		visible.add(index);
		used = next;
	}

	return all.filter((index) => visible.has(index));
}

export { fitRunTabs };
export type { FitRunTabsOptions };
