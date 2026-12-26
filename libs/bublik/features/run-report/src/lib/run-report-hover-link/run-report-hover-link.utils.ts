/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: 2026 OKTET LTD */

/**
 * A point of a record the pointer is over. Without `series` it is the x value
 * alone: every series of the record at that value.
 */
interface ReportHoverPoint {
	x: string;
	series?: string;
}

/** Where the pointer is: over the chart of a record or over its table. */
type ReportHoverSource = 'chart' | 'table';

type ReportHoverListener = (point: ReportHoverPoint | null) => void;

/** Tells the chart of a record what its table points at, and the reverse. */
interface ReportHoverLink {
	emit: (source: ReportHoverSource, point: ReportHoverPoint | null) => void;
	subscribe: (
		source: ReportHoverSource,
		listener: ReportHoverListener
	) => () => void;
}

/**
 * An x value as a key. A chart has it as a number and a table as it came from
 * the server, so `60`, `'60'` and `'60.0'` have to be one key.
 */
function getHoverX(value: unknown): string {
	const text = String(value ?? '').trim();
	const numeric = Number(text);

	return text !== '' && Number.isFinite(numeric) ? String(numeric) : text;
}

function isSameHoverPoint(
	a: ReportHoverPoint | null,
	b: ReportHoverPoint | null
): boolean {
	if (!a || !b) return a === b;

	return a.x === b.x && a.series === b.series;
}

function createReportHoverLink(): ReportHoverLink {
	const listeners: Record<ReportHoverSource, Set<ReportHoverListener>> = {
		chart: new Set(),
		table: new Set()
	};
	const current: Record<ReportHoverSource, ReportHoverPoint | null> = {
		chart: null,
		table: null
	};

	return {
		emit(source, point) {
			// A pointer moves a lot within one point
			if (isSameHoverPoint(current[source], point)) return;

			current[source] = point;
			listeners[source].forEach((listener) => listener(point));
		},
		subscribe(source, listener) {
			listeners[source].add(listener);

			return () => {
				listeners[source].delete(listener);
			};
		}
	};
}

/** How a table cell relates to the point the chart points at. */
type ReportHoverMatch = 'point' | 'row' | undefined;

function getHoverMatch(
	hovered: ReportHoverPoint | null,
	x: string,
	series?: string
): ReportHoverMatch {
	if (!hovered || hovered.x !== x) return undefined;
	if (hovered.series !== undefined && hovered.series === series) return 'point';

	return 'row';
}

/**
 * Styles of a table cell that takes part in the link: under the pointer, in
 * the row of the x value the chart points at, or the very point it points at.
 * The cell says which with `data-hover`, see `getHoverMatch`.
 */
const REPORT_HOVER_CELL_STYLES =
	'hover:bg-primary-wash data-[hover=row]:bg-primary-wash data-[hover=point]:bg-primary-wash data-[hover=point]:outline data-[hover=point]:outline-1 data-[hover=point]:-outline-offset-1 data-[hover=point]:outline-primary';

const TABLE_SCROLL_SELECTOR = '[data-run-report-table-scroll="true"]';

/**
 * Scroll the table of a record, and nothing else, until the cell is in sight.
 * `scrollIntoView` would move the page too, under a pointer that is on a chart.
 */
function scrollTableCellIntoView(cell: HTMLElement): void {
	const container = cell.closest<HTMLElement>(TABLE_SCROLL_SELECTOR);
	if (!container) return;

	const header = container.querySelector('thead');
	const headerHeight = header ? header.getBoundingClientRect().height : 0;
	const containerRect = container.getBoundingClientRect();
	const cellRect = cell.getBoundingClientRect();
	const top = containerRect.top + headerHeight;

	if (cellRect.top < top) {
		container.scrollTop -= top - cellRect.top;
	} else if (cellRect.bottom > containerRect.bottom) {
		container.scrollTop += cellRect.bottom - containerRect.bottom;
	}

	if (cellRect.left < containerRect.left) {
		container.scrollLeft -= containerRect.left - cellRect.left;
	} else if (cellRect.right > containerRect.right) {
		container.scrollLeft += cellRect.right - containerRect.right;
	}
}

export {
	REPORT_HOVER_CELL_STYLES,
	createReportHoverLink,
	getHoverMatch,
	getHoverX,
	isSameHoverPoint,
	scrollTableCellIntoView
};
export type {
	ReportHoverLink,
	ReportHoverListener,
	ReportHoverMatch,
	ReportHoverPoint,
	ReportHoverSource
};
