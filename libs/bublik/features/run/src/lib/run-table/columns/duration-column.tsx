/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: 2024-2026 OKTET LTD */
import { ColumnDef } from '@tanstack/react-table';

import { MergedRun, RunData } from '@/shared/types';
import { formatDurationToHMS } from '@/shared/utils';

import { ColumnId } from '../types';
import { TableHeader } from '../components/table-header';

/**
 * Seconds the node took, or undefined when it is unfinished or the server
 * predates the field. Undefined rather than null so sorting
 * keeps it apart from the real durations.
 */
function getDurationSeconds(data: RunData | MergedRun): number | undefined {
	if (data.duration === null || data.duration === undefined) return undefined;
	// Number('') is 0, which would pass a blank value off as a real duration
	if (typeof data.duration === 'string' && data.duration.trim() === '') {
		return undefined;
	}

	const seconds = Number(data.duration);

	return Number.isFinite(seconds) ? seconds : undefined;
}

const durationColumn: ColumnDef<RunData | MergedRun> = {
	id: ColumnId.Duration,
	accessorFn: getDurationSeconds,
	header: () => <TableHeader header="DURATION" />,
	cell: ({ getValue }) => {
		const seconds = getValue<number | undefined>();

		if (seconds === undefined) return null;

		return (
			<span className="text-xs whitespace-nowrap" title={`${seconds} s`}>
				{formatDurationToHMS({ seconds })}
			</span>
		);
	},
	// Unfinished nodes stay below the real durations whichever way it sorts
	sortUndefined: 'last',
	meta: { align: 'right' }
};

export { durationColumn, getDurationSeconds };
