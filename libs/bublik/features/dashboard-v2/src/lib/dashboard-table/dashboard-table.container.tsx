/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: 2021-2023 OKTET Labs Ltd. */
import { useEffect, useRef } from 'react';

import { DASHBOARD_MODE, DashboardMode } from '@/shared/types';
import { formatTimeToAPI, parseTimeApi } from '@/shared/utils';
import {
	createBublikError,
	useGetDashboardByDateQuery
} from '@/services/bublik-api';
import { analyticsEventNames, trackEvent } from '@/bublik/features/analytics';
import { useFeatureFlag } from '@/bublik/features/feature-flags';
import { useUserPreferences } from '@/bublik/features/user-preferences';

import { DashboardTable } from './dashboard-table.component';
import {
	DASHBOARD_TABLE_ID,
	DashboardTableId,
	useDashboardDate,
	useDashboardReload,
	useDashboardSearchTerm,
	useDashboardTvMode,
	usePrefetchNextAndPreviousDay
} from '../hooks';
import { renderSubrow } from '../subrow';
import { ExitTvModeButton } from '../tv-mode/exit-tv-mode-button';
import { useIsTvScreen } from '../tv-mode/tv-screen-context';

const modeToLayout = new Map<DASHBOARD_MODE | DashboardMode, 'row' | 'column'>([
	[DASHBOARD_MODE.Rows, 'row'],
	[DASHBOARD_MODE.RowsLine, 'column'],
	[DASHBOARD_MODE.Columns, 'row']
]);

interface DashboardTableContainerProps {
	id?: DashboardTableId;
	mode: DASHBOARD_MODE | DashboardMode;
	initialDate?: Date;
	projectIds: number[];
	isPending?: boolean;
}

const parseDashboardDate = (value?: string) => {
	if (!value) return null;

	const parsedDate = parseTimeApi(value);

	return Number.isNaN(parsedDate.getTime()) ? null : parsedDate;
};

const getDashboardQueryKey = ({
	requestedDate,
	projectIds
}: {
	requestedDate?: Date;
	projectIds: number[];
}) =>
	`${requestedDate ? formatTimeToAPI(requestedDate) : null}-${projectIds.join(
		','
	)}`;

const createInvalidDateError = () =>
	createBublikError({
		status: 500,
		title: 'Dashboard date is invalid',
		description:
			'Dashboard response returned an invalid date. Reload the page or select another date.'
	});

const resolveTableError = ({
	error,
	hasCurrentData,
	resolvedQueryDate
}: {
	error: unknown;
	hasCurrentData: boolean;
	resolvedQueryDate: Date | null;
}) => {
	if (error) return error;
	if (hasCurrentData && !resolvedQueryDate) return createInvalidDateError();
};

export const DashboardTableContainer = ({
	id = DASHBOARD_TABLE_ID.Main,
	mode,
	initialDate,
	projectIds,
	isPending = false
}: DashboardTableContainerProps) => {
	const { date, setDate } = useDashboardDate(id);
	const isTvScreen = useIsTvScreen();
	const { isEnabled } = useDashboardReload();
	const { term } = useDashboardSearchTerm();
	const { isTvModeEnabled } = useDashboardTvMode();
	const [notesAsButton] = useFeatureFlag('dashboard-notes-button');
	const { userPreferences } = useUserPreferences();
	const requestedDate = date || initialDate;
	const currentQueryKey = getDashboardQueryKey({ requestedDate, projectIds });
	const query = useGetDashboardByDateQuery(
		requestedDate
			? {
					date: formatTimeToAPI(requestedDate),
					projects: projectIds
			  }
			: { projects: projectIds },
		{
			pollingInterval: isEnabled || isTvModeEnabled ? 30000 : undefined,
			refetchOnMountOrArgChange: true,
			refetchOnFocus: true
		}
	);

	usePrefetchNextAndPreviousDay(date, projectIds);

	const layout = modeToLayout.get(mode);
	const lastResolvedDataRef = useRef(query.currentData);
	const lastResolvedQueryKeyRef = useRef<string | null>(
		query.currentData ? currentQueryKey : null
	);

	useEffect(() => {
		if (!query.currentData) return;

		lastResolvedDataRef.current = query.currentData;
		lastResolvedQueryKeyRef.current = currentQueryKey;
	}, [currentQueryKey, query.currentData]);

	const displayData =
		query.currentData ||
		(lastResolvedQueryKeyRef.current === currentQueryKey &&
		(query.isFetching || query.isLoading)
			? lastResolvedDataRef.current
			: undefined);
	const resolvedQueryDate = parseDashboardDate(query.currentData?.date);
	const tableError = resolveTableError({
		error: query.error,
		hasCurrentData: Boolean(query.currentData),
		resolvedQueryDate
	});

	const finalDate = date
		? date
		: resolvedQueryDate || initialDate || new Date();

	const handleDateChange = (nextDate: Date) => {
		setDate(nextDate);

		trackEvent(analyticsEventNames.dashboardDateChange, {
			tableId: id,
			mode,
			selectedDate: formatTimeToAPI(nextDate)
		});
	};

	const tableProps = {
		date: finalDate,
		headers: displayData?.header,
		rows: displayData?.rows,
		layout,
		onDateChange: handleDateChange,
		isFetching: query.isFetching || isPending,
		// isLoading only covers the hook's first request: a day picked later
		// that is not cached yet is just fetching, and must not read as empty.
		isLoading:
			!tableError && !displayData && (query.isLoading || query.isFetching),
		globalFilter: term || undefined,
		context: displayData?.payload || {},
		error: tableError,
		notesAsButton,
		redNok: userPreferences.dashboard.redNok
	};

	return (
		<DashboardTable
			{...tableProps}
			renderSubrow={renderSubrow}
			showExpand={!isTvModeEnabled}
			dateBarEnd={
				// The main table is the right one when two days are side by side
				isTvScreen && id === DASHBOARD_TABLE_ID.Main ? (
					<ExitTvModeButton />
				) : undefined
			}
		/>
	);
};
