/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: 2021-2023 OKTET Labs Ltd. */
import { MergedRun, RunData } from '@/shared/types';
import { FilterFn, Row } from '@tanstack/react-table';

import { GlobalFilterValue } from '../types';

const isChild = (rowId: string) => (filterValue: GlobalFilterValue) => {
	return rowId.startsWith(filterValue.rowId);
};

const applyGlobalFilter =
	(filters: GlobalFilterValue[]) => (row: Row<RunData | MergedRun>) => {
		const isPresentInSomeParent = filters.some(isChild(row.id));

		// We handle only subtrees moving on (strict checking)
		if (!isPresentInSomeParent) return true;

		// The row a filter is set on stays even when nothing under it is left
		// to show: its badge is how the filter is taken off again.
		if (filters.some((filter) => filter.rowId === row.id)) return true;

		const columnsForCheck = filters.map((filter) => filter.columnId);

		return columnsForCheck.some((columnId) => !!row.getValue(columnId));
	};

export const globalFilterFn: FilterFn<RunData | MergedRun> = (
	row,
	_columnId,
	filters: GlobalFilterValue[]
) => {
	if (!filters.length) return true;

	return applyGlobalFilter(filters)(row);
};
