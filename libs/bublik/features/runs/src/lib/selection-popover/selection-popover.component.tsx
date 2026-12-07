/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: 2021-2023 OKTET Labs Ltd. */
import { ReactNode } from 'react';

import { RUN_STATUS } from '@/shared/types';
import {
	ButtonTw,
	getRunStatusInfo,
	Tooltip,
	Icon,
	SelectionPopover as SelectionPopoverLayout,
	SelectionPopoverBody,
	SelectionPopoverFooter,
	SelectionPopoverFloatingButton,
	useSelectionPopoverOpenState
} from '@/shared/tailwind-ui';
import { LinkWithProject } from '@/bublik/features/projects';

import { RUNS_SELECTION_POPOVER_STORAGE_KEY } from './selection-popover.constants';

export interface SelectionPopoverComponentProps {
	compareIds: string[];
	renderItem: (runId: string) => ReactNode;
	onResetClick: () => void;
	onCompareClick?: () => void;
	onMultipleClick?: () => void;
	/** Drawn beside the list's title, where the page lists runs to pick. */
	selectAll?: ReactNode;
	/** Shown for two selected runs: compares their reports. */
	reportsAction?: ReactNode;
}

function SelectionPopover(props: SelectionPopoverComponentProps) {
	const {
		compareIds,
		renderItem,
		onResetClick,
		onCompareClick,
		onMultipleClick,
		selectAll,
		reportsAction
	} = props;

	const hasSelection = compareIds.length > 0;
	const { open, onOpenChange, resetOpenState } = useSelectionPopoverOpenState(
		RUNS_SELECTION_POPOVER_STORAGE_KEY
	);

	if (!hasSelection) return null;

	const label = `${compareIds.length} runs selected`;
	const handleResetClick = () => {
		resetOpenState();
		onResetClick();
	};
	// The runs open on another page: the list folds into its pill, out of
	// their way.
	const handleMultipleClick = () => {
		onOpenChange(false);
		onMultipleClick?.();
	};
	const handleCompareClick = () => {
		onOpenChange(false);
		onCompareClick?.();
	};

	return (
		<SelectionPopoverLayout
			open={open}
			onOpenChange={onOpenChange}
			layout="size"
			// The runs selection follows from page to page: it keeps the right
			// end of the dock, and a page's own selection docks beside it.
			dockOrder={1}
		>
			<SelectionPopoverFloatingButton
				label={label}
				icon="ExpandSelection"
				disabled={!hasSelection}
			/>
			<SelectionPopoverBody>
				<SelectedResultList
					label="Selected Runs"
					action={selectAll}
					ids={compareIds}
					renderItem={renderItem}
				/>
			</SelectionPopoverBody>
			<SelectionPopoverFooter>
				<div className="flex items-center gap-2">
					{compareIds.length >= 2 ? (
						<LinkWithProject
							className="w-full relative inline-flex items-center justify-center transition-all appearance-none select-none whitespace-nowrap text-white bg-primary py-1 px-3 text-[0.875rem] font-medium leading-[1.5rem] rounded-lg border-[3px] border-transparent gap-2 hover:border-ring-primary"
							onClick={handleMultipleClick}
							to={{
								pathname: '/multiple',
								search: new URLSearchParams(
									compareIds.map((s) => ['runIds', s])
								).toString()
							}}
						>
							<Icon name="PaperStack" className="size-5 mr-2" />
							Multiple
						</LinkWithProject>
					) : (
						<ButtonTw
							variant="primary"
							rounded="lg"
							size="sm/2"
							className="w-full justify-center"
							disabled={compareIds.length !== 2}
						>
							<Icon name="PaperStack" className="size-5 mr-2" />
							<span>Multiple</span>
						</ButtonTw>
					)}
					{compareIds.length === 2 ? (
						<LinkWithProject
							className="w-full relative inline-flex items-center justify-center transition-all appearance-none select-none whitespace-nowrap text-white bg-primary py-1 px-3 text-[0.875rem] font-medium leading-[1.5rem] rounded-lg border-[3px] border-transparent gap-2 hover:border-ring-primary"
							onClick={handleCompareClick}
							to={{
								pathname: '/compare',
								search: `left=${compareIds[0]}&right=${compareIds[1]}`
							}}
						>
							<Icon
								name="SwapArrows"
								size={20}
								className="text-white rotate-90"
							/>
							Compare
						</LinkWithProject>
					) : (
						<ButtonTw
							variant="primary"
							rounded="lg"
							size="sm/2"
							className="w-full justify-center"
							disabled={compareIds.length !== 2}
						>
							<Icon name="SwapArrows" size={20} className="rotate-90 mr-2" />
							<span>Compare</span>
						</ButtonTw>
					)}
				</div>
				{compareIds.length === 2 && reportsAction ? (
					<div className="flex justify-center">{reportsAction}</div>
				) : null}
				<ButtonTw
					variant="outline"
					rounded="lg"
					size="sm/2"
					className="w-full justify-center"
					onClick={handleResetClick}
				>
					Reset
				</ButtonTw>
			</SelectionPopoverFooter>
		</SelectionPopoverLayout>
	);
}

export interface SelectedResultListProps {
	label: string;
	ids: string[];
	renderItem: (runId: string) => ReactNode;
	/** Drawn at the right of the label. */
	action?: ReactNode;
}

function SelectedResultList({
	ids,
	label,
	renderItem,
	action
}: SelectedResultListProps) {
	return (
		<div className="flex flex-col gap-2">
			<div className="flex items-center justify-between gap-2">
				<span className="text-[0.875rem] leading-[1.125rem] font-semibold">
					{label}
				</span>
				{action}
			</div>
			<ul className="flex flex-col gap-2">
				{ids.map((id) => (
					<li key={id}>{renderItem(id)}</li>
				))}
			</ul>
		</div>
	);
}

export interface SelectedResultItemProps {
	name: string;
	status: RUN_STATUS;
	start?: string | null;
	onRemoveClick?: () => void;
}

function SelectedResultItem(props: SelectedResultItemProps) {
	const { name, status, start, onRemoveClick } = props;
	const { bg, icon, color } = getRunStatusInfo(status);

	return (
		<div className="flex flex-col rounded">
			<div className="flex">
				<Tooltip
					content={`Conclusion: ${status.replace('run-', '')}`}
					disableHoverableContent
				>
					<div
						className={`${color} ${bg} rounded-l grid place-items-center px-0.5`}
					>
						{icon}
					</div>
				</Tooltip>

				<div className="flex items-center justify-between flex-grow gap-2 py-2 pl-1 pr-1.5 border-r rounded-r border-y">
					<div className="grid grid-cols-[36px,8px,1fr] gap-y-2">
						<span className="col-start-1 row-1 text-[0.6875rem] font-medium leading-[0.875rem] text-text-menu">
							Name:
						</span>
						<span className="col-start-3 row-1 text-[0.6875rem] font-medium leading-[0.875rem]">
							{name}
						</span>
						<span className="col-start-1 row-2 text-[0.6875rem] font-medium leading-[0.875rem] text-text-menu">
							Start:
						</span>
						<span className="text-[0.6875rem] col-start-3 row-2 font-medium leading-[0.875rem]">
							{start}
						</span>
					</div>
					<div className="flex gap-2">
						<Tooltip content="Remove from compare" disableHoverableContent>
							<button
								aria-label="Remove from compare"
								className="grid transition-colors rounded place-items-center text-text-unexpected hover:bg-bg-fillError/60"
								onClick={onRemoveClick}
							>
								<Icon name="CrossSimple" />
							</button>
						</Tooltip>
					</div>
				</div>
			</div>
		</div>
	);
}

export { SelectionPopover, SelectedResultList, SelectedResultItem };
