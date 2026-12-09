/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: 2026 OKTET LTD */
import { createContext, PropsWithChildren, useContext, useMemo } from 'react';

import { useRunningResults } from '@/services/bublik-api';
import { MergedRun, NodeEntity, RunData } from '@/shared/types';
import { RunningIndicator } from '@/shared/tailwind-ui';

type IsRunningRow = (row: RunData | MergedRun | undefined) => boolean;

const RunningRowsContext = createContext<IsRunningRow>(() => false);

interface RunningRowsProviderProps {
	/** One run; a comparison of several shows no running marker. */
	runId?: string;
}

/**
 * Tells the run table which of its rows are running now: the row of the test
 * a running run executes, and the rows of the packages it runs in. The table
 * aggregates a test's iterations into one row, so the test row is found by
 * its package and name.
 */
function RunningRowsProvider(
	props: PropsWithChildren<RunningRowsProviderProps>
) {
	const { runId, children } = props;
	const { ids, tests } = useRunningResults(runId);

	const isRunningRow = useMemo<IsRunningRow>(() => {
		if (!ids.size) return () => false;

		return (row) => {
			if (!row || !('result_id' in row)) return false;
			// A test yet to run may have the name of the one running.
			if (row.planned) return false;

			if (row.type !== NodeEntity.Test) return ids.has(String(row.result_id));

			return tests.some(
				(test) =>
					test.name === row.test_name &&
					test.packageId === String(row.parent_id)
			);
		};
	}, [ids, tests]);

	return (
		<RunningRowsContext.Provider value={isRunningRow}>
			{children}
		</RunningRowsContext.Provider>
	);
}

function useIsRunningRow(row: RunData | MergedRun | undefined): boolean {
	return useContext(RunningRowsContext)(row);
}

/** The running marker beside a run table row's name, when it is running. */
function RunningRowMarker({ row }: { row: RunData | MergedRun | undefined }) {
	const isRunning = useIsRunningRow(row);

	if (!isRunning) return null;

	return (
		<RunningIndicator
			className="ml-1"
			label={row?.type === NodeEntity.Test ? 'Running' : undefined}
			data-testid="run-row-running"
		/>
	);
}

export { RunningRowMarker, RunningRowsProvider, useIsRunningRow };
