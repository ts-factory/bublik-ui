/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: 2021-2023 OKTET Labs Ltd. */
import { ColumnDef, createColumnHelper } from '@tanstack/react-table';
import { PopoverPortal } from '@radix-ui/react-popover';
import * as PopoverPrimitive from '@radix-ui/react-popover';

import { analyticsEventNames, trackEvent } from '@/bublik/features/analytics';
import { MergedRun, RunData, RunStatsColumn } from '@/shared/types';
import {
	cn,
	Icon,
	Popover,
	PopoverTrigger,
	Separator,
	TableNode
} from '@/shared/tailwind-ui';
import { getTreeNode } from '@/bublik/run-utils';

import { badgeColumns } from './badge-columns';
import { getDurationColumn } from './duration-column';
import { TestComments } from '../components/test-comments';
import { ColumnId } from '../types';
import {
	buildColumnGroups,
	COLUMN_GROUPS,
	createDefaultColumnOrder
} from '../constants';
import { RunningRowMarker } from '../running-rows.context';
import { isPlannedRow, PlannedTestsMarker } from '../planned-rows';

interface GetColumnsOptions {
	projectId?: number;
	defaultColumns?: RunStatsColumn[];
	columnOrder?: ColumnId[];
	/** Show durations as the session log does, from the user preferences */
	durationUnits?: boolean;
}

function groupColumnsByOrder(
	columns: ColumnDef<RunData | MergedRun>[],
	helper: ReturnType<typeof createColumnHelper<RunData | MergedRun>>
) {
	const columnsById = new Map(
		columns.map((column) => [column.id as ColumnId, column])
	);

	return buildColumnGroups(columns.map((column) => column.id as ColumnId)).map(
		({ id, columnIds }) => {
			const group = COLUMN_GROUPS.find((group) =>
				group.columns.includes(columnIds[0])
			);

			return helper.group({
				id,
				header: () => group?.label,
				columns: columnIds.flatMap((columnId) => {
					const column = columnsById.get(columnId);

					return column ? [column] : [];
				}),
				meta: { className: group?.className }
			});
		}
	);
}

function getColumns({
	projectId,
	defaultColumns,
	columnOrder,
	durationUnits
}: GetColumnsOptions) {
	const helper = createColumnHelper<RunData | MergedRun>();

	const treeColumn: ColumnDef<RunData> = {
		id: ColumnId.Tree,
		accessorFn: getTreeNode,
		header: 'Tree',
		cell: ({ getValue, row }) => {
			const node = getValue<ReturnType<typeof getTreeNode>>();

			if (!node) return null;

			const { name, type } = node;
			const isPlanned = isPlannedRow(row.original);
			// A planned package opens to show what is in it; a planned test has
			// no results to open.
			const isInert = isPlanned && !row.getCanExpand();

			return (
				<TableNode
					nodeName={name}
					nodeType={type}
					onClick={() => {
						if (isInert) return;

						trackEvent(analyticsEventNames.runTableTreeToggle, {
							nodeType: type,
							action: row.getIsExpanded() ? 'collapse' : 'expand'
						});

						row.toggleExpanded();
					}}
					isExpanded={row.getIsExpanded()}
					depth={row.depth}
					hideExpander={isInert}
					disabled={isInert}
					className={cn(
						isPlanned && 'text-text-menu [&_svg]:opacity-60',
						isInert && 'cursor-default hover:text-text-menu'
					)}
					data-planned={isPlanned ? 'true' : undefined}
					trailing={
						<>
							<RunningRowMarker row={row.original} />
							<PlannedTestsMarker row={row.original} />
						</>
					}
				/>
			);
		},
		enableSorting: false
	};

	const columns = [
		treeColumn,
		helper.accessor('objective', {
			id: ColumnId.Objective,
			header: 'Objective',
			cell: ({ cell }) => {
				const objective = cell.getValue();

				if (!objective) return;

				return (
					<Popover modal>
						<PopoverTrigger asChild>
							<button className="max-w-[15vw] 2xl:max-w-[20vw] text-left w-full group relative block h-full hover:bg-primary-wash px-2">
								<div className="absolute flex items-center right-0 top-1/2 -translate-y-1/2 z-10 h-full opacity-0 group-hover:opacity-100 transition-opacity">
									<div className="w-6 h-full bg-gradient-to-r from-transparent to-bg-primary" />
									<div className="grid place-items-center bg-bg-primary w-6 h-full pr-2">
										<Icon
											name="ChevronDown"
											size={16}
											className="text-primary"
										/>
									</div>
								</div>
								<pre className="truncate relative text-xs block max-w-[80ch] font-body">
									{objective}
								</pre>
							</button>
						</PopoverTrigger>
						<PopoverPortal>
							<PopoverPrimitive.Content
								align="start"
								sideOffset={0}
								className={cn(
									'outline-none bg-bg-elevated shadow-popover p-1 rounded-lg z-50 -translate-y-[26px] -translate-x-[8px] transition-none',
									'rdx-state-open:animate-fade-in rdx-state-closed:animate-fade-out'
								)}
								style={{ transform: 'translateY(-74px) translateX(-4px)' }}
							>
								<h2 className="px-2 py-1.5 font-semibold text-xs">Objective</h2>
								<Separator className="h-px my-1" />
								<pre className="p-2 text-xs font-body">{objective}</pre>
							</PopoverPrimitive.Content>
						</PopoverPortal>
					</Popover>
				);
			},
			meta: { className: 'w-px px-0' }
		}),
		helper.accessor('comments', {
			id: ColumnId.Comments,
			header: () => <div className="px-2 text-left">Notes</div>,
			cell: ({ cell, row }) => {
				const comments = cell.getValue();

				if (!projectId) return null;
				if (!('result_id' in row.original)) return null;
				// No test behind what the run has yet to run.
				if (isPlannedRow(row.original)) return null;

				return (
					<TestComments
						comments={comments}
						testId={row.original.test_id}
						projectId={projectId}
					/>
				);
			},
			enableSorting: false,
			meta: { className: 'text-right w-px px-0' }
		}),
		...badgeColumns,
		getDurationColumn({ durationUnits })
	] as ColumnDef<RunData | MergedRun>[];
	const columnsById = new Map(
		columns.map((column) => [column.id as ColumnId, column])
	);
	const resolvedColumnOrder =
		columnOrder && columnOrder.length > 0
			? columnOrder
			: createDefaultColumnOrder(defaultColumns);
	const orderedColumns = resolvedColumnOrder.flatMap((columnId) => {
		const column = columnsById.get(columnId);

		return column ? [column] : [];
	});

	return groupColumnsByOrder(orderedColumns, helper);
}

export { getColumns };
