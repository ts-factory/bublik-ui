/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: 2026 OKTET LTD */
import { useMemo, useRef } from 'react';
import { skipToken } from '@reduxjs/toolkit/query';
import {
	BooleanParam,
	NumberParam,
	useQueryParam,
	withDefault
} from 'use-query-params';

import {
	useGetRunDetailsQuery,
	useGetRunReportQuery
} from '@/services/bublik-api';
import { BublikEmptyState } from '@/bublik/features/ui-state';

import { RunReportError, RunReportLoading } from '../run-report.component';
import { RunReportCompare } from './run-report-compare.component';
import {
	RunReportCompareStackedChartContainer,
	RunReportCompareStackedSelectedContainer
} from './run-report-compare-stacked.container';
import { ReportCompareStackedProvider } from './run-report-compare-stacked.hooks';
import { buildReportCompare } from './run-report-compare-build.utils';
import { getGainBaseSeries } from './run-report-compare-gain.utils';
import { DEFAULT_COMPARE_THRESHOLD } from './run-report-compare.utils';

const ThresholdParam = withDefault(NumberParam, DEFAULT_COMPARE_THRESHOLD);
const ChangedOnlyParam = withDefault(BooleanParam, false);

interface RunReportCompareContainerProps {
	/** The run the report is opened for: the changes are counted towards it. */
	runId: number;
	configId: number;
	/** The run the changes are counted from. */
	baseRunId: number;
}

function RunReportCompareContainer(props: RunReportCompareContainerProps) {
	const { runId, configId, baseRunId } = props;
	const [threshold, setThreshold] = useQueryParam('threshold', ThresholdParam);
	const [changedOnly, setChangedOnly] = useQueryParam(
		'changed',
		ChangedOnlyParam
	);
	const isSameRun = runId === baseRunId;
	// The comparison is built out of the reports of the two runs: the one of
	// the run the page is opened for is usually loaded already
	const target = useGetRunReportQuery(
		isSameRun ? skipToken : { runId, configId }
	);
	const base = useGetRunReportQuery(
		isSameRun ? skipToken : { runId: baseRunId, configId }
	);
	const built = useMemo(
		() =>
			base.currentData && target.currentData
				? buildReportCompare({
						base: base.currentData,
						target: target.currentData,
						baseRunId,
						targetRunId: runId
				  })
				: undefined,
		[base.currentData, target.currentData, baseRunId, runId]
	);
	// The comparison on screen stays while the report of another run loads
	const shown = useRef(built);
	if (built) shown.current = built;
	const data = built ?? shown.current;

	// A comparison does not say which series the gains are counted against:
	// the tables of the reports do
	const gainBaseByTestId = useMemo(
		() =>
			new Map([
				...getGainBaseSeries(base.currentData?.content ?? []),
				...getGainBaseSeries(target.currentData?.content ?? [])
			]),
		[base.currentData, target.currentData]
	);
	const { data: targetDetails } = useGetRunDetailsQuery(runId);
	const { data: baseDetails } = useGetRunDetailsQuery(baseRunId);
	const error = target.error ?? base.error;

	if (isSameRun) {
		return (
			<BublikEmptyState
				title="Nothing to compare"
				description="A run cannot be compared with itself"
			/>
		);
	}

	if (error) return <RunReportError error={error} />;

	if (!data) return <RunReportLoading />;

	const appliedThreshold =
		threshold > 0 ? threshold : DEFAULT_COMPARE_THRESHOLD;

	return (
		<ReportCompareStackedProvider content={data.content}>
			<div data-testid="run-report-compare-page">
				<RunReportCompare
					report={data}
					configId={configId}
					baseDetails={baseDetails}
					targetDetails={targetDetails}
					threshold={appliedThreshold}
					onThresholdChange={(value) => setThreshold(value, 'replaceIn')}
					changedOnly={changedOnly}
					onChangedOnlyChange={(value) => setChangedOnly(value, 'replaceIn')}
					gainBaseByTestId={gainBaseByTestId}
				/>
			</div>
			<RunReportCompareStackedSelectedContainer />
			<RunReportCompareStackedChartContainer threshold={appliedThreshold} />
		</ReportCompareStackedProvider>
	);
}

export { RunReportCompareContainer };
