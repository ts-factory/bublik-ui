/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: 2026 OKTET LTD */

/**
 * Where the reader was in the log of a test, so that the page of the test
 * opens there when it replaces the live view: the live view scrolls in a
 * panel of its own, the page in the log body, which starts at the top.
 */
interface LogPlace {
	/** At the latest row: with no row to keep, the page opens at its end. */
	isAtEnd: boolean;
	/** The line number of the first row in view, if any is. */
	line: number | null;
	/** Where on the screen that row starts, in px from the top of the window. */
	top: number;
}

const ROW_SELECTOR = '[data-log-row-id]';

/** The line number of a log table row: its id ends with it ("0_42"). */
function lineOf(row: Element): number | null {
	const id = row.getAttribute('data-log-row-id') ?? '';
	const line = Number(id.slice(id.lastIndexOf('_') + 1));

	return Number.isInteger(line) && line > 0 ? line : null;
}

/** Where the reader is in a scrolled view of log rows. */
function readLogPlace(view: Element, isAtEnd: boolean): LogPlace {
	const top = view.getBoundingClientRect().top;

	for (const row of Array.from(view.querySelectorAll(ROW_SELECTOR))) {
		const box = row.getBoundingClientRect();

		if (box.bottom <= top) continue;

		return { isAtEnd, line: lineOf(row), top: box.top };
	}

	return { isAtEnd, line: null, top: 0 };
}

/** The element that scrolls `element`: the nearest ancestor that scrolls. */
function scrollParentOf(element: Element): HTMLElement | null {
	for (let el = element.parentElement; el; el = el.parentElement) {
		const { overflowY } = getComputedStyle(el);

		if (overflowY === 'auto' || overflowY === 'scroll') return el;
	}

	return null;
}

/**
 * Scrolls the view of `content` to the reader's place: the row that was at
 * the top of the live view, where it was on the screen, so the log reads on
 * with nothing moving under the reader's eyes, even one who was at the latest
 * row. With no such row drawn (not yet, on another page, or in a step shut),
 * a reader at the latest row is taken to the end, and nothing moves for
 * another. Says whether the row was there to be kept.
 */
function restoreLogPlace(content: Element, place: LogPlace): boolean {
	const view = scrollParentOf(content);

	if (!view) return false;

	const row =
		place.line === null
			? undefined
			: Array.from(content.querySelectorAll(ROW_SELECTOR)).find(
					(row) => lineOf(row) === place.line
			  );

	if (!row) {
		if (place.isAtEnd) view.scrollTop = view.scrollHeight;

		return place.line === null;
	}

	// Not above the view, where it would be hidden.
	const target = Math.max(place.top, view.getBoundingClientRect().top);

	view.scrollTop += row.getBoundingClientRect().top - target;

	return true;
}

export { readLogPlace, restoreLogPlace, scrollParentOf };
export type { LogPlace };
