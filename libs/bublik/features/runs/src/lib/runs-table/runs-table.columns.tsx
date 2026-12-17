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
/**
 * The widest an important tag gets before it wraps; more where the screen
 * has the room.
 */
const IMPORTANT_TAG_CAP_CLASS_NAME = 'max-w-[10rem] min-[1800px]:max-w-[20rem]';

/**
 * An important tag takes its own text width and no less, up to the cap; only
 * a longer one wraps. So the column is as wide as its longest tag instead of
 * collapsing to a word per line, and one very long tag cannot push the table
 * wider than the page.
 */
const IMPORTANT_TAG_CLASS_NAME = cn(
	'w-max shrink-0',
	IMPORTANT_TAG_CAP_CLASS_NAME
);

/**
 * The same rule for Metadata, with a higher cap: its values run longer. Left
 * to never wrap, the longest value would set the column's width and Tags
 * would get what is left. `self-start`: a badge beside a wrapped one keeps
 * its own height instead of stretching to two lines.
 */
const METADATA_CLASS_NAME =
	'w-max max-w-[14rem] min-[1800px]:max-w-[20rem] shrink-0 self-start';

declare module '@tanstack/react-table' {
	// eslint-disable-next-line @typescript-eslint/no-unused-vars
	interface ColumnMeta<TData extends RowData, TValue> {
		className?: string;
		headerClassName?: string;
	}

	// eslint-disable-next-line @typescript-eslint/no-unused-vars
	interface TableMeta<TData extends RowData> {
		/**
		 * The `runs-whole-tags` Beta flag: keep each important tag of the runs
		 * list on one line and let a long Metadata badge wrap, both up to a cap.
		 * Off, the important tags break anywhere and the Metadata badges never
		 * wrap, so the first column collapses and the second takes the room.
		 */
		wholeTags?: boolean;
	}
}

const isWholeTags = (cell: CellContext<RunsData, unknown>): boolean =>
	cell.table.options.meta?.wholeTags ?? false;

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
		id: 'important_tags',
		header: 'Important Tags',
		accessorFn: (data) =>
			data.important_tags.map((badge) => ({ payload: badge })),
		cell: (cell) => {
			const wholeTags = isWholeTags(cell);
			const badges = (
				<BadgeList
					badges={cell.getValue<BadgeListItem[]>()}
					className={cn('bg-badge-6', wholeTags && IMPORTANT_TAG_CLASS_NAME)}
					keyValueDisplayDelimiter={config.keyValueDisplayDelimiter}
					keyValueSubmitDelimiter={config.keyValueSubmitDelimiter}
					selectedBadges={cell.table.getState().globalFilter}
					onBadgeClick={onGlobalFilter(cell)}
				/>
			);

			if (!wholeTags) return badges;

			// One tag wide at most: the tags stack, and the room goes to Tags.
			return <div className={IMPORTANT_TAG_CAP_CLASS_NAME}>{badges}</div>;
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
					className={cn(
						'bg-badge-4',
						isWholeTags(cell) ? METADATA_CLASS_NAME : 'whitespace-nowrap'
					)}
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
			return (
				<BadgeList
					badges={cell.getValue<BadgeListItem[]>()}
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
