/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: 2021-2023 OKTET Labs Ltd. */
import { CellContext, ColumnDef, RowData } from '@tanstack/react-table';

import { analyticsEventNames, trackEvent } from '@/bublik/features/analytics';
import {
	getRunStatusInfo,
	BadgeList,
	BadgeListItem,
	ConclusionHoverCard,
	TableSort,
	cn
} from '@/shared/tailwind-ui';
import { config } from '@/bublik/config';
import { RunsData, RunsStatisticData, RUN_STATUS } from '@/shared/types';

import { DatesHeader, ColumnDates, RunLinks, ColumnSummary } from './columns';

/** The column the run comment is drawn above. */
export const METADATA_COLUMN_ID = 'Metadata';
/** The column the run's number is drawn above. */
export const DATES_COLUMN_ID = 'Dates';
export const IMPORTANT_TAGS_COLUMN_ID = 'important_tags';

/** How the runs list lays out its tags, set from the `runs-*` Beta flags. */
export interface RunsColumnsLayout {
	/**
	 * Show the important tags first in the Tags column, highlighted, instead
	 * of in a column of their own (which the table then hides).
	 */
	importantTagsInTags: boolean;
}

export const DEFAULT_RUNS_COLUMNS_LAYOUT: RunsColumnsLayout = {
	importantTagsInTags: false
};

declare module '@tanstack/react-table' {
	// eslint-disable-next-line @typescript-eslint/no-unused-vars
	interface ColumnMeta<TData extends RowData, TValue> {
		className?: string;
		headerClassName?: string;
	}

	// eslint-disable-next-line @typescript-eslint/no-unused-vars
	interface TableMeta<TData extends RowData> {
		runsLayout?: RunsColumnsLayout;
	}
}

const layoutOf = (cell: CellContext<RunsData, unknown>): RunsColumnsLayout =>
	cell.table.options.meta?.runsLayout ?? DEFAULT_RUNS_COLUMNS_LAYOUT;

const onGlobalFilter =
	(cell: CellContext<RunsData, unknown>) => (badge: BadgeListItem) => {
		const table = cell.table;
		const globalFilter: string[] = table.getState().globalFilter;
		const isSelected = globalFilter.includes(badge.payload);
		const nextFilter = isSelected
			? globalFilter.filter((tag) => tag !== badge.payload)
			: Array.from(new Set([badge.payload, ...globalFilter]));

		trackEvent(analyticsEventNames.runsTableTagClick, {
			action: isSelected ? 'remove' : 'add',
			columnId: cell.column.id,
			selectedCount: nextFilter.length
		});

		table.setGlobalFilter(nextFilter);
	};

export const columns: ColumnDef<RunsData>[] = [
	{
		id: 'runStatus',
		header: () => null,
		accessorKey: 'conclusion',
		cell: (cell) => {
			const { icon, bg, color } = getRunStatusInfo(cell.getValue<RUN_STATUS>());

			return (
				<ConclusionHoverCard
					conclusion={cell.getValue<RUN_STATUS>()}
					conclusionReason={cell.row.original.conclusion_reason}
					side="right"
					align="start"
				>
					<div
						data-testid="run-conclusion"
						data-conclusion={cell.getValue<RUN_STATUS>()}
						className={`flex flex-col items-center justify-start w-full h-full pt-3 rounded-l ${bg} ${color}`}
					>
						{icon}
					</div>
				</ConclusionHoverCard>
			);
		},
		enableSorting: false,
		meta: {
			className: 'w-[24px] p-0 h-full'
		}
	},
	{
		header: 'Actions',
		accessorKey: 'id',
		cell: (cell) => <RunLinks runId={cell.getValue<number>()} />,
		enableSorting: false
	},
	{
		header: () => <DatesHeader />,
		id: DATES_COLUMN_ID,
		accessorFn: ({ start, finish }) => ({ start, finish }),
		cell: ({ cell }) => {
			const { start, finish } = cell.getValue<{
				start: string;
				finish: string;
			}>();

			return <ColumnDates start={start} end={finish} />;
		},
		enableSorting: false
	},
	{
		id: 'statistics_summary',
		header: (header) => (
			<div
				onClick={header.column.getToggleSortingHandler()}
				className={cn(
					'flex items-center gap-2 cursor-pointer',
					header.column.columnDef.meta?.headerClassName
				)}
			>
				<span>Statistic Summary</span>
				<TableSort
					isSorted={!!header.column.getIsSorted()}
					sortDescription={header.column.getIsSorted()}
				/>
			</div>
		),
		accessorFn: (data) => ({ stats: data.stats, runId: data.id }),
		cell: (cell) => {
			const { stats, runId } = cell.getValue<{
				stats: RunsStatisticData;
				runId: number;
			}>();

			return (
				<ColumnSummary
					runId={runId}
					totalCount={stats.tests_total}
					totalPlannedPercentage={stats.tests_total_plan_percent}
					expectedCount={stats.tests_total_ok}
					expectedPercentage={stats.tests_total_ok_percent}
					unexpectedCount={stats.tests_total_nok}
					unexpectedPercentage={stats.tests_total_nok_percent}
				/>
			);
		},
		sortingFn: (a, b) =>
			a.original.stats.tests_total_nok - b.original.stats.tests_total_nok,
		meta: { headerClassName: 'pl-1.5' }
	},
	{
		id: IMPORTANT_TAGS_COLUMN_ID,
		header: 'Important Tags',
		accessorFn: (data) =>
			data.important_tags.map((badge) => ({ payload: badge })),
		cell: (cell) => {
			return (
				<BadgeList
					badges={cell.getValue<BadgeListItem[]>()}
					className="bg-badge-6"
					keyValueDisplayDelimiter={config.keyValueDisplayDelimiter}
					keyValueSubmitDelimiter={config.keyValueSubmitDelimiter}
					selectedBadges={cell.table.getState().globalFilter}
					onBadgeClick={onGlobalFilter(cell)}
				/>
			);
		},
		meta: { headerClassName: 'pl-3' },
		enableSorting: false
	},
	{
		id: METADATA_COLUMN_ID,
		header: 'Metadata',
		accessorFn: (data) => data.metadata.map((badge) => ({ payload: badge })),
		cell: (cell) => {
			return (
				<BadgeList
					badges={cell.getValue<BadgeListItem[]>()}
					className="bg-badge-4 whitespace-nowrap"
					keyValueDisplayDelimiter={config.keyValueDisplayDelimiter}
					keyValueSubmitDelimiter={config.keyValueSubmitDelimiter}
					selectedBadges={cell.table.getState().globalFilter}
					onBadgeClick={onGlobalFilter(cell)}
				/>
			);
		},
		enableSorting: false,
		meta: { headerClassName: 'pl-3' }
	},
	{
		header: 'Tags',
		accessorFn: (data) => data.relevant_tags.map((tag) => ({ payload: tag })),
		cell: (cell) => {
			const { importantTagsInTags } = layoutOf(cell);
			const badges = cell.getValue<BadgeListItem[]>();

			return (
				<BadgeList
					badges={
						importantTagsInTags
							? [
									...cell.row.original.important_tags.map((tag) => ({
										payload: tag,
										isImportant: true
									})),
									...badges
							  ]
							: badges
					}
					keyValueDisplayDelimiter={config.keyValueDisplayDelimiter}
					keyValueSubmitDelimiter={config.keyValueSubmitDelimiter}
					selectedBadges={cell.table.getState().globalFilter}
					onBadgeClick={onGlobalFilter(cell)}
				/>
			);
		},
		enableSorting: false,
		meta: { headerClassName: 'pl-3' }
	}
];
