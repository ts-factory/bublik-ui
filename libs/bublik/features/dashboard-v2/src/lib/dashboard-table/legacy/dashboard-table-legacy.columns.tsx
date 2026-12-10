/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: 2021-2023 OKTET Labs Ltd. */
import { CSSProperties } from 'react';
import { ColumnDef } from '@tanstack/react-table';

import { DashboardAPIResponse, DashboardData } from '@/shared/types';

import {
	CellList,
	CellLink,
	RunIcon,
	CellProgress,
	CellText,
	CellNoteButton,
	isNotesColumn
} from '../components';
import {
	createColorMap,
	getColumnWidth,
	isNumericColumn,
	isRowError
} from '../dashboard-table.component.utils';

import { ExpandButtonContainer } from '../../expand-button';
import { CellNotesContainer } from '../../cell-notes';

/**
 * Columns for the flex table that predates the grid layout (see
 * `createColumns`). Kept until the `dashboard-grid` feature flag graduates.
 */
export const createLegacyColumns = (
	headers: DashboardAPIResponse['header'],
	rows: DashboardAPIResponse['rows'],
	date: Date,
	payload: DashboardAPIResponse['payload'],
	{
		notesAsButton = false,
		redNok = false
	}: { notesAsButton?: boolean; redNok?: boolean } = {}
): ColumnDef<DashboardData>[] => {
	const map = createColorMap(rows, headers, payload, { redNok });

	const mainColumns = headers.map(({ name, key }, idx) => {
		const isNoteButton = notesAsButton && isNotesColumn(key, name);
		// A column of buttons keeps the width of its header, in rem so the
		// header and the body cells, set in different sizes, line up.
		const style = {
			flexGrow: isNoteButton ? 0 : getColumnWidth(rows, key, name),
			flexShrink: isNoteButton ? 0 : 1,
			flexBasis: isNoteButton ? `max(2.5rem, ${name.length * 0.5}rem)` : '0%',
			minWidth: 0,
			paddingLeft: idx === 0 ? 4 : 1,
			paddingRight: idx === 0 ? 4 : 1,
			// Tabular digits: counts with as many digits get badges as wide.
			fontVariantNumeric: isNumericColumn(rows, key)
				? 'tabular-nums'
				: undefined
		} satisfies CSSProperties;

		const column: ColumnDef<DashboardData> = {
			id: key,
			header: () => <span className="truncate">{name}</span>,
			accessorFn: (data) => {
				const cell = data.row_cells[key];

				if (Array.isArray(cell)) {
					return cell.map((v) => v?.value).join(', ');
				}

				return cell?.value;
			},
			cell: (api) => {
				const cell = api.row.original.row_cells[key];
				const rowContext = api.row.original.context;
				const value = api.getValue<string | undefined>();

				if (Array.isArray(cell)) {
					return (
						<CellList data={cell} heading={name} runId={rowContext.run_id} />
					);
				}

				if (key === 'progress' && value) {
					return <CellProgress progress={Number(value.replace('%', ''))} />;
				}

				if (key === 'notes') {
					return <CellNotesContainer runId={rowContext.run_id} date={date} />;
				}

				if (cell?.payload) {
					// A NOK of 0 is shown as text, not as a link to the run.
					const isNokZero = map.isNokZero(key, cell.value);

					return (
						<CellLink
							data={isNokZero ? { value: cell.value } : cell}
							cellKey={key}
							bgColor={map.getCellColor(key, cell.value, isRowError(api.row))}
							hint={isNokZero ? undefined : payload[key]}
							heading={name}
						/>
					);
				}

				if (!value) return null;

				if (isNoteButton) {
					return (
						<CellNoteButton
							value={value}
							heading={name}
							runId={rowContext.run_id}
						/>
					);
				}

				return (
					<CellText value={value} heading={name} runId={rowContext.run_id} />
				);
			},
			meta: { style }
		};

		return column;
	});

	const statusColumn: ColumnDef<DashboardData> = {
		id: 'status-col',
		header: () => null,
		cell: ({ row }) => (
			<RunIcon
				runStatus={row.original.context.conclusion}
				conclusionReason={row.original.context.conclusion_reason}
			/>
		),
		meta: { style: { width: 24, position: 'relative' } }
	};

	const expandColumn: ColumnDef<DashboardData> = {
		id: 'expand-col',
		header: () => null,
		cell: ({ row }) => {
			return (
				<ExpandButtonContainer
					runId={row.original.context.run_id}
					isExpanded={row.getIsExpanded()}
					onClick={() => row.toggleExpanded()}
				/>
			);
		},
		meta: { style: { paddingLeft: 4, paddingRight: 4, width: 32 } }
	};

	return [statusColumn, ...mainColumns, expandColumn];
};
