/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: 2026 OKTET LTD */
import { ReportPoint } from '@/shared/types';

import { formatValue, getPointValue } from './run-report-table.utils';

function createPoint(
	y: ReportPoint['y_value'],
	metadata?: ReportPoint['metadata']
): ReportPoint {
	// The index signature of ReportPoint leaves out its metadata object
	return {
		series: 'Suricata Rules',
		x_value: '64',
		y_value: y,
		...(metadata ? { metadata } : {})
	} as ReportPoint;
}

describe('getPointValue', () => {
	it('has no value for a cell without a point', () => {
		expect(getPointValue(undefined)).toBeUndefined();
	});

	it('has no value for a point the backend filled in to align the series', () => {
		expect(getPointValue(createPoint(null))).toBeUndefined();
	});

	it('keeps the undefined value of a measured point as null', () => {
		expect(getPointValue(createPoint(null, { result_id: 1 }))).toBeNull();
	});

	it('returns the value of a point with or without metadata', () => {
		expect(getPointValue(createPoint(1.5, { result_id: 1 }))).toBe(1.5);
		expect(getPointValue(createPoint(0, { result_id: 1 }))).toBe(0);
		expect(getPointValue(createPoint(12.5))).toBe(12.5);
		expect(getPointValue(createPoint('N/A'))).toBe('N/A');
	});
});

describe('formatValue', () => {
	it('shows a missing point as a dash', () => {
		expect(formatValue(undefined)).toBe('–');
		expect(formatValue(getPointValue(createPoint(null)))).toBe('–');
	});

	it('shows an undefined value as N/A', () => {
		expect(formatValue(null, 'gain', { gain: '%' })).toBe('N/A');
		expect(
			formatValue(getPointValue(createPoint(null, { result_id: 1 })))
		).toBe('N/A');
	});

	it('shows an N/A gain as is', () => {
		expect(formatValue('N/A', 'gain', { gain: '%' })).toBe('N/A');
	});

	it('adds the formatter to a number', () => {
		expect(formatValue(12.5, 'gain', { gain: '%' })).toBe('12.5%');
		expect(formatValue('-3', 'gain', { gain: '%' })).toBe('-3%');
		expect(formatValue(0)).toBe('0');
	});
});
