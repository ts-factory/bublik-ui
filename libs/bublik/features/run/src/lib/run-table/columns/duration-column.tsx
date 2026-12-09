/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: 2024-2026 OKTET LTD */
import { ColumnDef } from '@tanstack/react-table';

import { MergedRun, RunData } from '@/shared/types';
import { formatDurationToHMS, formatSecondsWithMs } from '@/shared/utils';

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

/**
 * A duration as the run table shows it: `00:01:25`, or, with `units` (Settings
 * › Preferences › Run), as the session log does, `1m 25.300s`.
 */
function formatRunDuration(seconds: number, units: boolean): string {
	return units
		? formatSecondsWithMs(seconds)
		: formatDurationToHMS({ seconds });
}

interface GetDurationColumnOptions {
	/** Show durations as the session log does; see `formatRunDuration` */
	durationUnits?: boolean;
}

function getDurationColumn({
	durationUnits = false
}: GetDurationColumnOptions = {}): ColumnDef<RunData | MergedRun> {
	return {
		id: ColumnId.Duration,
		accessorFn: getDurationSeconds,
		header: () => <TableHeader header="DURATION" />,
		cell: ({ getValue }) => {
			const seconds = getValue<number | undefined>();

			if (seconds === undefined) return null;

			return (
				<span className="text-xs whitespace-nowrap" title={`${seconds} s`}>
					{formatRunDuration(seconds, durationUnits)}
				</span>
			);
		},
		// Unfinished nodes stay below the real durations whichever way it sorts
		sortUndefined: 'last',
		meta: { align: 'right' }
	};
}

export { formatRunDuration, getDurationColumn, getDurationSeconds };
export type { GetDurationColumnOptions };
