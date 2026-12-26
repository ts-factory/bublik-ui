/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: 2026 OKTET LTD */
import { createContext, ReactNode, useContext, useMemo } from 'react';

import type { ReportCompareTestBlock } from '@/shared/types';
import { cn, Icon, Tooltip } from '@/shared/tailwind-ui';

import {
	RunReportStackedSelection,
	useRunReportStackedSelection
} from '../run-report-stacked/run-report-stacked.hooks';
import {
	CompareStackedRecord,
	getCompareStackedRecords
} from './run-report-compare-stacked.utils';

interface CompareStackedContextValue extends RunReportStackedSelection {
	selectedRecords: CompareStackedRecord[];
}

const compareStackedContext = createContext<CompareStackedContextValue | null>(
	null
);

interface ReportCompareStackedProviderProps {
	/** The whole comparison: a filter must not drop a record from the chart. */
	content: ReportCompareTestBlock[];
	children: ReactNode;
}

/**
 * The stacked chart of a comparison. The selection lives in the same URL
 * params as the one of a report, so it survives starting a comparison.
 */
function ReportCompareStackedProvider(
	props: ReportCompareStackedProviderProps
) {
	const { content, children } = props;
	const selection = useRunReportStackedSelection();
	const { selectedIdSet } = selection;

	const records = useMemo(() => getCompareStackedRecords(content), [content]);
	const selectedRecords = useMemo(
		() => records.filter((item) => selectedIdSet.has(item.record.id)),
		[records, selectedIdSet]
	);
	const value = useMemo<CompareStackedContextValue>(
		() => ({ ...selection, selectedRecords }),
		[selection, selectedRecords]
	);

	return (
		<compareStackedContext.Provider value={value}>
			{children}
		</compareStackedContext.Provider>
	);
}

function useRunReportCompareStacked(): CompareStackedContextValue {
	const context = useContext(compareStackedContext);

	if (!context) {
		throw new Error(
			'useRunReportCompareStacked must be used within a ReportCompareStackedProvider'
		);
	}

	return context;
}

interface CompareStackedAddProps {
	id: string;
}

function CompareStackedAdd({ id }: CompareStackedAddProps) {
	const { toggleId, selectedIdSet } = useRunReportCompareStacked();
	const isSelected = selectedIdSet.has(id);

	return (
		<Tooltip
			content={isSelected ? 'Remove from stacked' : 'Add for stacked mode'}
		>
			<button
				type="button"
				className={cn(
					'grid size-6 shrink-0 place-items-center rounded-md transition-colors',
					'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40',
					isSelected
						? 'bg-primary text-white'
						: 'bg-primary-wash text-primary hover:bg-primary/10'
				)}
				aria-label="Add for stacked mode"
				aria-pressed={isSelected}
				data-testid="run-report-stacked-add"
				data-record-id={id}
				onClick={() => toggleId(id)}
			>
				<Icon name="AddSymbol" className="size-4" />
			</button>
		</Tooltip>
	);
}

export {
	CompareStackedAdd,
	ReportCompareStackedProvider,
	useRunReportCompareStacked
};
