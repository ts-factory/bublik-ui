/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: 2026 OKTET LTD */
import { useEffect, useMemo, useState } from 'react';
import { skipToken } from '@reduxjs/toolkit/query';

import {
	useGetRunReportConfigsQuery,
	useGetRunsTablePageQuery
} from '@/services/bublik-api';
import { useDebounce } from '@/shared/hooks';
import {
	ButtonTw,
	Icon,
	Popover,
	PopoverContent,
	PopoverTrigger
} from '@/shared/tailwind-ui';
import { useNavigateWithProject } from '@/bublik/features/projects';

import { getReportUrl } from './run-report-compare-header.component';
import { RunPickerCommand } from './run-report-compare-picker.component';
import {
	getCardColumns,
	getPickerWidth,
	getSuggestedRun,
	getTypedRun,
	getTypedRunStatus,
	isPickerLink,
	isShortLink,
	matchesPickerQuery,
	PickerCurrentRun,
	PickerTyped,
	toPickerRun
} from './run-report-compare-picker.utils';

/** Enough to find the previous run of the same setup among the latest ones. */
const PICKER_RUNS_COUNT = 50;
/** A run ID is checked once it is typed out, not digit by digit. */
const TYPED_RUN_CHECK_DELAY = 250;

/**
 * Where a short link leads. The server answers it with a redirect, so it is
 * followed here; only a link of this Bublik can be.
 */
function useShortLinkTarget(link?: string) {
	const [target, setTarget] = useState<{ link: string; url?: string }>();

	useEffect(() => {
		if (!link) return;

		const controller = new AbortController();

		Promise.resolve()
			.then(() => {
				const url = new URL(link, window.location.origin);
				if (url.origin !== window.location.origin) return undefined;

				return fetch(url, { signal: controller.signal }).then((response) =>
					response.ok ? response.url : undefined
				);
			})
			.catch(() => undefined)
			.then((url) => {
				if (!controller.signal.aborted) setTarget({ link, url });
			});

		return () => controller.abort();
	}, [link]);

	return {
		url: target?.link === link ? target?.url : undefined,
		isResolving: Boolean(link) && target?.link !== link
	};
}

interface TypedRunOptions {
	query: string;
	currentRunId: number;
	/** The config of the open report. */
	configId: number;
	skip: boolean;
}

/**
 * The run the search names by its ID or by a pasted link, and whether the open
 * report can be compared with it: it can when that run has the same report.
 */
function useTypedRun(options: TypedRunOptions): PickerTyped | undefined {
	const { currentRunId, configId, skip } = options;
	const query = options.query.trim();
	const shortLink = !skip && isShortLink(query) ? query : undefined;
	const shortLinkTarget = useShortLinkTarget(shortLink);
	const runId = getTypedRun(
		shortLink ? shortLinkTarget.url ?? '' : query
	)?.runId;
	const checkedRunId = useDebounce(runId, TYPED_RUN_CHECK_DELAY);
	const isOther = checkedRunId !== undefined && checkedRunId !== currentRunId;
	const check = useGetRunReportConfigsQuery(
		isOther && !skip ? checkedRunId : skipToken
	);

	if (shortLinkTarget.isResolving) return { status: 'checking' };
	if (runId === undefined) {
		return isPickerLink(query) ? { status: 'no-run' } : undefined;
	}

	const isMissing =
		check.isError &&
		(check.error as { status?: number } | undefined)?.status === 404;

	return {
		runId,
		status: getTypedRunStatus({
			runId,
			currentRunId,
			configId,
			isChecking: runId !== checkedRunId || check.isFetching,
			isMissing,
			runConfigIds: check.isError
				? undefined
				: check.data?.run_report_configs.map((config) => config.id)
		})
	};
}

interface PickerRunsOptions {
	current: PickerCurrentRun;
	projectId?: number;
	query: string;
	/** The run a pasted link leads to: the search is then for that run. */
	linkedRunId?: number;
	skip: boolean;
}

/** The runs to offer: the suggested one first, then those the search matches. */
function useComparePickerRuns(options: PickerRunsOptions) {
	const { current, projectId, query, linkedRunId, skip } = options;
	const { data, isLoading } = useGetRunsTablePageQuery(
		{
			page: '1',
			pageSize: String(PICKER_RUNS_COUNT + 1),
			projects: projectId === undefined ? undefined : [projectId]
		},
		{ skip }
	);

	const items = useMemo(
		() =>
			(data?.results ?? [])
				.filter((run) => run.id !== current.id)
				.slice(0, PICKER_RUNS_COUNT)
				.map((run) => toPickerRun(run, current)),
		[data, current]
	);
	const isSearching = Boolean(query.trim());
	const suggested = isSearching ? undefined : getSuggestedRun(items, current);
	const runs = items.filter((item) => {
		if (item === suggested) return false;
		if (isPickerLink(query)) return item.run.id === linkedRunId;

		return matchesPickerQuery(item, query);
	});

	return {
		isLoading,
		suggested,
		runs,
		// Of every run offered, so a search does not move the numbers
		columns: getCardColumns(items),
		listedCount: items.length,
		// The open run is one of the runs of its project
		totalCount: Math.max(items.length, (data?.pagination.count ?? 0) - 1)
	};
}

interface RunReportComparePickerContainerProps {
	/** The run whose report is open. */
	current: PickerCurrentRun;
	configId: number;
	projectId?: number;
}

/** Choose the run to compare the open report with. */
function RunReportComparePickerContainer(
	props: RunReportComparePickerContainerProps
) {
	const { current, configId, projectId } = props;
	const [open, setOpen] = useState(false);
	const [query, setQuery] = useState('');
	const navigate = useNavigateWithProject();
	// Offered even when the run is listed: a typed ID and Enter always open
	// exactly that run.
	const typed = useTypedRun({
		query,
		currentRunId: current.id,
		configId,
		skip: !open
	});
	const picker = useComparePickerRuns({
		current,
		projectId,
		query,
		linkedRunId: typed?.runId,
		skip: !open
	});

	function handleOpenChange(next: boolean) {
		setOpen(next);
		if (!next) setQuery('');
	}

	function handlePick(baseRunId: number) {
		handleOpenChange(false);
		navigate(getReportUrl(current.id, configId, baseRunId));
	}

	return (
		<Popover open={open} onOpenChange={handleOpenChange}>
			<PopoverTrigger asChild>
				<ButtonTw
					type="button"
					variant="secondary"
					size="xss"
					state={open ? 'active' : 'default'}
					data-testid="run-report-compare-picker"
				>
					<Icon name="SwapArrows" size={16} className="mr-1.5 rotate-90" />
					Compare
				</ButtonTw>
			</PopoverTrigger>
			<PopoverContent
				portal
				align="end"
				sideOffset={6}
				className="max-w-[calc(100vw-1rem)] rounded-lg bg-bg-elevated shadow-popover"
				style={{ width: getPickerWidth(picker.columns) }}
			>
				<RunPickerCommand
					query={query}
					onQueryChange={setQuery}
					typed={typed}
					suggested={picker.suggested}
					runs={picker.runs}
					columns={picker.columns}
					listedCount={picker.listedCount}
					totalCount={picker.totalCount}
					isLoading={picker.isLoading}
					onPick={handlePick}
				/>
			</PopoverContent>
		</Popover>
	);
}

export { RunReportComparePickerContainer, useComparePickerRuns, useTypedRun };
