/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: 2026 OKTET LTD */
import { afterEach, describe, expect, it } from 'vitest';

import { readLogPlace, restoreLogPlace } from './log-place';

const ROW_HEIGHT = 20;

/** Boxes as a browser lays them out: rows one under another, moved by scrolling. */
function layOut(view: HTMLElement, rows: HTMLElement[], viewTop = 100) {
	view.style.overflowY = 'auto';
	view.getBoundingClientRect = () => ({ top: viewTop } as DOMRect);
	Object.defineProperty(view, 'scrollHeight', {
		configurable: true,
		get: () => rows.length * ROW_HEIGHT
	});
	rows.forEach((row, index) => {
		row.getBoundingClientRect = () => {
			const top = viewTop + index * ROW_HEIGHT - view.scrollTop;

			return { top, bottom: top + ROW_HEIGHT } as DOMRect;
		};
	});
}

/** A scrolled view with a log table of rows of these lines. */
function logView(tableId: string, lines: number[]) {
	const view = document.createElement('div');
	const content = document.createElement('div');
	const rows = lines.map((line) => {
		const row = document.createElement('tr');

		row.setAttribute('data-log-row-id', `${tableId}_${line}`);
		content.append(row);

		return row;
	});

	view.append(content);
	document.body.append(view);
	layOut(view, rows);

	return { view, content };
}

afterEach(() => {
	document.body.innerHTML = '';
});

describe('the place of the reader in the live view', () => {
	it('is the first row in view and how far down it starts', () => {
		const { view } = logView('live', [10, 11, 12, 13]);

		view.scrollTop = 25;

		expect(readLogPlace(view, false)).toEqual({
			isAtEnd: false,
			line: 11,
			top: 95
		});
	});

	it('says whether the reader was at the latest row', () => {
		const { view } = logView('live', [10, 11]);

		expect(readLogPlace(view, true)).toMatchObject({ isAtEnd: true, line: 10 });
	});

	it('has no row when none is drawn', () => {
		const { view } = logView('live', []);

		expect(readLogPlace(view, false)).toEqual({
			isAtEnd: false,
			line: null,
			top: 0
		});
	});
});

describe('the page opened at the place of the reader', () => {
	it('has the row read where it was on the screen', () => {
		const { view, content } = logView('0', [1, 2, 3, 4, 5]);

		expect(
			restoreLogPlace(content, { isAtEnd: false, line: 4, top: 110 })
		).toBe(true);

		// Row 4 starts 60px down the page: it is 10px below the top of the view.
		expect(view.scrollTop).toBe(50);
	});

	it('keeps the row read for a reader at the latest row too', () => {
		const { view, content } = logView('0', [1, 2, 3, 4, 5]);

		restoreLogPlace(content, { isAtEnd: true, line: 2, top: 100 });

		expect(view.scrollTop).toBe(ROW_HEIGHT);
	});

	it('does not hide the row read above the view', () => {
		const { view, content } = logView('0', [1, 2, 3, 4, 5]);

		restoreLogPlace(content, { isAtEnd: false, line: 3, top: 40 });

		expect(view.scrollTop).toBe(2 * ROW_HEIGHT);
	});

	it('opens at its end for a reader at the latest row with no row kept', () => {
		const { view, content } = logView('0', [1, 2, 3, 4, 5]);

		expect(
			restoreLogPlace(content, { isAtEnd: true, line: 42, top: 100 })
		).toBe(false);

		expect(view.scrollTop).toBe(5 * ROW_HEIGHT);
	});

	it('stays at the top when the row read is not drawn', () => {
		const { view, content } = logView('0', [1, 2, 3]);

		expect(
			restoreLogPlace(content, { isAtEnd: false, line: 42, top: 100 })
		).toBe(false);

		expect(view.scrollTop).toBe(0);
	});
});
