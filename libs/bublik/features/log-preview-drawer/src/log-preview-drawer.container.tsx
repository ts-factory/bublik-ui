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
	RunRunning,
	Separator
} from '@/shared/tailwind-ui';
import { routes } from '@/router';
import {
	useGetLogJsonQuery,
	useGetRunDetailsQuery,
	useGetTreeByRunIdQuery,
	useLiveRunRefresh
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
import { RUN_STATUS } from '@/shared/types';
import { LinkWithProject } from '@/bublik/features/projects';
import { BublikEmptyState, BublikErrorState } from '@/bublik/features/ui-state';
import { HistoryLinkContainer } from '@/bublik/features/history-link';
import { useDefaultLogMode } from '@/bublik/features/user-preferences';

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
	const { data, currentData, error, isLoading, isFetching } =
		useGetLogJsonQuery({
			id: resultId,
			page: typeof page !== 'undefined' ? page.toString() : undefined
		});
	useLiveRunRefresh(runId);
	const {
		data: runDetails,
		isLoading: runDetailsLoading,
		error: runDetailsError
	} = useGetRunDetailsQuery(runId ?? skipToken);

	if (isLoading || runDetailsLoading) {
		return <SessionLoading />;
	}

	// A run that is still going publishes its logs as it goes: only a log
	// that is not there yet is replaced with a notice
	if (runDetails?.conclusion === RUN_STATUS.Running && (error || !data)) {
		return (
			<div className="flex justify-center items-center w-full h-full">
				<RunRunning />
			</div>
		);
	}

	if (error || runDetailsError) {
		return <LogPreviewError error={error || runDetailsError} />;
	}

	if (!data) {
		return <LogPreviewEmpty />;
	}

	return (
		<div
			className={cn(
				'overflow-auto flex-grow px-2 isolate',
				isFetching && !currentData && 'pointer-events-none opacity-40'
			)}
		>
			<LogMetaContextProvider runDetails={runDetails}>
				<LogTableContextProvider onPageClick={onPageChange}>
					<SessionRoot root={data} />
				</LogTableContextProvider>
			</LogMetaContextProvider>
		</div>
	);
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
