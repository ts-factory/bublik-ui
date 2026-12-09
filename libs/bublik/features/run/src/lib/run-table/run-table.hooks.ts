/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: 2021-2023 OKTET Labs Ltd. */
import { useMemo } from 'react';
import { useLocation } from 'react-router-dom';
import {
	useQueryParam,
	withDefault,
	NumberParam,
	StringParam,
	QueryParamConfig,
	JsonParam
} from 'use-query-params';
import {
	ExpandedState,
	Row,
	SortingState,
	Updater,
	VisibilityState
} from '@tanstack/react-table';

import { RunData, MergedRun, RunStatsColumn } from '@/shared/types';
import { useLocalStorage, useMount } from '@/shared/hooks';
import { useGetRunDetailsQuery } from '@/services/bublik-api';
import { formatTimeToDot } from '@/shared/utils';
import { useTabTitleWithPrefix } from '@/bublik/features/projects';
import {
	decodeCompressedOrJsonState,
	encodeCompressedState,
	isCompressedStateValue
} from '@/bublik/features/sidebar';

import { RowStateContextType, RunRowState } from '../hooks';
import {
	createDefaultColumnOrder,
	createDefaultColumnVisibility,
	reconcileColumnOrder
} from './constants';
import { ColumnId } from './types';
import { skipToken } from '@reduxjs/toolkit/query';

export const CompressedJsonParam: QueryParamConfig<unknown, unknown> = {
	encode: (value) => {
		if (value === null || value === undefined) {
			return value;
		}

		return encodeCompressedState(value);
	},
	decode: (value) => decodeCompressedOrJsonState(value)
};

const ExpandedParam = CompressedJsonParam as QueryParamConfig<
	ExpandedState,
	ExpandedState
>;
const GlobalFilterParam = withDefault(
	CompressedJsonParam as QueryParamConfig<string[], string[]>,
	[]
);
const RowStateParam = withDefault(
	CompressedJsonParam as QueryParamConfig<RunRowState, RunRowState>,
	{}
);
const SortingParam = withDefault(
	CompressedJsonParam as QueryParamConfig<SortingState, SortingState>,
	[]
);
const VisibilityParam = CompressedJsonParam as QueryParamConfig<
	VisibilityState,
	VisibilityState
>;
const COMPRESSED_RUN_TABLE_QUERY_KEYS = [
	'expanded',
	'globalFilter',
	'rowState',
	'sorting',
	'visibility'
] as const;
const RUN_TABLE_PERSISTED_QUERY_KEYS = [
	'expanded',
	'globalFilter',
	'rowState',
	'columnFilters'
] as const;

function isLegacyJsonStateParamValue(value: string | null): boolean {
	if (!value || isCompressedStateValue(value)) {
		return false;
	}

	try {
		JSON.parse(value);
		return true;
	} catch {
		return false;
	}
}

export function hasPersistedRunTableState(search: string): boolean {
	const searchParams = new URLSearchParams(search);

	return RUN_TABLE_PERSISTED_QUERY_KEYS.some((key) => searchParams.has(key));
}

export function getRowId(
	original: RunData | MergedRun,
	_idx: number,
	parent: Row<RunData | MergedRun> | undefined
) {
	if ('result_ids' in original) {
		return parent
			? `${parent.id}_${original.test_id}_${original.exec_seqno}`
			: `${original.test_id}_${original.exec_seqno}`;
	}

	const baseId = `${original.result_id}_${original.exec_seqno}`;
	return parent ? `${parent.id}_${baseId}` : baseId;
}

const LOCAL_STORAGE_COLUMN_VISIBILITY_KEY = 'run-column-visibility';

function getColumnVisibilityStorageKey(projectId?: number): string {
	return projectId === undefined
		? LOCAL_STORAGE_COLUMN_VISIBILITY_KEY
		: `${LOCAL_STORAGE_COLUMN_VISIBILITY_KEY}:${projectId}`;
}

function hasColumnVisibility(
	value: VisibilityState | null | undefined
): boolean {
	return Object.keys(value ?? {}).length > 0;
}

function hasStoredColumnVisibility(
	key: string,
	value: VisibilityState
): boolean {
	try {
		return localStorage.getItem(key) !== null && hasColumnVisibility(value);
	} catch (_) {
		return false;
	}
}

/**
 * Columns added after users could already save a column visibility. A saved
 * state from before one has no key for it, which TanStack reads as visible, so
 * the column takes its default visibility instead.
 */
const LATER_COLUMN_IDS: ColumnId[] = [ColumnId.Duration];

export function withLaterColumnDefaults(
	saved: VisibilityState,
	defaults: VisibilityState
): VisibilityState {
	const missing = LATER_COLUMN_IDS.filter((columnId) => !(columnId in saved));

	if (missing.length === 0) return saved;

	return missing.reduce<VisibilityState>(
		(acc, columnId) => ({ ...acc, [columnId]: defaults[columnId] ?? false }),
		saved
	);
}

function useColumnVisibility(
	defaultColumns?: RunStatsColumn[],
	projectId?: number
) {
	const columnVisibilityStorageKey = getColumnVisibilityStorageKey(projectId);
	const defaultColumnVisibility = useMemo(
		() => createDefaultColumnVisibility(defaultColumns),
		[defaultColumns]
	);

	function getLocalColumnVisibility(): VisibilityState {
		try {
			const columnVisibility = localStorage.getItem(columnVisibilityStorageKey);

			if (!columnVisibility) return defaultColumnVisibility;

			return JSON.parse(columnVisibility);
		} catch (_) {
			return defaultColumnVisibility;
		}
	}

	const [localColumnVisibility, setLocalColumnVisibility] =
		useLocalStorage<VisibilityState>(
			columnVisibilityStorageKey,
			getLocalColumnVisibility()
		);

	const [queryColumnVisibility, setQueryColumnVisibility] =
		useQueryParam<VisibilityState>('visibility', VisibilityParam);

	const hasQueryColumnVisibility = hasColumnVisibility(queryColumnVisibility);
	const hasLocalColumnVisibility = hasStoredColumnVisibility(
		columnVisibilityStorageKey,
		localColumnVisibility
	);
	const resolvedColumnVisibility = hasQueryColumnVisibility
		? queryColumnVisibility
		: hasLocalColumnVisibility
		? localColumnVisibility
		: defaultColumnVisibility;
	const columnVisibility = useMemo(
		() =>
			withLaterColumnDefaults(
				resolvedColumnVisibility,
				defaultColumnVisibility
			),
		[resolvedColumnVisibility, defaultColumnVisibility]
	);

	const setColumnVisibility = (
		state: Updater<VisibilityState> | VisibilityState
	): void => {
		const newState =
			typeof state === 'function' ? state(columnVisibility) : state;

		setQueryColumnVisibility(newState, 'replaceIn');
		setLocalColumnVisibility(newState);
	};

	return {
		columnVisibility,
		defaultColumnVisibility,
		setColumnVisibility
	};
}

const LOCAL_STORAGE_COLUMN_ORDER_KEY = 'run-column-order';

function getColumnOrderStorageKey(projectId?: number): string {
	return projectId === undefined
		? LOCAL_STORAGE_COLUMN_ORDER_KEY
		: `${LOCAL_STORAGE_COLUMN_ORDER_KEY}:${projectId}`;
}

function hasColumnOrder(value: ColumnId[] | null | undefined): boolean {
	return Array.isArray(value) && value.length > 0;
}

function hasStoredColumnOrder(key: string, value: ColumnId[]): boolean {
	try {
		return localStorage.getItem(key) !== null && hasColumnOrder(value);
	} catch (_) {
		return false;
	}
}

function useColumnOrder(defaultColumns?: RunStatsColumn[], projectId?: number) {
	const columnOrderStorageKey = getColumnOrderStorageKey(projectId);
	const defaultColumnOrder = useMemo(
		() => createDefaultColumnOrder(defaultColumns),
		[defaultColumns]
	);

	function getLocalColumnOrder(): ColumnId[] {
		try {
			const columnOrder = localStorage.getItem(columnOrderStorageKey);

			if (!columnOrder) return defaultColumnOrder;

			return JSON.parse(columnOrder);
		} catch (_) {
			return defaultColumnOrder;
		}
	}

	const [localColumnOrder, setLocalColumnOrder] = useLocalStorage<ColumnId[]>(
		columnOrderStorageKey,
		getLocalColumnOrder()
	);

	const [queryColumnOrder, setQueryColumnOrder] = useQueryParam<ColumnId[]>(
		'columnOrder',
		JsonParam
	);

	const hasQueryColumnOrder = hasColumnOrder(queryColumnOrder);
	const hasLocalColumnOrder = hasStoredColumnOrder(
		columnOrderStorageKey,
		localColumnOrder
	);
	const resolvedColumnOrder = hasQueryColumnOrder
		? queryColumnOrder
		: hasLocalColumnOrder
		? localColumnOrder
		: defaultColumnOrder;

	const columnOrder = useMemo(
		() => reconcileColumnOrder(resolvedColumnOrder, defaultColumnOrder),
		[resolvedColumnOrder, defaultColumnOrder]
	);

	const setColumnOrder = (state: Updater<ColumnId[]> | ColumnId[]): void => {
		const newState = typeof state === 'function' ? state(columnOrder) : state;

		setQueryColumnOrder(newState, 'replaceIn');
		setLocalColumnOrder(newState);
	};

	return {
		columnOrder,
		defaultColumnOrder,
		setColumnOrder
	};
}

export function migrateExpandedState(
	expanded: Record<string, boolean> | true,
	allRows: Record<string, Row<RunData | MergedRun>>
): Record<string, boolean> | boolean {
	const newExpanded: Record<string, boolean> = {};

	if (typeof expanded === 'boolean') {
		return expanded;
	}

	Object.keys(expanded).forEach((key) => {
		const row = allRows[key];

		if (!row) return;

		const newRowId = getRowId(row.original, row.index, row.getParentRow());

		const rowExpanded: boolean = expanded[key];

		newExpanded[newRowId] = rowExpanded;
	});

	return newExpanded;
}

export function shouldMigrateExpandedState(expanded: ExpandedState): boolean {
	return Object.keys(expanded).some((key) => key.includes('.'));
}

export function migrateExpandedStateUrl(
	oldExpanded: ExpandedState,
	rows: Record<string, Row<RunData | MergedRun>>
) {
	const newExpanded = migrateExpandedState(oldExpanded, rows);
	const currentUrl = new URL(window.location.href);

	try {
		// Encode with the same compressed format every other run-table writer
		// uses, then actually apply the rewritten URL.
		currentUrl.searchParams.set('expanded', encodeCompressedState(newExpanded));
		window.history.replaceState(
			window.history.state,
			'',
			currentUrl.toString()
		);
	} catch (error) {
		console.error('Failed to migrate expanded state:', error, newExpanded);
	}
}

export function useTargetIterationId() {
	const [targetIterationId, setTargetIterationId] = useQueryParam(
		'targetIterationId',
		NumberParam
	);

	return { targetIterationId, setTargetIterationId };
}

export const useRunTableQueryState = (
	data: RunData[] | MergedRun[] | undefined | null,
	defaultColumns?: RunStatsColumn[],
	projectId?: number
) => {
	const location = useLocation();
	const navigationState = location.state as {
		openUnexpected?: boolean;
		openUnexpectedResults?: boolean;
		openUnexpectedIntentId?: string;
	};
	// A fresh navigation carries a unique openUnexpectedIntentId; always honor
	// it even when the target URL already has persisted table params. Only the
	// legacy (id-less) booleans are suppressed in that case, since they cannot
	// be distinguished from a reload of an already-interacted-with table.
	const hasFreshIntent = Boolean(navigationState?.openUnexpectedIntentId);
	const locationState =
		hasFreshIntent || !hasPersistedRunTableState(location.search)
			? navigationState
			: undefined;
	const { targetIterationId } = useTargetIterationId();
	const [resultFilter] = useQueryParam('resultFilter', StringParam);

	const [expanded, setExpanded] = useQueryParam<ExpandedState>(
		'expanded',
		withDefault(
			ExpandedParam,
			data && data.length > 0 ? { [getRowId(data[0], 0, undefined)]: true } : {}
		)
	);

	const [sorting, setSorting] = useQueryParam<SortingState>(
		'sorting',
		SortingParam
	);

	const [globalFilter, setGlobalFilter] = useQueryParam<string[]>(
		'globalFilter',
		GlobalFilterParam
	);

	const [rowState, setRowState] = useQueryParam<RunRowState>(
		'rowState',
		RowStateParam
	);
	const rowStateContext = useMemo<RowStateContextType>(
		() => [rowState, setRowState],
		[rowState, setRowState]
	);

	const { setColumnVisibility, columnVisibility, defaultColumnVisibility } =
		useColumnVisibility(defaultColumns, projectId);

	const { columnOrder, defaultColumnOrder, setColumnOrder } = useColumnOrder(
		defaultColumns,
		projectId
	);

	useMount(() => {
		const currentSearchParams = new URLSearchParams(window.location.search);

		const keysToMigrate = COMPRESSED_RUN_TABLE_QUERY_KEYS.filter((key) =>
			isLegacyJsonStateParamValue(currentSearchParams.get(key))
		);

		if (keysToMigrate.length === 0) {
			return;
		}

		if (keysToMigrate.includes('expanded')) {
			setExpanded(expanded, 'replaceIn');
		}

		if (keysToMigrate.includes('globalFilter')) {
			setGlobalFilter(globalFilter, 'replaceIn');
		}

		if (keysToMigrate.includes('rowState')) {
			setRowState(rowState, 'replaceIn');
		}

		if (keysToMigrate.includes('sorting')) {
			setSorting(sorting, 'replaceIn');
		}

		if (keysToMigrate.includes('visibility')) {
			setColumnVisibility(columnVisibility);
		}
	});

	return {
		locationState,
		expanded,
		setExpanded,
		sorting,
		setSorting,
		globalFilter,
		setGlobalFilter,
		rowState,
		setRowState,
		columnVisibility,
		defaultColumnVisibility,
		setColumnVisibility,
		columnOrder,
		defaultColumnOrder,
		setColumnOrder,
		rowStateContext,
		targetIterationId: targetIterationId ?? undefined,
		resultColumnId: resultFilter ?? undefined
	};
};

export type useRunPageNameConfig = {
	runId: string | string[];
};

export const useRunPageName = ({ runId }: useRunPageNameConfig) => {
	const singleRunId = Array.isArray(runId) ? runId[0] : runId;
	const { data: details } = useGetRunDetailsQuery(singleRunId ?? skipToken);

	let title: string;
	if (Array.isArray(runId)) {
		title = `${runId.join(' | ')} - Runs - Multiple - Bublik`;
	} else if (!details) {
		title = 'Run - Bublik';
	} else {
		const { main_package: name, start } = details;
		const formattedTime = formatTimeToDot(start);
		title = `${name} | ${formattedTime} | ${runId} | Run - Bublik`;
	}

	useTabTitleWithPrefix(title);
};
