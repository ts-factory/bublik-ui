/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: 2024 OKTET LTD */
import {
	ComponentProps,
	PropsWithChildren,
	useCallback,
	useState
} from 'react';
import { skipToken } from '@reduxjs/toolkit/query';

import {
	ButtonTw,
	CardHeader,
	cn,
	DialogClose,
	DialogOverlay,
	dialogOverlayStyles,
	DialogPortal,
	DrawerContent,
	DrawerRoot,
	DrawerTrigger,
	Icon,
	Separator
} from '@/shared/tailwind-ui';
import { routes } from '@/router';
import {
	useGetLogJsonQuery,
	useGetRunDetailsQuery,
	useGetTreeByRunIdQuery,
	useLiveRunPolling
} from '@/services/bublik-api';
import {
	LogTableContextProvider,
	LogMetaContextProvider,
	SessionLoading,
	SessionRoot
} from '@/bublik/features/session-log';
import { useControllableState } from '@/shared/hooks';
import { LogAttachmentsContainer } from '@/bublik/features/log-artifacts';
import {
	ApplyRulesButton,
	ClassifyResultContainer
} from '@/bublik/features/result-classification';
import { LinkWithProject } from '@/bublik/features/projects';
import { BublikEmptyState, BublikErrorState } from '@/bublik/features/ui-state';
import { HistoryLinkContainer } from '@/bublik/features/history-link';
import { useDefaultLogMode } from '@/bublik/features/user-preferences';
import {
	getTreeStatus,
	RunningRunLog,
	useRunningRunLog
} from '@/bublik/features/live-log';

import { NewBugContainer } from './log-preview-new-bug.container';

interface LogPreviewContainerProps {
	logName?: string;
	runId: number;
	resultId?: number;
	// Alias for result id if we want to show link to measurement page
	measurementId?: number;
	open?: ComponentProps<typeof DrawerRoot>['open'];
	onOpenChange?: ComponentProps<typeof DrawerRoot>['onOpenChange'];
}

function LogPreviewContainer(
	props: PropsWithChildren<LogPreviewContainerProps>
) {
	const logMode = useDefaultLogMode();
	const {
		resultId,
		runId,
		logName = 'Log',
		open,
		measurementId,
		onOpenChange,
		children
	} = props;

	const [_open, _setOpen] = useControllableState({
		prop: open,
		defaultProp: open,
		onChange: onOpenChange
	});
	const [page, setPage] = useState<number | undefined>();
	const resolvedPage = page === 1 ? undefined : page;
	const shouldFetchTree = Boolean(_open && resultId && runId);

	const { node } = useGetTreeByRunIdQuery(
		shouldFetchTree ? String(runId) : skipToken,
		{
			selectFromResult: (state) => ({
				node: !state.data || !resultId ? undefined : state.data.tree[resultId]
			})
		}
	);
	const path = node?.path ?? undefined;

	const handlePageClick = useCallback(
		(_: string, page: number) => {
			setPage(page);
		},
		[setPage]
	);

	return (
		<DrawerRoot open={_open} onOpenChange={_setOpen}>
			{children ? <DrawerTrigger asChild>{children}</DrawerTrigger> : null}
			{resultId ? <DialogOverlay className={dialogOverlayStyles()} /> : null}
			{resultId ? (
				<DialogPortal>
					<DrawerContent asChild>
						<div
							data-testid="log-preview-drawer"
							className="bg-bg-primary flex flex-col h-[95vh] w-[80vw]"
						>
							{/* To fetch only on mount. Do not remove check */}
							{_open ? (
								<div className="h-full flex flex-col overflow-hidden">
									<CardHeader label={logName}>
										<div className="flex items-center gap-2">
											{resultId && runId ? (
												<LogAttachmentsContainer
													runId={runId}
													focusId={resultId}
												/>
											) : null}
											{runId ? (
												<ButtonTw asChild variant="secondary" size="xss">
													<LinkWithProject
														to={routes.log({
															runId,
															focusId: resultId,
															mode: logMode
														})}
														target="_blank"
													>
														<Icon name="BoxArrowRight" className="mr-1.5" />
														Log
													</LinkWithProject>
												</ButtonTw>
											) : null}
											{runId ? (
												<ButtonTw asChild variant="secondary" size="xss">
													<LinkWithProject
														to={routes.run({
															runId,
															targetIterationId: resultId
														})}
														target="_blank"
													>
														<Icon name="BoxArrowRight" className="mr-1.5" />
														Run
													</LinkWithProject>
												</ButtonTw>
											) : null}
											{runId && measurementId ? (
												<ButtonTw variant="secondary" size="xss" asChild>
													<LinkWithProject
														to={routes.measurements({ runId, resultId })}
														target="_blank"
													>
														<Icon name="BoxArrowRight" className="mr-1.5" />
														Result
													</LinkWithProject>
												</ButtonTw>
											) : null}
											{resultId && runId ? (
												<HistoryLinkContainer
													runId={runId}
													resultId={resultId}
													path={path}
												/>
											) : null}
											{/* Triage happens here — you open the preview to read the
											    failure, so you should be able to classify without leaving
											    it, and push the rule out to the rest of the run. */}
											{resultId && runId ? (
												<>
													<Separator
														orientation="vertical"
														className="h-5 self-center"
													/>
													<NewBugContainer runId={runId} resultId={resultId} />
													<ClassifyResultContainer
														resultId={resultId}
														runId={runId}
													/>
													<ApplyRulesButton runId={runId} />
													<Separator
														orientation="vertical"
														className="h-5 self-center"
													/>
												</>
											) : null}
											<DialogClose asChild>
												<ButtonTw
													variant={'secondary'}
													size={'xss'}
													aria-label="Close log preview"
												>
													<Icon name="CrossSimple" size={20} />
												</ButtonTw>
											</DialogClose>
										</div>
									</CardHeader>

									{resultId ? (
										<LogPreview
											key={`${resultId}_${page}`}
											runId={runId}
											resultId={resultId}
											page={resolvedPage}
											onPageChange={handlePageClick}
										/>
									) : (
										<BublikEmptyState
											title="No data"
											description="Result ID is missing"
											hideIcon
										/>
									)}
								</div>
							) : null}
						</div>
					</DrawerContent>
				</DialogPortal>
			) : null}
		</DrawerRoot>
	);
}

interface LogPreviewProps {
	runId: number;
	resultId: number;
	page?: number;
	onPageChange?: (_: string, page: number) => void;
}

function LogPreview(props: LogPreviewProps) {
	const { runId, resultId, page, onPageChange } = props;
	// The tree is refetched while the run goes on: it tells when the test ends.
	const { node, tree } = useGetTreeByRunIdQuery(String(runId), {
		...useLiveRunPolling(runId),
		selectFromResult: ({ data, isError, isSuccess }) => ({
			node: data?.tree[String(resultId)],
			tree: getTreeStatus({ hasData: Boolean(data), isError, isSuccess })
		})
	});
	// While the run is going, the running test is read live, not as a page.
	const running = useRunningRunLog({ runId, resultId, node, tree });
	const { data, error, isLoading, isFetching, refetch } = useGetLogJsonQuery(
		running.fetchPage
			? {
					id: resultId,
					page: typeof page !== 'undefined' ? page.toString() : undefined
			  }
			: skipToken,
		// A page kept from earlier in a live run may be of a test then running.
		{ refetchOnMountOrArgChange: running.isLive }
	);
	const {
		data: runDetails,
		isLoading: runDetailsLoading,
		error: runDetailsError
	} = useGetRunDetailsQuery(runId ?? skipToken);

	if (runDetailsLoading || running.isResolving) {
		return <SessionLoading />;
	}

	const logPage = data ? (
		<div
			className={cn(
				'overflow-auto flex-grow px-2 isolate',
				isFetching && 'pointer-events-none opacity-40'
			)}
		>
			<LogMetaContextProvider runDetails={runDetails}>
				<LogTableContextProvider onPageClick={onPageChange}>
					<SessionRoot root={data} />
				</LogTableContextProvider>
			</LogMetaContextProvider>
		</div>
	) : null;

	if (running.isLive) {
		return (
			<div className="flex flex-col flex-grow min-h-0">
				<RunningRunLog
					runId={runId}
					resultId={resultId}
					state={running}
					page={{
						hasData: Boolean(logPage) && !error,
						isLoading,
						error,
						refetch
					}}
				>
					{logPage}
				</RunningRunLog>
			</div>
		);
	}

	if (isLoading) {
		return <SessionLoading />;
	}

	if (error || runDetailsError) {
		return <LogPreviewError error={error || runDetailsError} />;
	}

	if (!logPage) {
		return <LogPreviewEmpty />;
	}

	return logPage;
}

interface LogPreviewErrorProps {
	error: unknown;
}

function LogPreviewError({ error }: LogPreviewErrorProps) {
	return <BublikErrorState error={error} iconSize={48} />;
}

function LogPreviewEmpty() {
	return (
		<BublikEmptyState title="No data" description="No log data available" />
	);
}

export { LogPreviewContainer };
