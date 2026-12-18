/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: 2021-2023 OKTET Labs Ltd. */
import { useCallback, useMemo } from 'react';
import { sub } from 'date-fns';
import { useSearchParams } from 'react-router-dom';
import { useDispatch, useSelector } from 'react-redux';
import { OnChangeFn, PaginationState } from '@tanstack/react-table';

import { RunsAPIQuery } from '@/shared/types';
import { resetSelectionPopoverOpenState } from '@/shared/tailwind-ui';
import { formatTimeToAPI, parseISODuration } from '@/shared/utils';
import { useProjectSearch } from '@/bublik/features/projects';
import {
	RUNS_SIDEBAR_KEYS,
	getSidebarStateStringArray,
	setSidebarStateValue,
	updateSidebarStateSearchParams
} from '@/bublik/features/sidebar';

import { updateGlobalFilter } from './runs-slice';
import { selectGlobalFilter } from './runs-slice.selectors';
import { normalizeRunDataQuery } from './runs-key-value';
import { queryRunExpressions } from './runs-form/runs-expressions';
import { RUNS_SELECTION_POPOVER_STORAGE_KEY } from './selection-popover/selection-popover.constants';

export const useRunsGlobalFilter = () => {
	const dispatch = useDispatch();
	const localGlobalFilter = useSelector(selectGlobalFilter);

	const handleGlobalFilterChange: OnChangeFn<string[]> = useCallback(
		(updater) => {
			if (typeof updater === 'function') {
				dispatch(updateGlobalFilter(updater(localGlobalFilter)));
			} else {
				dispatch(updateGlobalFilter(updater));
			}
		},
		[dispatch, localGlobalFilter]
	);

	return { localGlobalFilter, handleGlobalFilterChange };
};

export const useRunsPagination = () => {
	const [searchParams, setSearchParams] = useSearchParams();

	const pagination = useMemo<PaginationState>(() => {
		return {
			pageIndex: Number(searchParams.get('page') || 1) - 1,
			pageSize: Number(searchParams.get('pageSize') || 25)
		};
	}, [searchParams]);

	const handlePaginationChange: OnChangeFn<PaginationState> = useCallback(
		(updater) => {
			const newSearchParams = new URLSearchParams(searchParams);

			if (typeof updater === 'function') {
				const newPagination = updater(pagination);

				newSearchParams.set('page', (newPagination.pageIndex + 1).toString());
				newSearchParams.set('pageSize', newPagination.pageSize.toString());

				setSearchParams(newSearchParams);
			} else {
				newSearchParams.set('page', (updater.pageIndex + 1).toString());
				newSearchParams.set('pageSize', updater.pageSize.toString());

				setSearchParams(newSearchParams);
			}

			document
				.getElementById('page-container')
				?.scrollTo({ top: 0, behavior: 'smooth' });
		},
		[pagination, searchParams, setSearchParams]
	);

	return { pagination, handlePaginationChange };
};

export const useRunsQuery = () => {
	const [searchParams] = useSearchParams();
	const { pagination } = useRunsPagination();
	const { projectIds } = useProjectSearch();

	const dates = useMemo(() => {
		const calendarMode = searchParams.get('calendarMode');
		const searchDuration = searchParams.get('duration');

		if (calendarMode === 'duration' && searchDuration) {
			try {
				const duration = parseISODuration(searchDuration);
				const endDate = new Date();
				const startDate = sub(endDate, duration);

				return {
					startDate: formatTimeToAPI(startDate),
					finishDate: formatTimeToAPI(endDate)
				};
			} catch (_: unknown) {
				return { startDate: '', finishDate: '' };
			}
		}

		return {
			startDate: searchParams.get('startDate') || '',
			finishDate: searchParams.get('finishDate') || ''
		};
	}, [searchParams]);

	const query = useMemo<RunsAPIQuery>(() => {
		const normalizedRunData = normalizeRunDataQuery(
			searchParams.get('runData') || ''
		);

		return {
			startDate: dates.startDate,
			finishDate: dates.finishDate,
			page: (pagination.pageIndex + 1).toString() || '1',
			pageSize: pagination.pageSize.toString() || '25',
			runData: normalizedRunData,
			...queryRunExpressions(searchParams),
			projects: projectIds
		};
	}, [
		dates.finishDate,
		dates.startDate,
		pagination.pageIndex,
		pagination.pageSize,
		projectIds,
		searchParams
	]);

	return { query };
};

/**
 * Manages run selection state using URL parameters.
 * Selected run IDs are stored in compressed sidebar state.
 */
export const useRunsSelection = () => {
	const [searchParams, setSearchParams] = useSearchParams();

	const selectedRunIds = useMemo(() => {
		return getSidebarStateStringArray(searchParams, RUNS_SIDEBAR_KEYS.SELECTED);
	}, [searchParams]);

	const rowSelection = useMemo(() => {
		return Object.fromEntries(selectedRunIds.map((id: string) => [id, true]));
	}, [selectedRunIds]);

	const compareIds = selectedRunIds;

	const resetSelection = useCallback(() => {
		resetSelectionPopoverOpenState(RUNS_SELECTION_POPOVER_STORAGE_KEY);

		const newParams = updateSidebarStateSearchParams(
			new URLSearchParams(searchParams),
			(sidebarState) => {
				setSidebarStateValue(sidebarState, RUNS_SIDEBAR_KEYS.SELECTED, null);
			}
		);

		if (!newParams) {
			return;
		}

		setSearchParams(newParams, { replace: true });
	}, [searchParams, setSearchParams]);

	const resetSelect = resetSelection;

	const removeSelection = useCallback(
		(runId: string) => {
			const newSelection = selectedRunIds.filter((id: string) => id !== runId);

			if (newSelection.length === 0) {
				resetSelectionPopoverOpenState(RUNS_SELECTION_POPOVER_STORAGE_KEY);
			}

			const newParams = updateSidebarStateSearchParams(
				new URLSearchParams(searchParams),
				(sidebarState) => {
					setSidebarStateValue(
						sidebarState,
						RUNS_SIDEBAR_KEYS.SELECTED,
						newSelection
					);
				}
			);

			if (!newParams) {
				return;
			}

			setSearchParams(newParams, { replace: true });
		},
		[searchParams, selectedRunIds, setSearchParams]
	);

	const addSelection = useCallback(
		(runId: string) => {
			if (!selectedRunIds.includes(runId)) {
				const newSelection = [...selectedRunIds, runId];
				const newParams = updateSidebarStateSearchParams(
					new URLSearchParams(searchParams),
					(sidebarState) => {
						setSidebarStateValue(
							sidebarState,
							RUNS_SIDEBAR_KEYS.SELECTED,
							newSelection
						);
					}
				);

				if (!newParams) {
					return;
				}

				setSearchParams(newParams, { replace: true });
			}
		},
		[searchParams, selectedRunIds, setSearchParams]
	);

	const replaceSelection = useCallback(
		(oldRunId: string, newRunId: string) => {
			const newSelection = selectedRunIds
				.filter((id: string) => id !== oldRunId && id !== newRunId)
				.concat(newRunId);

			const newParams = updateSidebarStateSearchParams(
				new URLSearchParams(searchParams),
				(sidebarState) => {
					setSidebarStateValue(
						sidebarState,
						RUNS_SIDEBAR_KEYS.SELECTED,
						newSelection
					);
				}
			);

			if (!newParams) {
				return;
			}

			setSearchParams(newParams, { replace: true });
		},
		[searchParams, selectedRunIds, setSearchParams]
	);

	/** Puts these runs in the selection, in place of the ones it holds. */
	const setSelection = useCallback(
		(runIds: string[]) => {
			if (runIds.length === 0) {
				resetSelectionPopoverOpenState(RUNS_SELECTION_POPOVER_STORAGE_KEY);
			}

			const newParams = updateSidebarStateSearchParams(
				new URLSearchParams(searchParams),
				(sidebarState) => {
					setSidebarStateValue(
						sidebarState,
						RUNS_SIDEBAR_KEYS.SELECTED,
						runIds.length ? runIds : null
					);
				}
			);

			if (!newParams) {
				return;
			}

			setSearchParams(newParams, { replace: true });
		},
		[searchParams, setSearchParams]
	);

	return {
		rowSelection,
		compareIds,
		resetSelection,
		resetSelect,
		removeSelection,
		addSelection,
		replaceSelection,
		setSelection
	};
};
