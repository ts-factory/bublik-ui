/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: 2021-2023 OKTET Labs Ltd. */
import {
	bublikAPI,
	useGetRunDetailsQuery,
	useLiveRunPolling
} from '@/services/bublik-api';
import { skipToken } from '@reduxjs/toolkit/query';
import { analyticsEventNames, trackEvent } from '@/bublik/features/analytics';
import { useUserPreferences } from '@/bublik/features/user-preferences';

import { RunRowStateContextProvider, useGlobalRequirements } from '../hooks';
import { RunningRowsProvider } from './running-rows.context';
import {
	RunTable,
	RunTableError,
	RunTableLoading
} from './run-table.component';
import { useRunPageName, useRunTableQueryState } from './run-table.hooks';

function getSingleRunId(runId: string | string[]) {
	if (typeof runId === 'string') return runId;
	if (new Set(runId).size === 1) return runId[0];

	return skipToken;
}

export interface RunTableContainerProps {
	runId: string | string[];
}

export const RunTableContainer = ({ runId }: RunTableContainerProps) => {
	useRunPageName({ runId });

	const { globalRequirements } = useGlobalRequirements();
	const { userPreferences } = useUserPreferences();
	// While the run is going, its counts are refetched as tests end.
	const polling = useLiveRunPolling(
		typeof runId === 'string' ? runId : undefined
	);

	const {
		data: runTableResponse,
		currentData,
		isLoading,
		error,
		isFetching
	} = Array.isArray(runId)
		? bublikAPI.useGetMultipleRunsByRunIdsQuery(
				runId.map((id) => ({ runId: id, requirements: globalRequirements }))
		  )
		: bublikAPI.useGetRunTableByRunIdQuery(
				{ runId, requirements: globalRequirements },
				polling
		  );
	const data = runTableResponse?.results ?? [];
	const defaultColumns = runTableResponse?.defaultColumns;

	const detailsQuery = useGetRunDetailsQuery(getSingleRunId(runId));
	const projectId = detailsQuery.data?.project_id;

	const {
		columnVisibility,
		expanded,
		globalFilter,
		locationState,
		rowStateContext,
		setColumnVisibility,
		setExpanded,
		setGlobalFilter,
		setSorting,
		sorting,
		targetIterationId,
		resultColumnId,
		defaultColumnVisibility,
		columnOrder,
		defaultColumnOrder,
		setColumnOrder
	} = useRunTableQueryState(data, defaultColumns, projectId);

	const handleSortingChange: typeof setSorting = (state) => {
		const nextSorting =
			typeof state === 'function' ? state(sorting) : state ?? [];
		const previousSort = sorting?.[0];
		const nextSort = nextSorting?.[0];

		if (
			previousSort?.id !== nextSort?.id ||
			previousSort?.desc !== nextSort?.desc
		) {
			trackEvent(analyticsEventNames.runTableSortChange, {
				fromColumn: previousSort?.id ?? null,
				toColumn: nextSort?.id ?? null,
				fromDirection:
					previousSort?.desc === undefined
						? 'none'
						: previousSort.desc
						? 'desc'
						: 'asc',
				toDirection:
					nextSort?.desc === undefined ? 'none' : nextSort.desc ? 'desc' : 'asc'
			});
		}

		setSorting(state);
	};

	if (error || detailsQuery.error) {
		return <RunTableError error={error || detailsQuery.error} />;
	}

	if (isLoading || detailsQuery.isLoading) {
		return <RunTableLoading />;
	}

	return (
		<RunRowStateContextProvider value={rowStateContext}>
			<RunningRowsProvider
				runId={typeof runId === 'string' ? runId : undefined}
			>
				<RunTable
					runId={runId}
					projectId={projectId}
					data={data ?? []}
					openUnexpected={locationState?.openUnexpected}
					openUnexpectedResults={locationState?.openUnexpectedResults}
					openUnexpectedIntentId={locationState?.openUnexpectedIntentId}
					expanded={expanded}
					globalFilter={globalFilter}
					onExpandedChange={setExpanded}
					onGlobalFilterChange={setGlobalFilter}
					sorting={sorting}
					onSortingChange={handleSortingChange}
					columnVisibility={columnVisibility}
					defaultColumnVisibility={defaultColumnVisibility}
					defaultColumns={defaultColumns}
					columnOrder={columnOrder}
					defaultColumnOrder={defaultColumnOrder}
					onColumnOrderChange={setColumnOrder}
					onColumnVisibilityChange={setColumnVisibility}
					// Dimmed only while the requirements change. The background refetch
					// after a classify updates the counts in place; the expanded result
					// table dims on its own.
					isFetching={isFetching && !currentData}
					targetIterationId={targetIterationId}
					resultColumnId={resultColumnId}
					durationUnits={userPreferences.run.durationUnits}
				/>
			</RunningRowsProvider>
		</RunRowStateContextProvider>
	);
};
