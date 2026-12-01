/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: 2021-2023 OKTET Labs Ltd. */
import { ColumnDef, Row } from '@tanstack/react-table';

import {
	DashboardAPIResponse,
	DashboardCellArray,
	DashboardCellData,
	DashboardData,
	RUN_STATUS
} from '@/shared/types';
import {
	BadgeVariants,
	badgeSelectedStyles,
	badgeVariantStyles
} from '@/shared/tailwind-ui';

import { getColorFromContext } from '../utils';

export const isRowError = (row: Row<DashboardData>) => {
	return row.original.context.conclusion === RUN_STATUS.Error;
};

export const getColumnWidth = (
	rows: DashboardData[],
	accessor: string,
	headerText: string
) => {
	const MAX_WIDTH = 400;
	const MAGIC_SPACING = 14;

	const maxLengthInColumn = getMaxLengthInColumn(rows, accessor);
	const maxLength = Math.max(maxLengthInColumn, headerText.length);

	return Math.min(MAX_WIDTH, maxLength * MAGIC_SPACING + 128);
};

/**
 * Grid tracks for the data columns, keyed by column key.
 *
 * Every column is an `fr` track weighted by the length of its longest value,
 * so leftover width is shared in proportion to the content, as the flex
 * layout did, and a sparse day does not hand it all to one column. The
 * weights have no fixed base (unlike `getColumnWidth`): short columns are
 * light, so on a narrow row they stay near their content and the long text
 * columns keep as much as possible. The columns differ in how far they may
 * shrink: numbers and short text stop at their content width (`min-content`,
 * so a header's sort arrow may give way but a number never truncates); long
 * text columns truncate, but keep room for their first characters, so a
 * deficit lands on the longest column first and a short name next to a long
 * configuration stays readable.
 */
export const getColumnTracks = (
	rows: DashboardData[],
	headers: DashboardAPIResponse['header']
) => {
	// Text this long may truncate; anything shorter is kept whole.
	const TRUNCATE_MIN_LENGTH = 11;
	const MAX_WEIGHT = 30;
	// About ten characters at the cell's font plus the cell's padding, and
	// the badge's padding where the column has badges. The percentages keep
	// a few such floors from overflowing a very narrow row.
	const TEXT_FLOOR = 'min(4.25rem, 14%)';
	const BADGE_FLOOR = 'min(5.25rem, 17%)';

	const columns = headers.map(({ key, name }) => {
		const isNumeric = isNumericColumn(rows, key);
		const maxLength = getMaxLengthInColumn(rows, key);

		return {
			key,
			isNumeric,
			weight: Math.min(MAX_WEIGHT, Math.max(maxLength, name.length)),
			truncates: !isNumeric && maxLength >= TRUNCATE_MIN_LENGTH,
			floor: columnHasBadges(rows, key) ? BADGE_FLOOR : TEXT_FLOOR
		};
	});

	return new Map(
		columns.map(({ key, weight, truncates, isNumeric, floor }) => {
			const track = truncates
				? `minmax(${floor}, ${weight}fr)`
				: `minmax(min-content, ${weight}fr)`;

			return [key, { track, shrinks: truncates || !isNumeric }];
		})
	);
};

export const getMaxLengthInColumn = (
	rows: DashboardData[],
	accessor: string
) => {
	return rows.reduce((acc, curr) => {
		const data = curr.row_cells[accessor];

		if (Array.isArray(data)) {
			return Math.max(acc, getCellStrFromArray(data).length);
		}

		const length = data?.value?.toString()?.length ?? 0;

		return Math.max(acc, length);
	}, 0);
};

const NUMERIC_VALUE = /^-?\d+([.,]\d+)?%?$/;

/**
 * A column whose every present value is a number (optionally with a `%`
 * suffix) is right-aligned so the digits line up.
 */
export const isNumericColumn = (rows: DashboardData[], accessor: string) => {
	let seen = false;

	for (const row of rows) {
		const cell = row.row_cells[accessor];

		if (Array.isArray(cell)) return false;

		const value = cell?.value;

		if (value === undefined || value === null || value === '') continue;

		if (!NUMERIC_VALUE.test(String(value).trim())) return false;

		seen = true;
	}

	return seen;
};

/** Link cells render as padded badges; the column's header follows them. */
export const columnHasBadges = (rows: DashboardData[], accessor: string) => {
	return rows.some((row) => {
		const cell = row.row_cells[accessor];

		return !Array.isArray(cell) && Boolean(cell?.payload);
	});
};

export const getGridTemplateColumns = (columns: ColumnDef<DashboardData>[]) => {
	return columns
		.map((column) => column.meta?.width ?? 'minmax(0, 1fr)')
		.join(' ');
};

export const getCellStrFromArray = (arr: DashboardCellArray[]) => {
	return arr
		.map((data) => data.value)
		.filter((str) => str)
		.join(', ');
};

/**
 * The description the API sends in `payload` for a column whose config sets
 * `payload: go_run_failed`. The cells carry the same link as `go_run`, so
 * this is the only thing that tells the NOK column apart.
 */
const GO_RUN_FAILED_DESCRIPTION = 'Go to Run (Preview NOK)';

/**
 * NOK badges are amber by default, the colour of the stripe a DONE row with
 * NOKs has: a count to look at, not an error. With the red NOK preference
 * (Settings → Preferences → Dashboard) they take the fill of the run page's
 * unexpected columns instead. A run with no unexpected results has nothing to
 * flag, so its 0 has no fill and no outline: plain text, set where a badge's
 * text would be.
 *
 * An error row has the same fill as the red badge, so there the red badge is
 * solid red under white ink, as the run page's unexpected badges are when
 * selected. The amber badge stays amber on every row.
 */
const NOK_BADGE_CLASS = {
	ok: 'bg-transparent',
	amber: 'bg-badge-4',
	nok: badgeVariantStyles({ variant: BadgeVariants.UnexpectedActive }),
	nokOnErrorRow: badgeSelectedStyles({
		variant: BadgeVariants.UnexpectedActive
	})
} as const;

/** The washes of the automatic palette: `bg-badge-0` to `bg-badge-18`. */
const BADGE_WASHES = Array.from({ length: 19 }, (_, index) => index);

/** The red ones among them; 12 and 13 are the very fills of a red NOK badge. */
const RED_BADGE_WASHES = [5, 12, 13, 15];

/** The amber NOK badge's wash, and 14, the same hue deeper. */
const AMBER_BADGE_WASHES = [4, 14];

/**
 * The washes left for the other columns of a table with a NOK column: no
 * column shares the NOK column's colour. Red stays out either way.
 */
const getWashesBesideNok = (redNok: boolean) => {
	const taken = new Set(
		redNok ? RED_BADGE_WASHES : [...RED_BADGE_WASHES, ...AMBER_BADGE_WASHES]
	);

	return BADGE_WASHES.filter((wash) => !taken.has(wash));
};

export interface ColorMapOptions {
	/** Colour NOK counts red, as the run page does (a user preference). */
	redNok?: boolean;
}

/**
 * Badge colour per column, keyed by column key.
 *
 * Columns are coloured in header order, counting only those that carry a
 * badge in at least one row, so two tables of the same day (or two days
 * with the same columns) agree. Picking a single row for this went wrong
 * when a column, like Test Suite, has a badge only in some rows: the other
 * columns' indices shifted by one depending on the row. A column whose
 * cells carry a context takes the context colour instead, and the
 * `go_run_failed` (NOK) column is amber (or red), but plain where its count
 * is 0. Both still take their index, so the columns after them keep their
 * colours.
 *
 * The NOK column's colour is what it says, so a table with that column
 * leaves it, its look-alike and the red washes out for its other columns.
 */
export const createColorMap = (
	rows: DashboardAPIResponse['rows'],
	headers: DashboardAPIResponse['header'],
	payload: DashboardAPIResponse['payload'] = {},
	{ redNok = false }: ColorMapOptions = {}
) => {
	const colorMap = new Map<string, string>();
	const nokKeys = new Set<string>();

	const getColorByKey = (key: string) => colorMap.get(key);

	/**
	 * A NOK of 0: nothing went wrong in the run, so the cell is neither
	 * coloured nor a link to it.
	 */
	const isNokZero = (key: string, value: unknown) =>
		nokKeys.has(key) && String(value).trim() !== '' && Number(value) === 0;

	/** The colour of one cell: its column's, or for a NOK of 0 none. */
	const getCellColor = (key: string, value: unknown, onErrorRow = false) => {
		if (!nokKeys.has(key)) return getColorByKey(key);
		if (isNokZero(key, value)) return NOK_BADGE_CLASS.ok;
		if (!redNok) return NOK_BADGE_CLASS.amber;

		return onErrorRow ? NOK_BADGE_CLASS.nokOnErrorRow : NOK_BADGE_CLASS.nok;
	};

	const badgeColumns = headers.flatMap(({ key }) => {
		const badges = rows
			.map((row) => row.row_cells[key])
			.filter(
				(cell): cell is DashboardCellData =>
					!!cell && !Array.isArray(cell) && !!cell.payload
			);

		if (!badges.length) return [];

		const context = badges.find((cell) => cell.context)?.context;
		const isNokColumn =
			!context && payload[key]?.trim() === GO_RUN_FAILED_DESCRIPTION;

		return [{ key, context, isNokColumn }];
	});

	const washes = badgeColumns.some((column) => column.isNokColumn)
		? getWashesBesideNok(redNok)
		: BADGE_WASHES;

	badgeColumns.forEach(({ key, context, isNokColumn }, badgeIndex) => {
		if (isNokColumn) nokKeys.add(key);

		colorMap.set(
			key,
			context
				? getColorFromContext(context)
				: isNokColumn
				? redNok
					? NOK_BADGE_CLASS.nok
					: NOK_BADGE_CLASS.amber
				: `bg-badge-${washes[badgeIndex % washes.length]}`
		);
	});

	return { getColorByKey, getCellColor, isNokZero };
};
