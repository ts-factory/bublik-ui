/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: 2021-2023 OKTET Labs Ltd. */
import { FC } from 'react';

import {
	Tooltip,
	cn,
	Icon,
	ButtonTw,
	RunningIndicator
} from '@/shared/tailwind-ui';

import { CardHeader } from '@/shared/tailwind-ui';

export interface TreeHeaderProps {
	hasErrors: boolean;
	isNokMode: boolean;
	isShowingRunLog: boolean;
	onScrollToFocusClick: () => void;
	onRunButtonClick: () => void;
	onNokClick: () => void;
	/** The run is still going: it can be followed. */
	isRunRunning?: boolean;
	/** The log follows the test running now. */
	isFollowing?: boolean;
	/** Name of the test running now; none between two tests. */
	runningTestName?: string;
	onFollowClick?: () => void;
}

/** What the "Running" toggle does, for its tooltip. */
function followTooltip(isFollowing: boolean, runningTestName?: string): string {
	if (isFollowing) {
		return runningTestName
			? `Following the running test: ${runningTestName}. Click to stop.`
			: 'Following the run: the log opens the next test when it starts. Click to stop.';
	}

	return runningTestName
		? `Follow the running test: ${runningTestName}`
		: 'Follow the run: the log opens the next test when it starts';
}

export const TreeHeader: FC<TreeHeaderProps> = (props) => {
	const {
		hasErrors,
		isNokMode,
		isShowingRunLog,
		onScrollToFocusClick,
		onRunButtonClick,
		onNokClick,
		isRunRunning = false,
		isFollowing = false,
		runningTestName,
		onFollowClick
	} = props;

	return (
		<CardHeader label="Tree">
			<div className="flex items-center gap-2">
				<Tooltip content="Only NOK">
					<button
						className={cn(
							'p-1 border border-transparent rounded text-text-unexpected hover:bg-primary-wash disabled:border-border-primary disabled:text-border-primary disabled:cursor-not-allowed disabled:hover:bg-transparent transition-colors',
							isNokMode &&
								'bg-bg-error text-white hover:text-white hover:bg-bg-error'
						)}
						aria-label="Only NOK"
						data-testid="log-tree-only-nok"
						disabled={!hasErrors}
						onClick={onNokClick}
					>
						<Icon name="InformationCircleExclamationMark" size={16} />
					</button>
				</Tooltip>

				{isRunRunning && onFollowClick ? (
					<Tooltip content={followTooltip(isFollowing, runningTestName)}>
						<ButtonTw
							variant="secondary"
							size="xss"
							state={isFollowing && 'active'}
							aria-pressed={isFollowing}
							onClick={onFollowClick}
							data-testid="log-tree-follow-running"
						>
							{/* The button's text names it; the dot's own label would repeat it. */}
							<RunningIndicator className="mr-1.5" aria-hidden />
							Running
						</ButtonTw>
					</Tooltip>
				) : null}
				<ButtonTw
					variant="secondary"
					size="xss"
					state={isShowingRunLog && 'active'}
					onClick={onRunButtonClick}
					data-testid="log-tree-run-log"
				>
					Run log
				</ButtonTw>
				<ButtonTw
					variant="secondary"
					size="xss"
					onClick={onScrollToFocusClick}
					data-testid="log-tree-scroll-to-focus"
				>
					<Icon name="Scan" size={20} className="mr-1.5" />
					Scroll to focus
				</ButtonTw>
			</div>
		</CardHeader>
	);
};
