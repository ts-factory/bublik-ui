/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: 2021-2023 OKTET Labs Ltd. */
import { useMemo } from 'react';

import { HistoryMode, LogPageMode, RunDataResults } from '@/shared/types';
import { usePrefetch } from '@/services/bublik-api';
import { routes } from '@/router';
import { ButtonTw, Icon } from '@/shared/tailwind-ui';
import { analyticsEventNames, trackEvent } from '@/bublik/features/analytics';
import {
	useDefaultLogMode,
	useUserPreferences
} from '@/bublik/features/user-preferences';
import { LogPreviewContainer } from '@/bublik/features/log-preview-drawer';
import { LinkWithProject } from '@/bublik/features/projects';

import {
	HistoryLinkContainer,
	HistoryLinkIssue
} from '@/bublik/features/history-link';
import { historyLinkIssues } from '@/bublik/features/result-classification';

export interface ResultLinksProps {
	runId: string;
	resultId: number;
	result: RunDataResults;
	userPreferredHistoryMode?: HistoryMode;
	/** The layout the Log link opens in; the user's default log layout. */
	userPreferredLogMode?: LogPageMode;
	hasMeasurements?: boolean;
	onMeasurementLinkMouseEnter?: () => void;
	onLogLinkMouseEnter?: () => void;
	onLinkClick?: (action: string) => void;
	showLinkToRun?: boolean;
	path?: string;
	historyIssues?: HistoryLinkIssue[];
}

export const ResultLinks = (props: ResultLinksProps) => {
	const {
		runId,
		resultId,
		hasMeasurements,
		result,
		userPreferredHistoryMode = 'linear',
		userPreferredLogMode,
		onLogLinkMouseEnter,
		onMeasurementLinkMouseEnter,
		onLinkClick,
		showLinkToRun = false,
		path,
		historyIssues
	} = props;
	// A running iteration has only its log, read as it is written: no
	// history, measurements or preview yet.
	const isRunning = result.running === true;

	// Every link is the button the History link is, so they all answer a
	// hover the same way and stand the same height; the extra-small button
	// is as tall as the result badge's line, which keeps the first link
	// level with the test name and the badge across the row.
	return (
		<div className="flex flex-col justify-start gap-3 text-primary text-[0.6875rem] font-semibold leading-[0.875rem]">
			<ul className="flex flex-col items-start gap-2 pl-0.5">
				{showLinkToRun ? (
					<li>
						<ButtonTw variant="secondary" size="xss" asChild>
							<LinkWithProject
								className="gap-1"
								to={routes.run({ runId, targetIterationId: resultId })}
								onClick={() => onLinkClick?.('run')}
							>
								<Icon name="Paper" className="size-5" />
								Run {runId}
							</LinkWithProject>
						</ButtonTw>
					</li>
				) : null}
				<li>
					<ButtonTw variant="secondary" size="xss" asChild>
						<LinkWithProject
							className="gap-1"
							onMouseEnter={onLogLinkMouseEnter}
							onClick={() => onLinkClick?.('log')}
							to={routes.log({
								runId,
								focusId: resultId,
								mode: userPreferredLogMode
							})}
						>
							<Icon name="BoxArrowRight" className="grid place-items-center" />
							{isRunning ? 'Log (live)' : 'Log'}
						</LinkWithProject>
					</ButtonTw>
				</li>
				{isRunning ? null : (
					<>
						<li>
							<HistoryLinkContainer
								runId={Number(runId)}
								result={result}
								runTags={result.run_tags}
								userPreferredHistoryMode={userPreferredHistoryMode}
								path={path}
								issues={historyIssues}
							/>
						</li>
						{hasMeasurements && (
							<li>
								<ButtonTw variant="secondary" size="xss" asChild>
									<LinkWithProject
										className="gap-1"
										to={routes.measurements({ runId, resultId })}
										onMouseEnter={onMeasurementLinkMouseEnter}
										onClick={() => onLinkClick?.('result')}
									>
										<Icon
											name="BoxArrowRight"
											className="grid place-items-center"
										/>
										Result
									</LinkWithProject>
								</ButtonTw>
							</li>
						)}
						<li>
							<LogPreviewContainer
								logName={result.name}
								resultId={resultId}
								runId={Number(runId)}
								measurementId={hasMeasurements ? Number(resultId) : undefined}
							>
								<ButtonTw
									variant="secondary"
									size="xss"
									className="gap-1"
									onClick={() => onLinkClick?.('preview')}
								>
									<Icon
										name="ExpandSelection"
										size={20}
										className="grid place-items-center"
									/>
									<span>Preview</span>
								</ButtonTw>
							</LogPreviewContainer>
						</li>
					</>
				)}
			</ul>
		</div>
	);
};

export interface ActionLinksProps {
	runId: string;
	resultId: number;
	result: RunDataResults;
	showLinkToRun?: boolean;
	path?: string;
	historyIssues?: HistoryLinkIssue[];
}

export const ResultLinksContainer = (props: ActionLinksProps) => {
	const { runId, resultId, result, showLinkToRun = false, path } = props;
	const { has_measurements: hasMeasurements } = result;
	const { userPreferences } = useUserPreferences();
	const logMode = useDefaultLogMode();

	const prefetchLogURL = usePrefetch('getLogUrlByResultId');
	const prefetchMeasurements = usePrefetch('getSingleMeasurement');
	const prefetchResultInfo = usePrefetch('getResultInfo');

	const handleLogLinkMouseEnter = () => {
		prefetchLogURL(resultId);
		prefetchResultInfo(resultId);
	};

	const handleMeasurementLinkMouseEnter = () => {
		prefetchMeasurements(resultId);
		prefetchResultInfo(resultId);
	};

	const historyIssues = useMemo(
		() => historyLinkIssues(result.issues),
		[result.issues]
	);

	const handleLinkClick = (action: string) => {
		trackEvent(analyticsEventNames.resultTableLinkClick, { action });
	};

	return (
		<ResultLinks
			resultId={resultId}
			runId={runId}
			result={result}
			userPreferredHistoryMode={userPreferences.history.defaultMode}
			userPreferredLogMode={logMode}
			hasMeasurements={hasMeasurements}
			onLogLinkMouseEnter={handleLogLinkMouseEnter}
			onMeasurementLinkMouseEnter={handleMeasurementLinkMouseEnter}
			showLinkToRun={showLinkToRun}
			path={path}
			onLinkClick={handleLinkClick}
			historyIssues={historyIssues}
		/>
	);
};
