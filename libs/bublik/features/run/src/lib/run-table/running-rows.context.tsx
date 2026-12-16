/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: 2026 OKTET LTD */
import { createContext, PropsWithChildren, useContext, useMemo } from 'react';

import { useRunningResults } from '@/services/bublik-api';
import { MergedRun, NodeEntity, RunData } from '@/shared/types';
import { cn, RunningIndicator } from '@/shared/tailwind-ui';
import { getTotalRunStats } from '@/bublik/run-utils';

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

/**
 * How far a running test is through its iterations in a run table row: those
 * that have ended, the one running, and those yet to run. The row's stats
 * count only the ended ones; the running one has no result yet.
 */
function getRunningTestProgress(row: RunData | MergedRun | undefined) {
	const done = getTotalRunStats(row) ?? 0;
	const left = row?.planned_tests ?? 0;

	return { done, total: done + 1 + left };
}

const BADGE_LAYER =
	'inline-flex items-center gap-1.5 rounded px-2 py-0.5 border whitespace-nowrap text-[0.6875rem] font-semibold uppercase tracking-wide leading-none';

/**
 * The running test's badge, filled in the running colour as far as the test
 * has got through its iterations. The text under the fill turns white, so it
 * reads on both sides: the filled copy of the badge is laid over the outlined
 * one and clipped to the share done.
 */
function RunningTestBadge({ done, total }: { done: number; total: number }) {
	const share = total > 0 ? Math.min(done / total, 1) : 0;
	const content = (dot: string) => (
		<>
			<span className="relative inline-flex size-1.5" aria-hidden>
				<span
					className={cn(
						'absolute inline-flex h-full w-full rounded-full opacity-60 animate-ping motion-reduce:animate-none',
						dot
					)}
				/>
				<span
					className={cn('relative inline-flex size-1.5 rounded-full', dot)}
				/>
			</span>
			Running
			<span className="font-medium tabular-nums tracking-normal">
				{done}/{total}
			</span>
		</>
	);

	return (
		<span
			className="relative ml-1 inline-flex flex-shrink-0"
			title={`${done} of ${total} iterations done`}
			data-testid="run-row-running"
		>
			<span
				className={cn(
					BADGE_LAYER,
					'text-bg-running bg-bg-running/10 border-bg-running/45'
				)}
			>
				{content('bg-bg-running')}
			</span>
			<span
				className={cn(
					BADGE_LAYER,
					'absolute inset-0 text-white bg-bg-running border-bg-running transition-[clip-path] duration-500 ease-out motion-reduce:transition-none'
				)}
				style={{ clipPath: `inset(0 ${(1 - share) * 100}% 0 0)` }}
				aria-hidden
				data-testid="run-row-running-fill"
			>
				{content('bg-white')}
			</span>
		</span>
	);
}

/**
 * The running marker beside a run table row's name, when it is running: a
 * dot on a package, and on the test a badge filling with its iterations done.
 */
function RunningRowMarker({ row }: { row: RunData | MergedRun | undefined }) {
	const isRunning = useIsRunningRow(row);

	if (!isRunning) return null;

	if (row?.type === NodeEntity.Test) {
		return <RunningTestBadge {...getRunningTestProgress(row)} />;
	}

	return <RunningIndicator className="ml-1" data-testid="run-row-running" />;
}

export {
	getRunningTestProgress,
	RunningRowMarker,
	RunningRowsProvider,
	useIsRunningRow
};
