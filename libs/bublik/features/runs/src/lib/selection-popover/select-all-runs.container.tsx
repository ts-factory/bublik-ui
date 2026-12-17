/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: 2026 OKTET LTD */
import { analyticsEventNames, trackEvent } from '@/bublik/features/analytics';
import { useGetRunsTablePageQuery } from '@/services/bublik-api';
import { ButtonTw, Icon, toast, Tooltip } from '@/shared/tailwind-ui';

import { useRunsQuery, useRunsSelection } from '../hooks';
import {
	arePageRunsSelected,
	SELECT_ALL_RUNS_LIMIT,
	withRunsDeselected,
	withRunsSelected
} from './select-all-runs.utils';

function runsLabel(count: number): string {
	return count === 1 ? '1 run' : `${count} runs`;
}

/**
 * Select All in the selection popover on the runs list: picks every run on
 * the table's current page, after the runs picked before, and is filled
 * while they all are; pressed again, it drops them.
 */
export function SelectAllRunsContainer() {
	const { query } = useRunsQuery();
	// The table's own page, from the cache it fills.
	const { data } = useGetRunsTablePageQuery(query);

	if (!data) return null;

	return (
		<SelectAllRuns pageIds={data.results.map((run) => run.id.toString())} />
	);
}

interface SelectAllRunsProps {
	/** The runs the table's current page lists. */
	pageIds: readonly string[];
}

function SelectAllRuns({ pageIds }: SelectAllRunsProps) {
	const { compareIds, setSelection } = useRunsSelection();
	const allSelected = arePageRunsSelected(pageIds, compareIds);
	const count = pageIds.length;

	function handleClick() {
		if (allSelected) {
			const nextSelection = withRunsDeselected(compareIds, pageIds);

			setSelection(nextSelection);
			trackEvent(analyticsEventNames.runsRowSelectionChange, {
				action: 'deselect_all',
				selectionCount: nextSelection.length,
				source: 'selection_popover'
			});
			return;
		}

		const nextSelection = withRunsSelected(compareIds, pageIds);

		if (nextSelection.length > SELECT_ALL_RUNS_LIMIT) {
			toast.error(
				`That would select ${runsLabel(nextSelection.length)}, ` +
					`and at most ${SELECT_ALL_RUNS_LIMIT} can be selected. ` +
					'Reset the selection first.'
			);
			return;
		}

		setSelection(nextSelection);
		trackEvent(analyticsEventNames.runsRowSelectionChange, {
			action: 'select_all',
			selectionCount: nextSelection.length,
			source: 'selection_popover'
		});
	}

	const label = !count
		? 'No runs on this page'
		: allSelected
		? `Drop the ${runsLabel(count)} on this page from the selection`
		: `Select ${count === 1 ? 'the' : 'all'} ${runsLabel(count)} on this page`;

	return (
		<Tooltip content={label} disableHoverableContent>
			{/* A disabled button takes no pointer events: the span keeps the
			    tooltip saying why. */}
			<span className="inline-flex">
				<ButtonTw
					variant={allSelected ? 'primary' : 'secondary'}
					size="xss"
					rounded="md"
					aria-pressed={allSelected}
					aria-label={label}
					disabled={!count}
					onClick={handleClick}
					data-testid="runs-selection-select-all"
				>
					<Icon
						name="BoxCheckmark"
						size={16}
						viewBox="1.94 1 14 14"
						className="mr-1"
					/>
					Select All
				</ButtonTw>
			</span>
		</Tooltip>
	);
}
