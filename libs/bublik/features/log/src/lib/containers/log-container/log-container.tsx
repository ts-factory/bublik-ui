/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: 2021-2023 OKTET Labs Ltd. */
import { useMemo } from 'react';
import { skipToken } from '@reduxjs/toolkit/query';

import { analyticsEventNames, trackEvent } from '@/bublik/features/analytics';
import {
	useGetLogJsonQuery,
	useGetLogUrlByResultIdQuery,
	useGetRunDetailsQuery,
	useGetTreeByRunIdQuery,
	useLiveRunPolling
} from '@/services/bublik-api';
import {
	LogTableContext,
	LogTableContextProvider,
	LogMetaContextProvider,
	SessionLoading,
	SessionRoot
} from '@/bublik/features/session-log';
import { cn } from '@/shared/tailwind-ui';
import { BublikEmptyState, BublikErrorState } from '@/bublik/features/ui-state';
import {
	getTreeStatus,
	RunningRunLog,
	useRunningRunLog
} from '@/bublik/features/live-log';

import { useAllPagesMemory, useIsLogLegacy, useLogPage } from '../../hooks';

const highlightRow = (el: HTMLElement) => {
	el.classList.add('animate-highlight-row');
	el.addEventListener(
		'animationend',
		() => el.classList.remove('animate-highlight-row'),
		{ once: true }
	);
};

export interface LogFrameErrorProps {
	error: unknown;
}

export const LogFrameError = ({ error = {} }: LogFrameErrorProps) => {
	return <BublikErrorState error={error} iconSize={48} />;
};

export const LogFrameEmpty = () => {
	return (
		<BublikEmptyState
			title="No log found"
			description="No log data is available for selected result"
		/>
	);
};

export function LogPickerContainer() {
	const { isLegacyLog } = useIsLogLegacy();
	const {
		isShowingRunLog,
		focusId,
		runId,
		lineNumber,
		setLineNumber,
		page,
		setPage
	} = useLogPage();
	const { data: details } = useGetRunDetailsQuery(runId ?? skipToken);
	const { data: treeData } = useGetTreeByRunIdQuery(runId ?? skipToken);
	const { isRemembered, remember, forget } = useAllPagesMemory();
	const focusedNode = focusId ? treeData?.tree[focusId] : undefined;
	const allPagesIdentity =
		details && focusedNode?.path
			? {
					projectId: details.project_id,
					runId: details.id,
					path: focusedNode.path
			  }
			: null;
	const effectivePage =
		page ?? (allPagesIdentity && isRemembered(allPagesIdentity) ? '0' : null);

	if (!runId) {
		return <BublikEmptyState title="No data" description="Run ID is missing" />;
	}

	const handlePageClick = (_: string, page: number) => {
		trackEvent(analyticsEventNames.logPageChange, {
			page
		});

		if (allPagesIdentity) {
			if (page === 0) {
				remember(allPagesIdentity);
			} else {
				forget(allPagesIdentity);
			}
		}

		setPage(page);
	};

	const handleLineNumberClick = (id: string, clickNumber: number) => {
		const clickedId = `${id}_${clickNumber}`;
		const el = document.getElementById(clickedId);

		if (el) highlightRow(el);
		if (clickedId === lineNumber) return;

		trackEvent(analyticsEventNames.logLineBookmark, {
			action: 'save_line'
		});

		setLineNumber(clickedId);
	};

	const handleLogTableMount: LogTableContext['onLogTableMount'] = (
		_id,
		table
	) => {
		if (!lineNumber) return;

		// 1. Expand parent rows before we can scroll to row
		const row = table.getRowModel().rowsById[lineNumber];

		if (!row) return console.log('No row found with id', lineNumber);

		const parentRowsIds = row
			.getParentRows()
			.filter((row) => Array.isArray(row.original.children))
			.map((row) => row.id);

		parentRowsIds.forEach((rowId) => table.getRow(rowId).toggleExpanded(true));

		setTimeout(() => {
			const el = document.getElementById(lineNumber);

			if (!el) return;

			highlightRow(el);

			el.scrollIntoView({ block: 'start', inline: 'start' });
		}, 0);
	};

	return !isLegacyLog ? (
		<LogTableContextProvider
			onLineNumberClick={handleLineNumberClick}
			onLogTableMount={handleLogTableMount}
			onPageClick={handlePageClick}
		>
			<JsonLog
				runId={runId}
				focusId={focusId}
				page={effectivePage}
				isShowingRunLog={isShowingRunLog}
			/>
		</LogTableContextProvider>
	) : (
		<HtmlLog
			runId={runId}
			focusId={focusId}
			isShowingRunLog={isShowingRunLog}
		/>
	);
}

export interface HtmlLogProps {
	runId: string;
	focusId?: string | number | null;
	isShowingRunLog: boolean;
}

const HtmlLog = (props: HtmlLogProps) => {
	const { runId, focusId, isShowingRunLog } = props;

	const idToLoad =
		isShowingRunLog && runId
			? parseInt(runId)
			: focusId
			? parseInt(focusId.toString())
			: undefined;

	const { data, error, isLoading } = useGetLogUrlByResultIdQuery(
		idToLoad ?? skipToken
	);

	if (isLoading) return null;

	if (error) return <LogFrameError error={error} />;

	if (!data) return null;

	return (
		<iframe
			title="log"
			src={data.url}
			className="w-full h-full pl-2 border-none rounded-b-md"
		/>
	);
};

export interface JsonLogProps {
	runId: string;
	focusId?: string | number | null;
	page?: string | number | null;
	isShowingRunLog?: boolean;
}

const JsonLog = (props: JsonLogProps) => {
	const { runId, focusId, isShowingRunLog, page } = props;
	const resultId = isShowingRunLog || !focusId ? null : Number(focusId);
	// The tree is refetched while the run goes on, shown or not: it tells when
	// the test ends.
	const {
		node,
		tree,
		refetch: refetchTree
	} = useGetTreeByRunIdQuery(runId, {
		...useLiveRunPolling(runId),
		selectFromResult: ({ data, isError, isSuccess }) => ({
			node: resultId === null ? undefined : data?.tree[String(resultId)],
			tree: getTreeStatus({ hasData: Boolean(data), isError, isSuccess })
		})
	});
	// While the run is going, the running test is read live, not as a page.
	const running = useRunningRunLog({ runId, resultId, node, tree });

	const idToFetch = !running.fetchPage
		? skipToken
		: isShowingRunLog
		? { id: runId }
		: focusId
		? page
			? { id: focusId, page }
			: { id: focusId }
		: skipToken;

	const { data, isLoading, isFetching, error, refetch, fulfilledTimeStamp } =
		useGetLogJsonQuery(
			idToFetch,
			// A page kept from earlier in a live run may be of a test then running.
			{ refetchOnMountOrArgChange: running.isLive }
		);
	// When the page was asked for: one read before may be of the test while it
	// ran, and is read again, though not from the first render on.
	const askedFor = idToFetch === skipToken ? null : JSON.stringify(idToFetch);
	const askedAt = useMemo(
		() => (askedFor === null ? null : Date.now()),
		[askedFor]
	);
	const {
		data: details,
		isLoading: detailsLoading,
		error: detailsError
	} = useGetRunDetailsQuery(runId ?? skipToken);

	if (detailsLoading || running.isResolving) {
		return <SessionLoading />;
	}

	const logPage =
		data && details ? (
			<div
				key={`${runId}_${focusId}_${page}_${isFetching}`}
				className={cn(isFetching && 'opacity-40 pointer-events-none', 'p-4')}
			>
				<LogMetaContextProvider runDetails={details}>
					<SessionRoot root={data} />
				</LogMetaContextProvider>
			</div>
		) : null;

	if (running.isLive) {
		// A page kept from earlier, read again: it may be of the test while it
		// ran, so it is not shown until the new one is in.
		const isStale =
			Boolean(data) &&
			(isFetching || (askedAt !== null && (fulfilledTimeStamp ?? 0) < askedAt));

		return (
			<RunningRunLog
				runId={runId}
				resultId={resultId}
				state={running}
				// The tree tells what runs now: the marks of the running test
				// and the log that follows it move on without the wait.
				onRunMovedOn={refetchTree}
				page={{
					hasData: Boolean(logPage) && !error && !isStale,
					isLoading: isLoading || isStale,
					error,
					refetch
				}}
			>
				{logPage}
			</RunningRunLog>
		);
	}

	if (isLoading) {
		return <SessionLoading />;
	}

	if (error || detailsError) {
		return <LogFrameError error={error || detailsError} />;
	}

	if (!logPage) {
		return <LogFrameEmpty />;
	}

	return logPage;
};
