/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: 2026 OKTET LTD */
import { RefObject, useEffect, useState } from 'react';
import ReactEChartsCore from 'echarts-for-react/lib/core';

import {
	createReportHoverLink,
	ReportHoverLink,
	ReportHoverPoint,
	scrollTableCellIntoView
} from './run-report-hover-link.utils';

/** One link per record: its chart and its table point at each other. */
function useReportHoverLink(): ReportHoverLink {
	const [link] = useState(createReportHoverLink);

	return link;
}

/**
 * The point the chart of the record points at, for its table to highlight.
 * The table is scrolled so that the highlighted cell is in sight.
 */
function useChartHoverPoint(
	link: ReportHoverLink | undefined,
	tableRef: RefObject<HTMLTableElement>
): ReportHoverPoint | null {
	const [point, setPoint] = useState<ReportHoverPoint | null>(null);

	useEffect(() => {
		if (!link) return;

		const unsubscribe = link.subscribe('chart', setPoint);

		return () => {
			unsubscribe();
			setPoint(null);
		};
	}, [link]);

	useEffect(() => {
		if (!point) return;

		const cell =
			tableRef.current?.querySelector<HTMLElement>('[data-hover="point"]') ??
			tableRef.current?.querySelector<HTMLElement>('[data-hover="row"]');

		if (cell) scrollTableCellIntoView(cell);
	}, [point, tableRef]);

	return point;
}

/** Where ECharts has a point: `seriesIndex` lists every series drawing it. */
interface ChartPointIndexes {
	seriesIndex: number[];
	dataIndex: number;
	/** The series the tooltip is shown at. */
	tooltipSeriesIndex: number;
}

interface UseChartHoverLinkConfig {
	link?: ReportHoverLink;
	chartRef: RefObject<ReactEChartsCore>;
	/** The point a series of the chart has at a data index. */
	getPoint: (seriesIndex: number, dataIndex: number) => ReportHoverPoint | null;
	/** Where the chart has a point; `null` when it does not have it. */
	getIndexes: (point: ReportHoverPoint) => ChartPointIndexes | null;
}

interface SeriesEvent {
	componentType?: string;
	seriesIndex?: number;
	dataIndex?: number;
}

/** The first point at the axis pointer; neither index when it is hidden. */
interface AxisPointerEvent {
	seriesIndex?: number;
	dataIndex?: number;
}

/**
 * Links a chart to the table of its record: the chart reports the point the
 * pointer is at, and shows the point the table points at.
 */
function useChartHoverLink(config: UseChartHoverLinkConfig): void {
	const { link, chartRef, getPoint, getIndexes } = config;

	useEffect(() => {
		const instance = chartRef.current?.getEchartsInstance();
		if (!link || !instance || instance.isDisposed()) return;

		// The x value the axis pointer is at, and the point under the pointer
		let axisX: string | null = null;
		let overPoint: ReportHoverPoint | null = null;
		// What the table points at. Showing it moves the axis pointer, which
		// must not come back to the table as a move of the pointer on the chart.
		let shown: ChartPointIndexes | null = null;
		let isTablePointing = false;

		const report = () => {
			if (isTablePointing) return;

			link.emit('chart', overPoint ?? (axisX === null ? null : { x: axisX }));
		};

		const handleAxisPointer = (event: unknown) => {
			const { seriesIndex, dataIndex } = event as AxisPointerEvent;

			axisX =
				seriesIndex === undefined || dataIndex === undefined
					? null
					: getPoint(seriesIndex, dataIndex)?.x ?? null;
			report();
		};

		const handleMouseOver = (event: unknown) => {
			const { componentType, seriesIndex, dataIndex } = event as SeriesEvent;
			if (componentType !== 'series') return;
			if (seriesIndex === undefined || dataIndex === undefined) return;

			overPoint = getPoint(seriesIndex, dataIndex);
			report();
		};

		const handleMouseOut = () => {
			overPoint = null;
			report();
		};

		const handleGlobalOut = () => {
			axisX = null;
			overPoint = null;
			report();
		};

		const unsubscribe = link.subscribe('table', (point) => {
			if (instance.isDisposed()) return;

			if (shown) {
				instance.dispatchAction({
					type: 'downplay',
					seriesIndex: shown.seriesIndex,
					dataIndex: shown.dataIndex
				});
			}

			shown = point ? getIndexes(point) : null;
			isTablePointing = Boolean(point);

			if (!shown) {
				instance.dispatchAction({ type: 'hideTip' });
				return;
			}

			link.emit('chart', null);
			if (point?.series !== undefined) {
				instance.dispatchAction({
					type: 'highlight',
					seriesIndex: shown.seriesIndex,
					dataIndex: shown.dataIndex
				});
			}
			instance.dispatchAction({
				type: 'showTip',
				seriesIndex: shown.tooltipSeriesIndex,
				dataIndex: shown.dataIndex
			});
		});

		instance.on('updateAxisPointer', handleAxisPointer);
		instance.on('mouseover', handleMouseOver);
		instance.on('mouseout', handleMouseOut);
		instance.getZr().on('globalout', handleGlobalOut);

		return () => {
			unsubscribe();
			link.emit('chart', null);
			if (instance.isDisposed()) return;

			instance.off('updateAxisPointer', handleAxisPointer);
			instance.off('mouseover', handleMouseOver);
			instance.off('mouseout', handleMouseOut);
			instance.getZr().off('globalout', handleGlobalOut);
		};
	}, [chartRef, getIndexes, getPoint, link]);
}

export { useChartHoverLink, useChartHoverPoint, useReportHoverLink };
export type { ChartPointIndexes };
