/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: 2026 OKTET LTD */
import { MergedRun, NodeEntity, RunData } from '@/shared/types';

import { useIsRunningRow } from './running-rows.context';

type RunTableRow = RunData | MergedRun | undefined;

/**
 * A row of what a run still going has yet to run, from its execution plan:
 * there is no result, test or log behind it, so it has nothing to open.
 */
function isPlannedRow(row: RunTableRow): boolean {
	return row?.planned === true;
}

/** The test iterations yet to run in a row, as a few words; none if none. */
function getPlannedTestsLabel(row: RunTableRow): string | null {
	const count = row?.planned_tests ?? 0;

	if (count <= 0) return null;
	// A planned test is all yet to run: its count is that of its iterations,
	// which says nothing more than the row itself when there is one.
	if (isPlannedRow(row) && row?.type === NodeEntity.Test) {
		return count > 1 ? `× ${count}` : null;
	}

	return `${count} to run`;
}

/**
 * Beside a run table row's name: how many test iterations are yet to run in
 * it, while the run is going. Muted, as the counts of what has run are what
 * the row is about. Not on the running test, whose badge has the count.
 */
function PlannedTestsMarker({ row }: { row: RunTableRow }) {
	const label = getPlannedTestsLabel(row);
	// The running test's badge counts its iterations yet to run.
	const isRunningTest = useIsRunningRow(row) && row?.type === NodeEntity.Test;

	if (!label || isRunningTest) return null;

	const count = row?.planned_tests ?? 0;

	return (
		<span
			className="ml-1 flex-shrink-0 whitespace-nowrap text-xs tabular-nums text-text-menu"
			title={`${count} test ${
				count === 1 ? 'iteration' : 'iterations'
			} not started yet`}
			data-testid="run-row-planned-tests"
		>
			{label}
		</span>
	);
}

export { getPlannedTestsLabel, isPlannedRow, PlannedTestsMarker };
