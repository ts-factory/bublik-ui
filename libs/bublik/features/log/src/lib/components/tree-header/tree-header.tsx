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
	/** Name of the test running now, in a run that is still going. */
	runningTestName?: string;
	onRunningClick?: () => void;
}

export const TreeHeader: FC<TreeHeaderProps> = (props) => {
	const {
		hasErrors,
		isNokMode,
		isShowingRunLog,
		onScrollToFocusClick,
		onRunButtonClick,
		onNokClick,
		runningTestName,
		onRunningClick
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

				{runningTestName && onRunningClick ? (
					<Tooltip content={`Go to the running test: ${runningTestName}`}>
						<ButtonTw
							variant="secondary"
							size="xss"
							onClick={onRunningClick}
							data-testid="log-tree-go-to-running"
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
