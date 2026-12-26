/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: 2024-2025 OKTET LTD */
import { useMemo, createContext, useContext, useCallback } from 'react';
import {
	ArrayParam,
	BooleanParam,
	useQueryParam,
	withDefault
} from 'use-query-params';

import { useGetRunReportQuery } from '@/services/bublik-api';
import { resetSelectionPopoverOpenState } from '@/shared/tailwind-ui';

import {
	RUN_REPORT_STACKED_SELECTED_STORAGE_KEY,
	SELECTED_RECORDS_FOR_STACKED_KEY,
	STACKED_DRAWER_KEY
} from './run-report-stacked.constants';
import { Icon, ToolbarButton, Tooltip } from '@/shared/tailwind-ui';
import {
	ArgsValBlock,
	MeasurementBlock,
	RecordBlock,
	ReportChart
} from '@/shared/types';

export type RecordWithContext = RecordBlock & {
	chart?: ReportChart;
	argsVals: ArgsValBlock;
	measurement: MeasurementBlock;
};

/** Which records are picked for the stacked chart: kept in the URL. */
interface RunReportStackedSelection {
	selectedIds: string[];
	selectedIdSet: Set<string>;
	isStackedOpen: boolean;
	addId: (id: string) => void;
	removeId: (id: string) => void;
	clearIds: () => void;
	toggleId: (id: string) => void;
	toggleStacked: (open?: boolean) => void;
}

interface RunReportStackedContextValue extends RunReportStackedSelection {
	selectedRecords: RecordWithContext[];
}

type ReportStackedContextProviderProps = {
	runId: number;
	configId: number;
	children: React.ReactNode;
};

const stackedContext = createContext<RunReportStackedContextValue | null>(null);

function useRunReportStackedContext() {
	const context = useContext(stackedContext);

	if (!context) {
		throw new Error(
			'useRunReportStackedContext must be used within a StackedContextProvider'
		);
	}

	return context;
}

function useRunReportStackedSelection(): RunReportStackedSelection {
	const [_selectedIds = [], _setSelectedIds] = useQueryParam(
		SELECTED_RECORDS_FOR_STACKED_KEY,
		withDefault(ArrayParam, [])
	);
	const [isStackedOpen = false, setIsStackedOpen] = useQueryParam(
		STACKED_DRAWER_KEY,
		withDefault(BooleanParam, false)
	);
	const selectedIds = useMemo(
		() => _selectedIds.filter((id): id is string => id !== null),
		[_selectedIds]
	);
	const selectedIdSet = useMemo(() => new Set(selectedIds), [selectedIds]);

	const toggleStacked = useCallback(
		(open?: boolean) => {
			if (open === undefined) {
				setIsStackedOpen(!isStackedOpen);
				return;
			}

			setIsStackedOpen(open);
		},
		[isStackedOpen, setIsStackedOpen]
	);

	const addId = useCallback(
		(id: string) => {
			if (selectedIdSet.has(id)) return;

			_setSelectedIds([...selectedIds, id]);
		},
		[_setSelectedIds, selectedIdSet, selectedIds]
	);

	const removeId = useCallback(
		(id: string) => {
			if (!selectedIdSet.has(id)) return;

			if (selectedIds.length === 1) {
				resetSelectionPopoverOpenState(RUN_REPORT_STACKED_SELECTED_STORAGE_KEY);
			}

			_setSelectedIds(selectedIds.filter((selectedId) => selectedId !== id));
		},
		[_setSelectedIds, selectedIdSet, selectedIds]
	);

	const clearIds = useCallback(() => {
		resetSelectionPopoverOpenState(RUN_REPORT_STACKED_SELECTED_STORAGE_KEY);
		_setSelectedIds([]);
	}, [_setSelectedIds]);

	const toggleId = useCallback(
		(id: string) => {
			if (selectedIdSet.has(id)) {
				removeId(id);
				return;
			}

			addId(id);
		},
		[addId, removeId, selectedIdSet]
	);

	return useMemo<RunReportStackedSelection>(
		() => ({
			selectedIds,
			selectedIdSet,
			isStackedOpen,
			addId,
			removeId,
			clearIds,
			toggleId,
			toggleStacked
		}),
		[
			selectedIds,
			selectedIdSet,
			isStackedOpen,
			addId,
			removeId,
			clearIds,
			toggleId,
			toggleStacked
		]
	);
}

function useRunReportStackedState(
	runId: number,
	configId: number
): RunReportStackedContextValue {
	const selection = useRunReportStackedSelection();
	const { selectedIdSet } = selection;
	const { data } = useGetRunReportQuery({ runId, configId });

	const records = useMemo<RecordWithContext[]>(() => {
		if (!data) return [];

		const recordsWithContext: RecordWithContext[] = [];

		for (const testBlock of data.content) {
			for (const argsVals of testBlock.content) {
				for (const measurement of argsVals.content) {
					for (const record of measurement.content) {
						if (!record.chart) continue;

						recordsWithContext.push({
							...record,
							argsVals,
							measurement
						});
					}
				}
			}
		}

		return recordsWithContext;
	}, [data]);

	const selectedRecords = useMemo(
		() => records.filter((record) => selectedIdSet.has(record.id)),
		[records, selectedIdSet]
	);

	return useMemo<RunReportStackedContextValue>(
		() => ({ ...selection, selectedRecords }),
		[selection, selectedRecords]
	);
}

function ReportStackedContextProvider(
	props: ReportStackedContextProviderProps
) {
	const { children, configId, runId } = props;
	const value = useRunReportStackedState(runId, configId);

	return (
		<stackedContext.Provider value={value}>{children}</stackedContext.Provider>
	);
}

function useRunReportStacked() {
	return useRunReportStackedContext();
}

interface StackedAddProps {
	id: string;
}

function StackedAdd(props: StackedAddProps) {
	const { toggleId, selectedIdSet } = useRunReportStacked();

	return (
		<Tooltip content="Add for stacked mode">
			<ToolbarButton
				data-testid="run-report-stacked-add"
				data-record-id={props.id}
				onClick={() => toggleId(props.id)}
				state={selectedIdSet.has(props.id) ? 'active' : 'default'}
			>
				<Icon name="AddSymbol" className="size-5" />
			</ToolbarButton>
		</Tooltip>
	);
}

export {
	useRunReportStacked,
	useRunReportStackedSelection,
	ReportStackedContextProvider,
	StackedAdd
};
export type { RunReportStackedSelection };
