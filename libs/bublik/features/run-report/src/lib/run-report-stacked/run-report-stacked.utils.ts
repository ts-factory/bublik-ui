/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: 2026 OKTET LTD */
import { DatasetOption } from '@/shared/charts';
import { ReportChart, ReportSeries } from '@/shared/types';

/**
 * Builds the dataset rows of one series of the stacked chart. An undefined
 * (null) value stays null, which ECharts draws as a missing point rather
 * than a zero, though its types leave null out.
 */
function getStackedDatasetSource(
	chart: Pick<ReportChart, 'axis_x' | 'axis_y'>,
	series: ReportSeries
): DatasetOption['source'] {
	return series.points.map((point) => ({
		[chart.axis_x.key]: Number(point.x_value),
		[chart.axis_y.key]: point.y_value === null ? null : Number(point.y_value),
		iteration_id: point.metadata?.iteration_id ?? 0,
		result_id: point.metadata?.result_id ?? 0
	})) as DatasetOption['source'];
}

/** Formats a value for the stacked chart tooltip; an undefined one is N/A */
function formatStackedTooltipValue(value: unknown): unknown {
	if (typeof value === 'number') {
		return value.toLocaleString(undefined, { maximumFractionDigits: 2 });
	}

	return value ?? 'N/A';
}

export { formatStackedTooltipValue, getStackedDatasetSource };
