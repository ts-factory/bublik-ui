/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: 2026 OKTET LTD */

/**
 * The most runs the selection holds after Select All. It is kept in the
 * URL's compressed sidebar state, whose length budget holds about 350 run
 * IDs before the whole selection is dropped; this leaves room for the rest.
 */
export const SELECT_ALL_RUNS_LIMIT = 200;

/** Whether the page lists runs and every one of them is selected. */
export function arePageRunsSelected(
	pageIds: readonly string[],
	selectedIds: readonly string[]
): boolean {
	const selected = new Set(selectedIds);

	return pageIds.length > 0 && pageIds.every((id) => selected.has(id));
}

/**
 * The selection with the page's runs added after the runs already
 * picked, in the order they are listed, so the earlier picks keep their
 * place as Compare's left and right.
 */
export function withRunsSelected(
	selectedIds: readonly string[],
	ids: readonly string[]
): string[] {
	const selected = new Set(selectedIds);

	return [...selectedIds, ...ids.filter((id) => !selected.has(id))];
}

export function withRunsDeselected(
	selectedIds: readonly string[],
	ids: readonly string[]
): string[] {
	const dropped = new Set(ids);

	return selectedIds.filter((id) => !dropped.has(id));
}
