/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: 2026 OKTET LTD */
import { act, renderHook } from '@testing-library/react';
import { describe, expect, test } from 'vitest';

import { LogTableData } from '@/shared/types';

import { useLogTableGlobalFilter } from './log-table.hooks';

function row(
	lineNumber: number,
	level: string,
	entityName: string,
	userName: string
): LogTableData {
	return {
		line_number: lineNumber,
		level,
		entity_name: entityName,
		user_name: userName,
		timestamp: { timestamp: lineNumber, formatted: '00:00:00.000' },
		log_content: [{ type: 'te-log-table-content-text', content: 'text' }]
	} as LogTableData;
}

const FIRST = [row(1, 'INFO', 'prologue', 'TAPI Jumps')];
const MORE = [...FIRST, row(2, 'RING', 'prologue', 'Step')];

describe('useLogTableGlobalFilter', () => {
	test('shows the levels and entities of rows added later', () => {
		const { result, rerender } = renderHook(
			({ data }) => useLogTableGlobalFilter({ data }),
			{ initialProps: { data: FIRST } }
		);
		expect(result.current.globalFilter.levels).toEqual(['INFO']);

		rerender({ data: MORE });

		expect(result.current.globalFilter.levels).toContain('RING');
		expect(result.current.globalFilter.filters).toEqual(
			result.current.filters.filters
		);
	});

	test('keeps the filter the reader picked as rows are added', () => {
		const { result, rerender } = renderHook(
			({ data }) => useLogTableGlobalFilter({ data }),
			{ initialProps: { data: FIRST } }
		);

		act(() =>
			result.current.setGlobalFilter((old) => ({ ...old, levels: ['INFO'] }))
		);
		rerender({ data: MORE });

		expect(result.current.globalFilter.levels).toEqual(['INFO']);
	});
});
