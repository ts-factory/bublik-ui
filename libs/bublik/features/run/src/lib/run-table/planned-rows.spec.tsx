/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: 2026 OKTET LTD */
import { describe, expect, it, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import {
	flexRender,
	getCoreRowModel,
	getExpandedRowModel,
	useReactTable
} from '@tanstack/react-table';

import { MergedRun, NodeEntity, RunData } from '@/shared/types';

import { RunRowStateContextProvider } from '../hooks';
import { getColumns } from './columns';
import { getRowCanExpand } from './utils';
import { getRowId } from './run-table.hooks';
import { getPlannedTestsLabel } from './planned-rows';

// Comments are read from the server: a stub tells where they would be.
vi.mock('./components/test-comments', () => ({
	TestComments: () => <span data-testid="test-comments" />
}));

const NO_STATS = {
	passed: 0,
	failed: 0,
	passed_unexpected: 0,
	failed_unexpected: 0,
	skipped: 0,
	skipped_unexpected: 0,
	abnormal: 0
};

function node(extra: Partial<RunData>): RunData {
	return {
		result_id: 1,
		test_id: 1,
		exec_seqno: 1,
		parent_id: null,
		type: NodeEntity.Package,
		test_name: 'root',
		period: '',
		path: [],
		stats: NO_STATS,
		children: [],
		objective: '',
		comments: [],
		planned: false,
		planned_tests: 0,
		...extra
	};
}

/** What the backend sends of a run still going: what ran, and its plan. */
function liveRun(): RunData {
	const planned = (extra: Partial<RunData>) =>
		node({
			test_id: null as unknown as number,
			exec_seqno: null as unknown as number,
			planned: true,
			...extra
		});

	return node({
		planned_tests: 6,
		children: [
			node({
				result_id: 10,
				test_id: 2,
				exec_seqno: 2,
				parent_id: 1,
				type: NodeEntity.Test,
				test_name: 'first',
				stats: { ...NO_STATS, passed: 2 },
				// The test running now, with two of its iterations yet to run.
				planned_tests: 2
			}),
			planned({
				result_id: -5,
				parent_id: 1,
				type: NodeEntity.Test,
				test_name: 'second',
				planned_tests: 3
			}),
			planned({
				result_id: -8,
				parent_id: 1,
				type: NodeEntity.Package,
				test_name: 'later',
				planned_tests: 1,
				children: [
					planned({
						result_id: -9,
						parent_id: -8,
						type: NodeEntity.Test,
						test_name: 'third',
						planned_tests: 1
					})
				]
			})
		]
	});
}

function Table({ data }: { data: RunData[] }) {
	const table = useReactTable<RunData | MergedRun>({
		data,
		columns: getColumns({ projectId: 1 }),
		state: { expanded: true, globalFilter: [] },
		getCoreRowModel: getCoreRowModel(),
		getExpandedRowModel: getExpandedRowModel(),
		getSubRows: (row) => row.children,
		getRowCanExpand,
		getRowId
	});

	return (
		<RunRowStateContextProvider value={[{}, () => undefined]}>
			<table>
				<tbody>
					{table.getRowModel().rows.map((row) => (
						<tr key={row.id} data-testid={row.original.test_name}>
							{row.getVisibleCells().map((cell) => (
								<td key={cell.id}>
									{flexRender(cell.column.columnDef.cell, cell.getContext())}
								</td>
							))}
						</tr>
					))}
				</tbody>
			</table>
		</RunRowStateContextProvider>
	);
}

describe('the run table of a run still going', () => {
	it('lists what is yet to run after what has run, nested', () => {
		render(<Table data={[liveRun()]} />);

		const names = screen
			.getAllByRole('row')
			.map((row) => row.getAttribute('data-testid'));

		expect(names).toEqual(['root', 'first', 'second', 'later', 'third']);
	});

	it('gives a planned row no counts, links or results to open', () => {
		render(<Table data={[liveRun()]} />);

		for (const name of ['second', 'third']) {
			const row = within(screen.getByTestId(name));
			const button = row.getByRole('button', { name: new RegExp(name) });

			// Only the name: no badges, zeros or comments.
			expect(row.getAllByRole('button')).toHaveLength(1);
			expect(row.queryByText('0')).toBeNull();
			expect(row.queryByTestId('test-comments')).toBeNull();
			expect(row.queryByRole('link')).toBeNull();
			expect(button.hasAttribute('disabled')).toBe(true);
			expect(button.getAttribute('data-planned')).toBe('true');
		}
	});

	it('opens a planned package to show what is in it', () => {
		render(<Table data={[liveRun()]} />);

		const button = within(screen.getByTestId('later')).getByRole('button', {
			name: /later/
		});

		expect(button.hasAttribute('disabled')).toBe(false);
		expect(button.getAttribute('data-planned')).toBe('true');
	});

	it('shows how much is yet to run beside the names', () => {
		render(<Table data={[liveRun()]} />);

		const plannedOf = (name: string) =>
			within(screen.getByTestId(name)).queryByTestId('run-row-planned-tests')
				?.textContent ?? null;

		expect(plannedOf('root')).toBe('6 to run');
		// The running test, with iterations of its own yet to run.
		expect(plannedOf('first')).toBe('2 to run');
		expect(plannedOf('second')).toBe('× 3');
		expect(plannedOf('later')).toBe('1 to run');
		// A planned test of one iteration: the row says it all.
		expect(plannedOf('third')).toBeNull();
	});

	it('keeps the counts of what has run', () => {
		render(<Table data={[liveRun()]} />);

		const row = within(screen.getByTestId('first'));

		expect(row.getAllByText('2').length).toBeGreaterThan(0);
		expect(row.getByTestId('test-comments')).toBeTruthy();
		expect(
			row.getByRole('button', { name: /first/ }).hasAttribute('disabled')
		).toBe(false);
	});
});

describe('the count of what is yet to run', () => {
	it('is not shown without planned tests, as from an older backend', () => {
		expect(getPlannedTestsLabel(undefined)).toBeNull();
		expect(getPlannedTestsLabel(node({ planned_tests: undefined }))).toBeNull();
		expect(getPlannedTestsLabel(node({ planned_tests: 0 }))).toBeNull();
	});
});
