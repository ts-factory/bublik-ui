/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: 2026 OKTET LTD */
import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';

import { NodeEntity, RunData } from '@/shared/types';

import {
	getRunningTestProgress,
	RunningRowMarker,
	RunningRowsProvider
} from './running-rows.context';
import { PlannedTestsMarker } from './planned-rows';

// The running test of the run, as its tree tells: "stress" in package 7.
vi.mock('@/services/bublik-api', () => ({
	useRunningResults: () => ({
		ids: new Set(['7', '30']),
		tests: [{ id: '30', name: 'stress', packageId: '7' }]
	})
}));

function row(extra: Partial<RunData>): RunData {
	return {
		result_id: 30,
		test_id: 3,
		exec_seqno: 30,
		parent_id: 7,
		type: NodeEntity.Test,
		test_name: 'stress',
		period: '',
		path: [],
		stats: {
			passed: 9,
			failed: 0,
			passed_unexpected: 1,
			failed_unexpected: 1,
			skipped: 1,
			skipped_unexpected: 0,
			abnormal: 0
		},
		children: [],
		planned_tests: 11,
		...extra
	};
}

function Markers({ data }: { data: RunData }) {
	return (
		<RunningRowsProvider runId="1">
			<RunningRowMarker row={data} />
			<PlannedTestsMarker row={data} />
		</RunningRowsProvider>
	);
}

describe('getRunningTestProgress', () => {
	it('counts the iterations ended, the running one and those to run', () => {
		expect(getRunningTestProgress(row({}))).toEqual({ done: 12, total: 24 });
	});

	it('counts the running iteration when it is the first and last', () => {
		expect(
			getRunningTestProgress(
				row({
					stats: { ...row({}).stats, passed: 0, passed_unexpected: 0 },
					planned_tests: 0
				})
			)
		).toEqual({ done: 2, total: 3 });
	});
});

describe('RunningRowMarker', () => {
	it('fills the running test badge as far as the test has got', () => {
		render(<Markers data={row({})} />);

		const badge = screen.getByTestId('run-row-running');

		expect(badge.textContent).toContain('12/24');
		expect(badge.getAttribute('title')).toBe('12 of 24 iterations done');
		expect(screen.getByTestId('run-row-running-fill').style.clipPath).toBe(
			'inset(0 50% 0 0)'
		);
		// The badge has the count of what is yet to run.
		expect(screen.queryByTestId('run-row-planned-tests')).toBeNull();
	});

	it('marks a running package with a dot and what it has yet to run', () => {
		render(
			<Markers
				data={row({
					result_id: 7,
					parent_id: 1,
					type: NodeEntity.Package,
					test_name: 'filters'
				})}
			/>
		);

		expect(screen.getByTestId('run-row-running').textContent).toBe('Running');
		expect(screen.queryByTestId('run-row-running-fill')).toBeNull();
		expect(screen.getByTestId('run-row-planned-tests').textContent).toBe(
			'11 to run'
		);
	});

	it('leaves a test of the same name in another package alone', () => {
		render(<Markers data={row({ result_id: 40, parent_id: 8 })} />);

		expect(screen.queryByTestId('run-row-running')).toBeNull();
		expect(screen.getByTestId('run-row-planned-tests').textContent).toBe(
			'11 to run'
		);
	});
});
