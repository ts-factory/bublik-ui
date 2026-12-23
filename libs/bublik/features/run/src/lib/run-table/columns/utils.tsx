/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: 2021-2023 OKTET Labs Ltd. */
import { ColumnDef } from '@tanstack/react-table';

import { RunData, MergedRun } from '@/shared/types';

import { RunTableColumnConfig } from '../types';
import { TableBadgeModel } from '../components';
import { TableHeader } from '../components/table-header';
import { isPlannedRow } from '../planned-rows';

export const createRunColumn = (
	config: RunTableColumnConfig
): ColumnDef<RunData | MergedRun> => {
	return {
		accessorFn: config.accessor,
		id: config.id,
		header: () => (
			<TableHeader header={config.header.toUpperCase()} icon={config.icon} />
		),
		cell: ({ getValue, row, table }) => {
			// What the run has yet to run has no results: its zeros would read
			// as tests that ran and gave none.
			if (isPlannedRow(row.original)) return null;

			const value = getValue<string | number>();

			return (
				<TableBadgeModel
					variant={config.variant}
					columnId={config.id}
					results={config.results}
					resultProperties={config.resultProperties}
					table={table}
					row={row}
					value={value}
				/>
			);
		},
		meta: { align: 'right' }
	};
};
