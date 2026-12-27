/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: 2021-2023 OKTET Labs Ltd. */
import { ReactNode } from 'react';
import { VisibilityState } from '@tanstack/react-table';

import {
	ResultTableFilter,
	RESULT_PROPERTIES,
	RESULT_TYPE,
	RunStatsColumn
} from '@/shared/types';
import { Icon } from '@/shared/tailwind-ui';

import { ColumnId } from '../types';

export const UnexpectedColumns: string[] = [
	ColumnId.UnexpectedTotal,
	ColumnId.PassedUnexpected,
	ColumnId.FailedUnexpected,
	ColumnId.SkippedUnexpected,
	ColumnId.Abnormal
];

const createUnexpectedColumnGetter =
	(unexpectedColumns: string[]) => (columnId: string) =>
		unexpectedColumns.includes(columnId);

export const getUnexpectedResultForColumnId = (
	columnId: string
): ResultTableFilter => {
	switch (columnId) {
		case ColumnId.UnexpectedTotal:
			return {
				results: [
					RESULT_TYPE.Passed,
					RESULT_TYPE.Failed,
					RESULT_TYPE.Killed,
					RESULT_TYPE.Cored,
					RESULT_TYPE.Skipped,
					RESULT_TYPE.Incomplete,
					RESULT_TYPE.Faked,
					RESULT_TYPE.Empty,
					RESULT_TYPE.Unspec
				],
				resultProperties: [RESULT_PROPERTIES.Unexpected]
			};
		case ColumnId.PassedUnexpected:
			return {
				results: [RESULT_TYPE.Passed],
				resultProperties: [RESULT_PROPERTIES.Unexpected]
			};
		case ColumnId.FailedUnexpected:
			return {
				results: [RESULT_TYPE.Failed, RESULT_TYPE.Killed, RESULT_TYPE.Cored],
				resultProperties: [RESULT_PROPERTIES.Unexpected]
			};
		case ColumnId.SkippedUnexpected:
			return {
				results: [RESULT_TYPE.Skipped],
				resultProperties: [RESULT_PROPERTIES.Unexpected]
			};
		default:
			return {
				results: [],
				resultProperties: []
			};
	}
};

export const isUnexpectedColumn =
	createUnexpectedColumnGetter(UnexpectedColumns);

export const DEFAULT_COLUMN_VISIBILITY: VisibilityState = {
	[ColumnId.Total]: false,
	[ColumnId.ExpectedTotal]: false,
	[ColumnId.UnexpectedTotal]: false,
	[ColumnId.Objective]: true,
	[ColumnId.Comments]: false,
	[ColumnId.Duration]: false,
	[ColumnId.Untriaged]: false
};

const RUN_STATS_COLUMN_ID_MAP: Record<RunStatsColumn, ColumnId> = {
	run: ColumnId.Run,
	passed: ColumnId.PassedExpected,
	failed: ColumnId.FailedExpected,
	passed_unexpected: ColumnId.PassedUnexpected,
	failed_unexpected: ColumnId.FailedUnexpected,
	skipped: ColumnId.SkippedExpected,
	skipped_unexpected: ColumnId.SkippedUnexpected,
	abnormal: ColumnId.Abnormal,
	comments: ColumnId.Comments,
	objective: ColumnId.Objective,
	total: ColumnId.Total,
	total_expected: ColumnId.ExpectedTotal,
	total_unexpected: ColumnId.UnexpectedTotal,
	duration: ColumnId.Duration,
	untriaged: ColumnId.Untriaged
};

/** In table order: each total leads the columns it totals. */
const CONFIGURABLE_COLUMN_IDS = [
	ColumnId.Total,
	ColumnId.Run,
	ColumnId.ExpectedTotal,
	ColumnId.PassedExpected,
	ColumnId.FailedExpected,
	ColumnId.UnexpectedTotal,
	ColumnId.PassedUnexpected,
	ColumnId.FailedUnexpected,
	ColumnId.SkippedExpected,
	ColumnId.SkippedUnexpected,
	ColumnId.Abnormal,
	ColumnId.Untriaged,
	ColumnId.Duration,
	ColumnId.Objective,
	ColumnId.Comments
];

/** Placed right after the tree unless the project config positions them. */
const LEADING_COLUMN_IDS = [
	ColumnId.Duration,
	ColumnId.Objective,
	ColumnId.Comments
];

export const DEFAULT_COLUMN_ORDER = [
	ColumnId.Tree,
	...LEADING_COLUMN_IDS,
	...CONFIGURABLE_COLUMN_IDS.filter(
		(columnId) => !LEADING_COLUMN_IDS.includes(columnId)
	)
];

export function createDefaultColumnVisibility(
	defaultColumns?: RunStatsColumn[]
): VisibilityState {
	if (!defaultColumns) return DEFAULT_COLUMN_VISIBILITY;

	const visibleColumns = new Set(
		defaultColumns.map((column) => RUN_STATS_COLUMN_ID_MAP[column])
	);

	return CONFIGURABLE_COLUMN_IDS.reduce<VisibilityState>((acc, columnId) => {
		acc[columnId] = visibleColumns.has(columnId);

		return acc;
	}, {});
}

export function createDefaultColumnOrder(
	defaultColumns?: RunStatsColumn[]
): ColumnId[] {
	if (!defaultColumns) return DEFAULT_COLUMN_ORDER;

	const orderedColumnIds = Array.from(
		new Set(defaultColumns.map((column) => RUN_STATS_COLUMN_ID_MAP[column]))
	);
	const orderedColumnIdsSet = new Set(orderedColumnIds);
	const leadingColumnIds = LEADING_COLUMN_IDS.filter(
		(columnId) => !orderedColumnIdsSet.has(columnId)
	);
	const restColumnIds = CONFIGURABLE_COLUMN_IDS.filter(
		(columnId) =>
			!orderedColumnIdsSet.has(columnId) &&
			!LEADING_COLUMN_IDS.includes(columnId)
	);

	return [
		ColumnId.Tree,
		...leadingColumnIds,
		...restColumnIds.reduce(insertBesideGroup, orderedColumnIds)
	];
}

/**
 * Inserts a column the project config does not list next to its
 * {@link COLUMN_GROUPS} mates: before the first mate that comes after it in
 * {@link CONFIGURABLE_COLUMN_IDS}, else after the last mate. So Total lands
 * before Run and Expected Total before the expected columns. A column with no
 * mates in the order yet goes at the end.
 */
function insertBesideGroup(
	columnIds: ColumnId[],
	columnId: ColumnId
): ColumnId[] {
	const mates =
		COLUMN_GROUPS.find((group) => group.columns.includes(columnId))?.columns ??
		[];
	const rank = CONFIGURABLE_COLUMN_IDS.indexOf(columnId);
	const isMate = (id: ColumnId) => id !== columnId && mates.includes(id);
	const nextMateIndex = columnIds.findIndex(
		(id) => isMate(id) && CONFIGURABLE_COLUMN_IDS.indexOf(id) > rank
	);
	const lastMateIndex = columnIds.reduce(
		(last, id, index) => (isMate(id) ? index : last),
		-1
	);
	const insertAt =
		nextMateIndex !== -1
			? nextMateIndex
			: lastMateIndex !== -1
			? lastMateIndex + 1
			: columnIds.length;

	return [
		...columnIds.slice(0, insertAt),
		columnId,
		...columnIds.slice(insertAt)
	];
}

/**
 * Reconciles a user-saved column order against the current default order.
 *
 * Keeps the saved order for columns that still exist, drops columns the API no
 * longer provides, appends newly added columns in their default position, and
 * always pins the tree column first. This protects against stale localStorage
 * when the available column set changes.
 */
export function reconcileColumnOrder(
	saved: ColumnId[] | undefined | null,
	defaultOrder: ColumnId[]
): ColumnId[] {
	if (!saved || saved.length === 0) return defaultOrder;

	const defaultSet = new Set(defaultOrder);
	const knownSaved = saved.filter(
		(columnId) => columnId !== ColumnId.Tree && defaultSet.has(columnId)
	);
	const knownSet = new Set(knownSaved);
	const missing = defaultOrder.filter(
		(columnId) => columnId !== ColumnId.Tree && !knownSet.has(columnId)
	);

	return [ColumnId.Tree, ...knownSaved, ...missing];
}

type ColumnGroup = {
	id: string;
	label: ReactNode;
	columns: ColumnId[];
	className?: string;
};

/**
 * Prefix for header-group ids so they can never collide with a {@link ColumnId}
 * (e.g. the `Objective` group vs the `Objective` column). A collision would make
 * dnd-kit register two draggables with the same id and ghost/duplicate them.
 */
const GROUP_ID_PREFIX = 'group:';

/**
 * Groups a flat column order into header groups using {@link COLUMN_GROUPS}.
 *
 * Consecutive columns belonging to the same group are merged into one block.
 * When the same group appears more than once (e.g. it was fragmented by a
 * reorder) each later occurrence gets a `-N` suffix so group ids stay unique.
 * The resulting ids match the group header column ids produced by
 * `groupColumnsByOrder`, so they can be used to drag whole groups.
 */
export function buildColumnGroups(
	columnIds: ColumnId[]
): { id: string; columnIds: ColumnId[] }[] {
	const blocks = columnIds.reduce<{ id: string; columnIds: ColumnId[] }[]>(
		(groups, columnId) => {
			const group = COLUMN_GROUPS.find((group) =>
				group.columns.includes(columnId)
			);
			const groupId = group?.id ?? columnId;
			const lastGroup = groups[groups.length - 1];

			if (lastGroup?.id === groupId) {
				lastGroup.columnIds.push(columnId);
			} else {
				groups.push({ id: groupId, columnIds: [columnId] });
			}

			return groups;
		},
		[]
	);

	const groupUsageCount = new Map<string, number>();

	return blocks.map(({ id, columnIds }) => {
		const usedCount = groupUsageCount.get(id) ?? 0;
		const uniqueId = usedCount === 0 ? id : `${id}-${usedCount}`;

		groupUsageCount.set(id, usedCount + 1);

		return { id: `${GROUP_ID_PREFIX}${uniqueId}`, columnIds };
	});
}

export const COLUMN_GROUPS: ColumnGroup[] = [
	{ id: 'Tree', label: '', columns: [ColumnId.Tree] },
	{ id: 'Comments', label: '', columns: [ColumnId.Comments] },
	{ id: 'Objective', label: '', columns: [ColumnId.Objective] },
	{
		id: 'Total and Run',
		label: '',
		columns: [ColumnId.Total, ColumnId.Run]
	},
	{
		id: 'Expected Results (Passed/Failed)',
		label: (
			<div className="flex items-center justify-center gap-2">
				<Icon
					name="InformationCircleCheckmark"
					size={16}
					className="text-text-expected"
				/>
				<span>EXPECTED</span>
			</div>
		),
		columns: [
			ColumnId.ExpectedTotal,
			ColumnId.PassedExpected,
			ColumnId.FailedExpected
		],
		className: 'bg-badge-3'
	},
	{
		id: 'Unexpected Results (Passed/Failed)',
		label: (
			<div className="flex items-center justify-center gap-2">
				<Icon
					name="InformationCircleExclamationMark"
					size={16}
					className="text-text-unexpected"
				/>
				<span>UNEXPECTED</span>
			</div>
		),
		columns: [
			ColumnId.UnexpectedTotal,
			ColumnId.PassedUnexpected,
			ColumnId.FailedUnexpected
		],
		className: 'bg-bg-fillError'
	},
	{
		id: 'Skipped Results (Expected/Unexpected)',
		label: (
			<div className="flex items-center justify-center gap-2">
				<span>SKIPPED</span>
			</div>
		),
		columns: [ColumnId.SkippedExpected, ColumnId.SkippedUnexpected],
		className: 'bg-gray-50'
	},
	{ id: 'Abnormal', label: '', columns: [ColumnId.Abnormal] },
	{ id: 'Untriaged', label: '', columns: [ColumnId.Untriaged] },
	{ id: 'Duration', label: '', columns: [ColumnId.Duration] }
];
