/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: 2026 OKTET LTD */
import {
	ReactNode,
	useCallback,
	useEffect,
	useMemo,
	useRef,
	useState
} from 'react';
import ReactEChartsCore from 'echarts-for-react/lib/core';
import { toast } from 'sonner';

import { Plot } from '@/shared/charts';
import type { ReportCompareRecordBlock } from '@/shared/types';
import { SegmentedTabs } from '@/shared/tailwind-ui';

import {
	ReportHoverLink,
	ReportHoverPoint,
	useChartHoverLink
} from '../run-report-hover-link';
import { ParamsSchema } from '../run-report-chart/run-report-chart.utils';
import {
	CompareChartMode,
	CompareChartResult,
	getCompareChartIndexes,
	getCompareChartPoint,
	getCompareChartResult,
	resolveCompareChartOptions
} from './run-report-compare-chart.utils';

interface RunReportCompareChartProps {
	record: ReportCompareRecordBlock;
	threshold: number;
	/** Open the result a point of the chart was measured in. */
	onValueClick?: (side: CompareChartResult['side'], resultId: number) => void;
	/** Shown at the end of the chart's controls. */
	toolbar?: ReactNode;
	/** Links the chart to the table of the record. */
	hoverLink?: ReportHoverLink;
}

function RunReportCompareChart(props: RunReportCompareChartProps) {
	const { record, threshold, toolbar, hoverLink, onValueClick } = props;
	const [mode, setMode] = useState<CompareChartMode>('values');
	const chartRef = useRef<ReactEChartsCore>(null);

	const getPoint = useCallback(
		(seriesIndex: number, dataIndex: number) =>
			getCompareChartPoint(record, mode, seriesIndex, dataIndex),
		[mode, record]
	);
	const getIndexes = useCallback(
		(point: ReportHoverPoint) => getCompareChartIndexes(record, mode, point),
		[mode, record]
	);
	useChartHoverLink({ link: hoverLink, chartRef, getPoint, getIndexes });

	useEffect(() => {
		const instance = chartRef.current?.getEchartsInstance();
		if (!instance || instance.isDisposed() || !onValueClick) return;

		function handleClick(rawParams: unknown) {
			const params = ParamsSchema.safeParse(rawParams);
			if (!params.success) return;

			const { seriesIndex, dataIndex } = params.data;
			const result = getCompareChartResult(
				record,
				mode,
				seriesIndex,
				dataIndex
			);

			if (!result) {
				toast.error('No result id found in metadata for point!');
				return;
			}

			onValueClick?.(result.side, result.resultId);
		}

		instance.on('click', handleClick);
		return () => {
			if (instance.isDisposed()) return;

			instance.off('click', handleClick);
		};
	}, [mode, onValueClick, record]);

	const options = useMemo(
		() => resolveCompareChartOptions({ record, mode, threshold }),
		[mode, record, threshold]
	);

	return (
		<div
			className="flex h-full w-full flex-col gap-1 px-2 pb-2 pt-2"
			data-testid="run-report-compare-chart"
		>
			<div className="flex items-center justify-between gap-2">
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
				<div className="flex items-center gap-3">
					{mode === 'values' ? <RunLineLegend /> : null}
					{toolbar}
				</div>
			</div>
			<div className="min-h-0 flex-1">
				<Plot ref={chartRef} options={options} style={{ height: '100%' }} />
			</div>
		</div>
	);
}

/** A series keeps its colour in both runs: the line style tells them apart. */
function RunLineLegend() {
	return (
		<div className="flex items-center gap-3 text-[0.6875rem] font-medium leading-[0.875rem] text-text-menu">
			<span className="flex items-center gap-1.5">
				<svg width="22" height="6" aria-hidden="true">
					<line
						x1="0"
						y1="3"
						x2="22"
						y2="3"
						stroke="currentColor"
						strokeWidth="1.5"
						strokeDasharray="4 3"
					/>
				</svg>
				base
			</span>
			<span className="flex items-center gap-1.5">
				<svg width="22" height="6" aria-hidden="true">
					<line
						x1="0"
						y1="3"
						x2="22"
						y2="3"
						stroke="currentColor"
						strokeWidth="2"
					/>
				</svg>
				target
			</span>
		</div>
	);
}

export { RunReportCompareChart, RunLineLegend };
