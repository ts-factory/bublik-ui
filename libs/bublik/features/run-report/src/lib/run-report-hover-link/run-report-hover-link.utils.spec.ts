/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: 2026 OKTET LTD */
import {
	createReportHoverLink,
	getHoverMatch,
	getHoverX,
	ReportHoverPoint
} from './run-report-hover-link.utils';

describe('getHoverX', () => {
	it('gives a number and its spellings one key', () => {
		expect(getHoverX(60)).toBe('60');
		expect(getHoverX('60')).toBe('60');
		expect(getHoverX('60.0')).toBe('60');
		expect(getHoverX(' 1514 ')).toBe('1514');
	});

	it('keeps a value that is not a number as it is', () => {
		expect(getHoverX('1700,1700,500')).toBe('1700,1700,500');
		expect(getHoverX('')).toBe('');
		expect(getHoverX(undefined)).toBe('');
	});
});

describe('getHoverMatch', () => {
	it('tells the point from the rest of its row', () => {
		const hovered = { x: '60', series: '4, 4' };

		expect(getHoverMatch(hovered, '60', '4, 4')).toBe('point');
		expect(getHoverMatch(hovered, '60', '8, 8')).toBe('row');
		expect(getHoverMatch(hovered, '1514', '4, 4')).toBeUndefined();
	});

	it('marks the whole row for an x value alone', () => {
		expect(getHoverMatch({ x: '60' }, '60', '4, 4')).toBe('row');
		expect(getHoverMatch({ x: '60' }, '60')).toBe('row');
		expect(getHoverMatch(null, '60', '4, 4')).toBeUndefined();
	});

	it('takes an empty series name for a name', () => {
		expect(getHoverMatch({ x: '60', series: '' }, '60', '')).toBe('point');
	});
});

describe('createReportHoverLink', () => {
	it('tells the listeners of a source what it points at', () => {
		const link = createReportHoverLink();
		const fromChart: Array<ReportHoverPoint | null> = [];
		const fromTable: Array<ReportHoverPoint | null> = [];
		link.subscribe('chart', (point) => fromChart.push(point));
		link.subscribe('table', (point) => fromTable.push(point));

		link.emit('chart', { x: '60' });
		link.emit('table', { x: '1514', series: '4, 4' });
		link.emit('chart', null);

		expect(fromChart).toEqual([{ x: '60' }, null]);
		expect(fromTable).toEqual([{ x: '1514', series: '4, 4' }]);
	});

	it('does not repeat the point it has just told', () => {
		const link = createReportHoverLink();
		const points: Array<ReportHoverPoint | null> = [];
		link.subscribe('chart', (point) => points.push(point));

		link.emit('chart', null);
		link.emit('chart', { x: '60' });
		link.emit('chart', { x: '60' });
		link.emit('chart', { x: '60', series: '4, 4' });

		expect(points).toEqual([{ x: '60' }, { x: '60', series: '4, 4' }]);
	});

	it('stops telling a listener that has unsubscribed', () => {
		const link = createReportHoverLink();
		const points: Array<ReportHoverPoint | null> = [];
		const unsubscribe = link.subscribe('table', (point) => points.push(point));

		unsubscribe();
		link.emit('table', { x: '60' });

		expect(points).toEqual([]);
	});
});
