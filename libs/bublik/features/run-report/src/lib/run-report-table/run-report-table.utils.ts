/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: 2026 OKTET LTD */
import { ReportPoint } from '@/shared/types';

/**
 * Returns the value of a table cell, undefined if the series has no point
 * there. To align the series, the backend fills the points a series lacks
 * with a null value and no metadata. The undefined value of a measured point
 * is null too, but comes with the metadata of its result.
 */
function getPointValue(
	point?: ReportPoint
): ReportPoint['y_value'] | undefined {
	if (!point) return undefined;

	if (point.y_value === null && !point.metadata) return undefined;

	return point.y_value;
}

/**
 * Formats a report table value. A missing point is shown as a dash and an
 * undefined value (null) as N/A. A value that is not a number, such as the
 * N/A gain against a zero or undefined base value, is shown as is.
 */
function formatValue(
	value: string | number | null | undefined,
	seriesName?: string,
	formatters?: Record<string, string>
): string {
	if (value === undefined) return '–';

	if (value === null) return 'N/A';

	if (typeof value === 'string' && !isNumeric(value)) return value;

	const formatter = seriesName ? formatters?.[seriesName] ?? '' : '';

	return `${Number(value)}${formatter}`;
}

function isNumeric(value: string) {
	return value.trim() !== '' && Number.isFinite(Number(value));
}

export { formatValue, getPointValue };
