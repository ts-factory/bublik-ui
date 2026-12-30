/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: 2024 OKTET LTD */
import { useEffect } from 'react';
import { skipToken } from '@reduxjs/toolkit/query';
import { useParams, useSearchParams, useLocation } from 'react-router-dom';
import { NumberParam, useQueryParam } from 'use-query-params';

import { analyticsEventNames, trackEvent } from '@/bublik/features/analytics';
import { useRunSidebarState } from '@/bublik/features/run';
import {
	ReportStackedContextProvider,
	RunReportCompareContainer,
	RunReportContainer,
	RunReportStackedSelectedContainer,
	RunReportStackedChartContainer
} from '@/bublik/features/run-report';
import { formatTimeToDot } from '@/shared/utils';
import { useGetRunDetailsQuery } from '@/services/bublik-api';

import { useTabTitleWithPrefix } from '@/bublik/features/projects';
import { BublikEmptyState } from '@/bublik/features/ui-state';

function RunReportPage() {
	const [searchParams] = useSearchParams();
	const { runId } = useParams<{ runId: string }>();
	const location = useLocation();
	const configId = searchParams.get('config');
	// With a base run the page shows what changed from it to this run
	const [baseRunId] = useQueryParam('base', NumberParam);
	const { setLastVisited } = useRunSidebarState();
	useRunReportPageName({ runId: runId ? Number(runId) : undefined });

	useEffect(() => {
		if (!runId || !configId) {
			return;
		}

		trackEvent(analyticsEventNames.runReportOpen, {
			hasRunId: Boolean(runId),
			hasConfigId: Boolean(configId)
		});
	}, [configId, runId]);

	useEffect(() => {
		if (runId && configId) {
			setLastVisited('report', location.pathname + location.search, runId);
		}
	}, [runId, configId, location.pathname, location.search, setLastVisited]);

	if (!configId) {
		return (
			<BublikEmptyState title="No data" description="Config ID is missing" />
		);
	}

	if (!runId) {
		return <BublikEmptyState title="No data" description="Run ID is missing" />;
	}

	if (typeof baseRunId === 'number') {
		return (
			<div className="flex flex-col gap-1 p-2">
				<RunReportCompareContainer
					runId={Number(runId)}
					configId={Number(configId)}
					baseRunId={baseRunId}
				/>
			</div>
		);
	}

	return (
		<div className="flex flex-col gap-1 p-2">
			<ReportStackedContextProvider
				runId={Number(runId)}
				configId={Number(configId)}
			>
				<RunReportContainer runId={Number(runId)} configId={Number(configId)} />
				<RunReportStackedSelectedContainer />
				<RunReportStackedChartContainer />
			</ReportStackedContextProvider>
		</div>
	);
}

interface UseRunReportPageNameConfig {
	runId?: number;
}

function useRunReportPageName({ runId }: UseRunReportPageNameConfig) {
	const { data: details } = useGetRunDetailsQuery(runId ?? skipToken);

	let title = 'Report - Bublik';

	if (runId && details) {
		const { main_package: name, start } = details;
		const formattedTime = formatTimeToDot(start);
		title = `${name} | ${formattedTime} | ${runId} | Report - Bublik`;
	}

	useTabTitleWithPrefix(title);
}

export { RunReportPage };
