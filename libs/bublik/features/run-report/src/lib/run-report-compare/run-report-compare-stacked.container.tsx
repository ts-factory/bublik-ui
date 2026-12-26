/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: 2026 OKTET LTD */
import { RunReportStackedSelected } from '../run-report-stacked/run-report-stacked-selected.component';
import { RunReportCompareStackedChart } from './run-report-compare-stacked-chart.component';
import { useRunReportCompareStacked } from './run-report-compare-stacked.hooks';

/** The floating list of the records picked for the stacked chart. */
function RunReportCompareStackedSelectedContainer() {
	const { selectedRecords, clearIds, removeId, toggleStacked } =
		useRunReportCompareStacked();

	const items = selectedRecords.map(
		({ record, test, argsVals, measurement }) => {
			const block = argsVals.label
				? `${test.label} (${argsVals.label})`
				: test.label;

			return { id: record.id, label: `${block}: ${measurement.label}` };
		}
	);

	return (
		<RunReportStackedSelected
			items={items}
			onResetClick={clearIds}
			onRemoveClick={removeId}
			onOpenClick={() => toggleStacked(true)}
		/>
	);
}

interface RunReportCompareStackedChartContainerProps {
	threshold: number;
}

function RunReportCompareStackedChartContainer(
	props: RunReportCompareStackedChartContainerProps
) {
	const { selectedRecords, isStackedOpen, toggleStacked } =
		useRunReportCompareStacked();

	return (
		<RunReportCompareStackedChart
			records={selectedRecords}
			threshold={props.threshold}
			open={isStackedOpen}
			onOpenChange={toggleStacked}
		/>
	);
}

export {
	RunReportCompareStackedChartContainer,
	RunReportCompareStackedSelectedContainer
};
