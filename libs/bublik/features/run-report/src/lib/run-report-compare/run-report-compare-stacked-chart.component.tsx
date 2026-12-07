/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: 2026 OKTET LTD */
import { useMemo, useState } from 'react';

import { Plot } from '@/shared/charts';
import { useMeasure } from '@/shared/hooks';
import {
	CardHeader,
	DrawerContent,
	DrawerRoot,
	SegmentedTabs
} from '@/shared/tailwind-ui';

import { RunLineLegend } from './run-report-compare-chart.component';
import { CompareChartMode } from './run-report-compare-chart.utils';
import {
	CompareStackedRecord,
	resolveCompareStackedOptions
} from './run-report-compare-stacked.utils';

interface RunReportCompareStackedChartProps {
	records: CompareStackedRecord[];
	threshold: number;
	open: boolean;
	onOpenChange: (open: boolean) => void;
}

/** The selected records of a comparison in one chart. */
function RunReportCompareStackedChart(
	props: RunReportCompareStackedChartProps
) {
	const { records, threshold, open, onOpenChange } = props;
	const [mode, setMode] = useState<CompareChartMode>('values');
	const [plotContainerRef, { width, height }] = useMeasure<HTMLDivElement>();

	const options = useMemo(
		() =>
			resolveCompareStackedOptions({
				records,
				mode,
				threshold,
				containerWidth: width,
				containerHeight: height
			}),
		[height, mode, records, threshold, width]
	);

	if (!records.length) return null;

	return (
		<DrawerRoot open={open} onOpenChange={onOpenChange}>
			<DrawerContent
				data-testid="run-report-stacked-drawer"
				className="flex w-[80vw] flex-col overflow-hidden bg-bg-elevated shadow-popover"
			>
				<CardHeader label="Stacked Chart">
					<div className="flex items-center gap-4">
						{mode === 'values' ? <RunLineLegend /> : null}
						<SegmentedTabs
							aria-label="What the chart shows"
							variant="subtle"
							value={mode}
							onChange={setMode}
							items={[
								{
									value: 'values',
									label: 'Values',
									tooltip: 'The values of both runs'
								},
								{
									value: 'delta',
									label: 'Change, %',
									tooltip: 'The change from the base run to the target one'
								}
							]}
						/>
					</div>
				</CardHeader>
				<div className="flex-1 p-1">
					<div ref={plotContainerRef} className="h-full w-full">
						<Plot
							// The two modes do not share series: start each from scratch
							key={mode}
							options={options}
							style={{ height: '100%', width: '100%' }}
						/>
					</div>
				</div>
			</DrawerContent>
		</DrawerRoot>
	);
}

export { RunReportCompareStackedChart };
