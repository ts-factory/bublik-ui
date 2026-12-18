/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: 2021-2023 OKTET Labs Ltd. */
import { useCallback, useMemo } from 'react';
import { useSearchParams } from 'react-router-dom';
import { skipToken } from '@reduxjs/toolkit/query';

import { Issue } from '@/shared/types';
import { useGetIssueQuery } from '@/services/bublik-api';
import { useProjectSearch } from '@/bublik/features/projects';
import { BugKeyChip } from '@/bublik/features/result-classification';
import { formatTimeToAPI } from '@/shared/utils';

import { useHistoryQuery } from '../hooks';
import { getLegendItems } from './history-filter-legend.container.utils';
import { HistoryFilterLegend } from './history-filter-legend.component';
import {
	HistoryDateRange,
	HistoryLegendDateRange
} from './history-legend-date-range.component';
import { queryToHistorySearchState } from '../slice/history-slice.utils';

interface IssueLegendValueProps {
	issue: Issue;
}

/** The issue as the history rows show it, rather than its bare id. */
const IssueLegendValue = ({ issue }: IssueLegendValueProps) => {
	return (
		<div className="flex items-center gap-1.5 min-w-0">
			<BugKeyChip
				bugKey={issue.bug_key}
				bugUrl={issue.bug_url}
				issueId={issue.id}
				fallback={`#${issue.id}`}
				closed={issue.state === 'closed'}
				description={issue.title}
				className="max-w-[12rem]"
			/>
			<span className="text-[0.6875rem] leading-[0.875rem] text-text-secondary truncate max-w-[20rem]">
				{issue.title}
			</span>
		</div>
	);
};

export const HistoryFilterLegendContainer = () => {
	const { query } = useHistoryQuery();
	const issueId =
		query.issue && /^\d+$/.test(query.issue) ? Number(query.issue) : null;
	const { projectIds } = useProjectSearch();
	// Until it loads, or if it cannot, the legend falls back to the bare id
	const { currentData: issue } = useGetIssueQuery(
		issueId !== null ? { issueId, projectId: projectIds[0] } : skipToken
	);

	const [, setSearchParams] = useSearchParams();
	const { startDate, finishDate } = useMemo(
		() => queryToHistorySearchState(query),
		[query]
	);

	// Changing the URL changes the query, and with it what the history fetches
	const handleDatesChange = useCallback(
		({ startDate, finishDate }: HistoryDateRange) => {
			setSearchParams(
				(params) => {
					const next = new URLSearchParams(params);
					next.set('startDate', formatTimeToAPI(startDate));
					next.set('finishDate', formatTimeToAPI(finishDate));
					next.set('page', '1');

					return next;
				},
				{ replace: true }
			);
		},
		[setSearchParams]
	);

	const legendItems = useMemo(
		() =>
			getLegendItems(query, {
				issue: issue ? <IssueLegendValue issue={issue} /> : undefined,
				date: (
					<HistoryLegendDateRange
						startDate={startDate}
						finishDate={finishDate}
						onChange={handleDatesChange}
					/>
				)
			}),
		[query, issue, startDate, finishDate, handleDatesChange]
	);

	return <HistoryFilterLegend items={legendItems} />;
};
