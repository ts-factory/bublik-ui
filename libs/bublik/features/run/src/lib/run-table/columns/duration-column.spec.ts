/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: 2024-2026 OKTET LTD */
import {
	createTable,
	getCoreRowModel,
	getSortedRowModel
} from '@tanstack/react-table';
import { describe, expect, it } from 'vitest';

import { MergedRun, RunData } from '@/shared/types';

import { ColumnId } from '../types';
import {
	formatRunDuration,
	getDurationColumn,
	getDurationSeconds
} from './duration-column';

function node(duration: RunData['duration']): RunData {
	return { duration } as RunData;
}

describe('getDurationSeconds', () => {
	it('reads the seconds the API sends as a string', () => {
		expect(getDurationSeconds(node('3003.437'))).toBe(3003.437);
	});

	it('reads the seconds sent as a number', () => {
		expect(getDurationSeconds(node(12))).toBe(12);
	});

	it('has no value for an unfinished node or an older server', () => {
		expect(getDurationSeconds(node(null))).toBeUndefined();
		expect(getDurationSeconds(node(undefined))).toBeUndefined();
	});

	it('has no value for a malformed duration', () => {
		expect(getDurationSeconds(node('soon'))).toBeUndefined();
		expect(getDurationSeconds(node(''))).toBeUndefined();
	});
});

describe('formatRunDuration', () => {
	it('shows hours, minutes and seconds by default', () => {
		expect(formatRunDuration(3003.437, false)).toBe('00:50:03');
	});

	it('shows the session log format when the preference asks for it', () => {
		expect(formatRunDuration(3003.437, true)).toBe('50m 3.437s');
		expect(formatRunDuration(0.012, true)).toBe('0.012s');
	});
});

describe('sorting by duration', () => {
	function sortedDurations(desc: boolean) {
		const data = ['5', null, '300', undefined, '42'].map(node);
		const table = createTable<RunData | MergedRun>({
			data,
			columns: [getDurationColumn()],
			getCoreRowModel: getCoreRowModel(),
			getSortedRowModel: getSortedRowModel(),
			state: { sorting: [{ id: ColumnId.Duration, desc }] },
			onStateChange: () => undefined,
			renderFallbackValue: null
		});

		return table
			.getSortedRowModel()
			.rows.map((row) => row.getValue(ColumnId.Duration));
	}

	it('keeps unfinished nodes last when the longest come first', () => {
		expect(sortedDurations(true)).toEqual([300, 42, 5, undefined, undefined]);
	});

	it('keeps unfinished nodes last when the shortest come first', () => {
		expect(sortedDurations(false)).toEqual([5, 42, 300, undefined, undefined]);
	});
});
