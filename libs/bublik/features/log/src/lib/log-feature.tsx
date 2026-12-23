/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: 2021-2023 OKTET Labs Ltd. */
import { ReactNode, useEffect, useRef } from 'react';
import { skipToken } from '@reduxjs/toolkit/query';
import { useLocation } from 'react-router-dom';

import { analyticsEventNames, trackEvent } from '@/bublik/features/analytics';
import { formatTimeToDot } from '@/shared/utils';
import {
	ButtonTw,
	CardHeader,
	cn,
	Resizable,
	resizableStyles,
	RunningIndicator,
	ScrollToTop,
	Separator
} from '@/shared/tailwind-ui';
import {
	useGetRunDetailsQuery,
	useGetTreeByRunIdQuery,
	useLiveRunPolling,
	useRunLiveState
} from '@/services/bublik-api';
import { LogAttachmentsContainer } from '@/bublik/features/log-artifacts';
import { NewBugContainer } from '@/bublik/features/log-preview-drawer';
import { LinkToSourceContainer } from '@/bublik/features/link-to-source';
import {
	ApplyRulesButton,
	ClassifyResultContainer
} from '@/bublik/features/result-classification';
import { useTabTitleWithPrefix } from '@/bublik/features/projects';

import {
	LinkToMeasurementsContainer,
	LogPickerContainer,
	TreeContainer
} from './containers';
import { HistoryLinkContainer } from '@/bublik/features/history-link';
import {
	LOG_FOLLOW_TRANSITION_NAME,
	useFollowRunningTest,
	useIsLogLegacy,
	useLogPage
} from './hooks';
import { useLogSidebarState } from './sidebar';
import { LogSidebarMode } from '@/bublik/features/sidebar';

const LOG_SIDEBAR_MODES: readonly LogSidebarMode[] = [
	'log',
	'infoAndlog',
	'treeAndinfoAndlog',
	'treeAndlog'
];

function getLogSidebarMode(mode: string | null): LogSidebarMode {
	return LOG_SIDEBAR_MODES.includes(mode as LogSidebarMode)
		? (mode as LogSidebarMode)
		: 'log';
}

function useLogTitle() {
	const { runId, focusId } = useLogPage();
	const { data: details } = useGetRunDetailsQuery(runId ?? skipToken);
	const { data: tree } = useGetTreeByRunIdQuery(runId ?? skipToken);

	const formattedTime = details?.start ? formatTimeToDot(details.start) : '';
	const focusedTestName = focusId ? tree?.tree?.[focusId]?.name : '';

	useTabTitleWithPrefix([
		focusedTestName,
		details?.main_package,
		formattedTime,
		runId,
		'Log - Bublik'
	]);
}

export interface LogFeatureProps {
	runId?: string;
	isTreeShown?: boolean;
	children?: ReactNode;
}

function LogFeature(props: LogFeatureProps) {
	useLogTitle();

	const { runId, children, isTreeShown } = props;
	const { isLegacyLog, toggleLog } = useIsLogLegacy();
	const { focusId, page, mode } = useLogPage();
	const { isFollowing } = useFollowRunningTest(runId);
	const location = useLocation();
	const { setLastVisited } = useLogSidebarState();

	useEffect(() => {
		if (runId) {
			const logMode = getLogSidebarMode(mode);
			setLastVisited(logMode, location.pathname + location.search, runId);
		}
	}, [runId, mode, location.pathname, location.search, setLastVisited]);

	const { node } = useGetTreeByRunIdQuery(runId ?? skipToken, {
		...useLiveRunPolling(runId),
		selectFromResult: (state) => ({
			node: !state.data || !focusId ? undefined : state.data.tree[focusId]
		})
	});

	// The run's log runs while the run does; a result, while its node does.
	const { isRunning: isRunRunning } = useRunLiveState(runId);
	const isShownRunning = isRunRunning && (!focusId || Boolean(node?.running));

	const isTestNode = node?.entity === 'test';
	const validResultId = isTestNode && focusId ? Number(focusId) : undefined;
	const disableHistoryLink = !isTestNode;

	const containerRef = useRef<HTMLDivElement>(null);

	const handleLegacyLogToggle = () => {
		trackEvent(analyticsEventNames.logLegacyToggle, {
			enabled: !isLegacyLog
		});

		toggleLog();
	};

	if (!runId) return null;

	return (
		<>
			{isTreeShown && (
				<Resizable
					{...resizableStyles}
					className="flex overflow-visible"
					enable={{ right: true }}
					defaultSize={{ width: 325, height: '100%' }}
					minWidth={300}
					maxWidth={1000}
				>
					<TreeContainer runId={runId} />
				</Resizable>
			)}
			<div className="flex flex-col flex-grow h-full gap-1 overflow-hidden">
				{children}
				<main className="flex-grow bg-bg-primary rounded-md overflow-hidden">
					<CardHeader
						label={
							<span className="flex items-center gap-2">
								<span className="text-text-primary text-[0.75rem] font-semibold leading-[0.875rem]">
									Log
								</span>
								{isShownRunning ? (
									<RunningIndicator
										title="Running"
										data-testid="log-header-running"
									/>
								) : null}
							</span>
						}
					>
						<div className="flex items-center gap-2">
							<ButtonTw
								variant="secondary"
								state={isLegacyLog && 'active'}
								size="xss"
								onClick={handleLegacyLogToggle}
								data-testid="log-legacy-toggle"
							>
								Legacy Log
							</ButtonTw>
							<Separator orientation="vertical" className="h-5 self-center" />
							<LogAttachmentsContainer
								runId={Number(runId)}
								focusId={focusId}
							/>
							<HistoryLinkContainer
								runId={Number(runId)}
								resultId={validResultId}
								disabled={disableHistoryLink}
								path={node?.path ?? undefined}
							/>
							<LinkToMeasurementsContainer focusId={focusId} />
							<LinkToSourceContainer runId={runId} />
							<Separator orientation="vertical" className="h-5 self-center" />
							<NewBugContainer
								key={`${runId}_${focusId}`}
								resultId={focusId ?? Number(runId)}
								runId={Number(runId)}
							/>
							<ClassifyResultContainer
								resultId={validResultId}
								runId={Number(runId)}
							/>
							<ApplyRulesButton runId={Number(runId)} />
						</div>
					</CardHeader>
					<div
						className={cn(
							'overflow-auto relative h-full isolate',
							!isLegacyLog ? 'h-[calc(100%-36px)]' : 'h-[calc(100%-20px)]'
						)}
						ref={containerRef}
						key={`${runId}_${focusId}_${page}`}
						// The log of the followed test leaves and the next comes in.
						style={
							isFollowing
								? { viewTransitionName: LOG_FOLLOW_TRANSITION_NAME }
								: undefined
						}
						data-following={isFollowing ? 'true' : 'false'}
						data-testid="log-body"
					>
						<LogPickerContainer />
						<ScrollToTop
							className="fixed z-40 bottom-8 right-12"
							containerRef={containerRef}
						/>
					</div>
				</main>
			</div>
		</>
	);
}

export { LogFeature };
