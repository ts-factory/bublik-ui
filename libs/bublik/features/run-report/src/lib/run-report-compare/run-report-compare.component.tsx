/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: 2026 OKTET LTD */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';

import type {
	ReportCompareArgsValBlock,
	ReportComparePresence,
	ReportCompareRecordBlock,
	ReportCompareRoot,
	ReportCompareTestBlock,
	RunDetailsAPIResponse
} from '@/shared/types';
import { usePageContainer, useRenderWhenVisible } from '@/shared/hooks';
import { ButtonTw, CardHeader, cn, Icon, Tooltip } from '@/shared/tailwind-ui';
import { LinkWithProject } from '@/bublik/features/projects';
import { LogPreviewContainer } from '@/bublik/features/log-preview-drawer';
import { BublikEmptyState } from '@/bublik/features/ui-state';

import {
	NotProcessedPointsTable,
	ReportConfigurationFrame,
	RunReportTableOfContents
} from '../run-report.component';
import type { RunReportTableOfContentsItem } from '../run-report.component';
import { RunReportArgs } from '../run-report-args';
import {
	RUN_REPORT_TABLE_OF_CONTENTS_ID,
	scrollToReportItem
} from '../run-report-navigation.utils';
import { RUN_REPORT_STICKY_HEADER_HEIGHT } from '../run-report.constants';
import { useReportHoverLink } from '../run-report-hover-link';
import { CompareStackedAdd } from './run-report-compare-stacked.hooks';
import {
	ChangedCountBadge,
	RecordChangeBadge
} from './run-report-compare-badge.component';
import { RunReportCompareChart } from './run-report-compare-chart.component';
import { RunReportCompareHeader } from './run-report-compare-header.component';
import { RunReportCompareSummary } from './run-report-compare-summary.component';
import { RunReportCompareTable } from './run-report-compare-table.component';
import type { CompareSide } from './run-report-compare-table.component';
import {
	countChangedRecords,
	filterChangedContent,
	getCompareSummary,
	getLargestChanges,
	getRecordStatsById,
	getRecordTotalsById,
	getTestRecords,
	RecordStats
} from './run-report-compare.utils';

const LARGEST_CHANGES_COUNT = 8;
const CARD_HEADER_HEIGHT = 36;
const TEST_HEADER_TOP = RUN_REPORT_STICKY_HEADER_HEIGHT;
const ARGS_VAL_HEADER_TOP = TEST_HEADER_TOP + CARD_HEADER_HEIGHT;
const RECORD_OFFSET = ARGS_VAL_HEADER_TOP + CARD_HEADER_HEIGHT;

const linkStyles =
	'text-text-primary text-[0.75rem] font-semibold leading-[0.875rem] hover:underline';

interface PresenceBadgeProps {
	presence: ReportComparePresence;
}

function PresenceBadge({ presence }: PresenceBadgeProps) {
	if (presence === 'both') return null;

	return (
		<span className="rounded border border-dashed border-border-primary px-1.5 text-[0.625rem] font-semibold leading-[1.125rem] text-text-menu">
			only in {presence}
		</span>
	);
}

function getTableOfContents(
	content: ReportCompareTestBlock[],
	statsById: Map<string, RecordStats>,
	totalsById: Map<string, number>
): RunReportTableOfContentsItem[] {
	const countBadge = (id: string, records: ReportCompareRecordBlock[]) => (
		<ChangedCountBadge
			changed={countChangedRecords(records, statsById)}
			total={totalsById.get(id) ?? records.length}
		/>
	);

	return content.map((test) => ({
		id: test.id,
		type: test.type,
		label: test.label,
		badge: countBadge(test.id, getTestRecords(test)),
		children: test.content.map((argsValBlock) => ({
			id: argsValBlock.id,
			type: argsValBlock.type,
			label: argsValBlock.label,
			badge: countBadge(
				argsValBlock.id,
				argsValBlock.content.flatMap((m) => m.content)
			),
			children: argsValBlock.content.map((measurement) => ({
				id: measurement.id,
				type: measurement.type,
				label: measurement.label,
				children: measurement.content.map((record) => ({
					id: record.id,
					type: record.type,
					label: record.label,
					badge: <RecordChangeBadge stats={statsById.get(record.id)} />
				}))
			}))
		}))
	}));
}

interface RunReportCompareProps {
	report: ReportCompareRoot;
	configId: number;
	baseDetails?: RunDetailsAPIResponse;
	targetDetails?: RunDetailsAPIResponse;
	threshold: number;
	onThresholdChange: (threshold: number) => void;
	changedOnly: boolean;
	onChangedOnlyChange: (changedOnly: boolean) => void;
	/** The series the gains of a test are counted against, by test ID. */
	gainBaseByTestId?: Map<string, string>;
}

function RunReportCompare(props: RunReportCompareProps) {
	const { report, configId, threshold, changedOnly } = props;
	const { gainBaseByTestId } = props;
	const [pairedGainTestIds, setPairedGainTestIds] = useState<
		Record<string, boolean>
	>({});
	const location = useLocation();
	const navigate = useNavigate();
	const pageContainer = usePageContainer();
	const [preview, setPreview] = useState<{ runId: number; resultId: number }>();

	const statsById = useMemo(
		() => getRecordStatsById(report.content, threshold),
		[report.content, threshold]
	);
	const totalsById = useMemo(
		() => getRecordTotalsById(report.content),
		[report.content]
	);
	const summary = useMemo(() => getCompareSummary(statsById), [statsById]);
	const largestChanges = useMemo(
		() => getLargestChanges(report.content, threshold, LARGEST_CHANGES_COUNT),
		[report.content, threshold]
	);
	const content = useMemo(
		() =>
			changedOnly
				? filterChangedContent(report.content, statsById)
				: report.content,
		[changedOnly, report.content, statsById]
	);
	const tableOfContents = useMemo(
		() => getTableOfContents(content, statsById, totalsById),
		[content, statsById, totalsById]
	);

	const navigateToItem = useCallback(
		(id: string) => {
			scrollToReportItem(id);
			navigate({ search: location.search, hash: encodeURIComponent(id) });
		},
		[location.search, navigate]
	);

	const handleValueClick = useCallback(
		(side: CompareSide, resultId: number) => {
			setPreview({
				runId: side === 'base' ? report.base_run_id : report.target_run_id,
				resultId
			});
		},
		[report.base_run_id, report.target_run_id]
	);

	useEffect(() => {
		if (!location.hash) return;

		const animationFrame = requestAnimationFrame(() => {
			scrollToReportItem(decodeURIComponent(location.hash.slice(1)));
		});

		return () => cancelAnimationFrame(animationFrame);
	}, [location.hash]);

	return (
		<div className="relative flex flex-col gap-1">
			{preview ? (
				<LogPreviewContainer
					runId={preview.runId}
					resultId={preview.resultId}
					measurementId={preview.resultId}
					open={true}
					onOpenChange={(open) => {
						if (!open) setPreview(undefined);
					}}
				/>
			) : null}
			<RunReportCompareHeader
				configId={configId}
				baseRunId={report.base_run_id}
				targetRunId={report.target_run_id}
				baseDetails={props.baseDetails}
				targetDetails={props.targetDetails}
				threshold={threshold}
				onThresholdChange={props.onThresholdChange}
				changedOnly={changedOnly}
				onChangedOnlyChange={props.onChangedOnlyChange}
			/>
			<ReportConfigurationFrame
				warnings={report.warnings}
				config={report.config}
			/>
			<RunReportCompareSummary
				content={report.content}
				summary={summary}
				statsById={statsById}
				largestChanges={largestChanges}
				threshold={threshold}
				onNavigate={navigateToItem}
			/>
			{content.length ? (
				<>
					<RunReportTableOfContents contents={tableOfContents} />
					<ul className="flex flex-col gap-8">
						{content.map((test) => (
							<CompareTest
								key={test.id}
								test={test}
								statsById={statsById}
								totalsById={totalsById}
								threshold={threshold}
								pageContainer={pageContainer}
								onValueClick={handleValueClick}
								gainBaseSeries={gainBaseByTestId?.get(test.id)}
								pairGainColumns={Boolean(pairedGainTestIds[test.id])}
								onPairGainColumnsToggle={() =>
									setPairedGainTestIds((state) => ({
										...state,
										[test.id]: !state[test.id]
									}))
								}
								onTableOfContentsNavigate={() =>
									navigateToItem(RUN_REPORT_TABLE_OF_CONTENTS_ID)
								}
							/>
						))}
					</ul>
				</>
			) : (
				<div className="rounded bg-bg-primary py-12">
					<BublikEmptyState
						title={changedOnly ? 'No differences' : 'No data'}
						description={
							changedOnly
								? `Nothing differs between the runs by ±${threshold}% or more`
								: 'Neither run has results for this report'
						}
					/>
				</div>
			)}
			<NotProcessedPointsTable
				label="Not Processed Iterations: Base Run"
				points={report.unprocessed_iters.base}
			/>
			<NotProcessedPointsTable
				label="Not Processed Iterations: Target Run"
				points={report.unprocessed_iters.target}
			/>
		</div>
	);
}

interface CompareBlockProps {
	statsById: Map<string, RecordStats>;
	totalsById: Map<string, number>;
	threshold: number;
	pageContainer: HTMLElement | null;
	onValueClick: (side: CompareSide, resultId: number) => void;
	/** The series the gains of the test are counted against, if it has one. */
	gainBaseSeries?: string;
	pairGainColumns: boolean;
}

interface CompareTestProps extends CompareBlockProps {
	test: ReportCompareTestBlock;
	onTableOfContentsNavigate: () => void;
	onPairGainColumnsToggle: () => void;
}

function CompareTest(props: CompareTestProps) {
	const {
		test,
		statsById,
		totalsById,
		onTableOfContentsNavigate,
		onPairGainColumnsToggle,
		...blockProps
	} = props;
	const { gainBaseSeries, pairGainColumns } = blockProps;
	const hasGainColumns = gainBaseSeries !== undefined && test.enable_table_view;
	const { search } = useLocation();
	const records = useMemo(() => getTestRecords(test), [test]);
	const commonArgs = useMemo(
		() =>
			Object.entries(test.common_args).map(([name, value]) => ({
				name,
				value: String(value),
				className: 'bg-badge-1'
			})),
		[test.common_args]
	);
	const differingArgs = Object.entries(test.differing_args);

	return (
		<li
			id={encodeURIComponent(test.id)}
			className="relative flex flex-col rounded bg-bg-primary pl-1"
			data-testid="run-report-compare-test"
			data-report-item-id={test.id}
			data-offset={TEST_HEADER_TOP}
		>
			<div className="absolute left-0 top-0 h-full w-1 rounded-l bg-indigo-300" />
			<CardHeader
				className="sticky z-[10] bg-bg-primary"
				style={{ top: TEST_HEADER_TOP }}
				label={
					<div className="flex items-center gap-2">
						<LinkWithProject
							className={linkStyles}
							to={{ search, hash: encodeURIComponent(test.id) }}
						>
							{test.label}
						</LinkWithProject>
						<PresenceBadge presence={test.presence} />
						<ChangedCountBadge
							changed={countChangedRecords(records, statsById)}
							total={totalsById.get(test.id) ?? records.length}
						/>
					</div>
				}
			>
				<div className="flex items-center gap-2">
					<Tooltip content="Return to Table of Contents">
						<ButtonTw
							type="button"
							variant="secondary"
							size="xss"
							className="gap-1 px-1.5"
							aria-label="Return to Table of Contents"
							onClick={onTableOfContentsNavigate}
						>
							<Icon name="PaperListText" className="size-4" />
							<span>TOC</span>
						</ButtonTw>
					</Tooltip>
					{hasGainColumns ? (
						<Tooltip
							content={
								pairGainColumns
									? 'Show columns in original order'
									: 'Place gain columns next to their base columns'
							}
						>
							<ButtonTw
								type="button"
								variant={pairGainColumns ? 'primary' : 'secondary'}
								size="xss"
								className="gap-1 px-1.5"
								aria-pressed={pairGainColumns}
								data-testid="run-report-compare-pair-gain"
								onClick={onPairGainColumnsToggle}
							>
								<Icon name="Aggregation" size={16} />
								<span>{pairGainColumns ? 'Unpair' : 'Pair'} Gain Columns</span>
							</ButtonTw>
						</Tooltip>
					) : null}
				</div>
			</CardHeader>
			<div className="flex flex-col gap-3 p-4">
				<RunReportArgs label="Common Arguments" items={commonArgs} />
				{differingArgs.length ? (
					<div
						className="grid grid-cols-[minmax(80px,_max-content)_48px_1fr] items-center"
						data-testid="run-report-compare-differing-args"
					>
						<span className="col-start-1 col-end-2 text-[0.6875rem] font-medium leading-[0.875rem] text-text-menu">
							Differ Between Runs
						</span>
						<ul className="col-start-3 flex flex-wrap items-center gap-2">
							{differingArgs.map(([name, values]) => (
								<li
									key={name}
									className="rounded border border-dashed border-border-primary px-1.5 text-[0.625rem] font-medium leading-[1.125rem]"
								>
									{name}:{' '}
									<span className="text-text-menu">{String(values.base)}</span>
									{' → '}
									<span className="font-semibold">{String(values.target)}</span>
								</li>
							))}
						</ul>
					</div>
				) : null}
			</div>
			<ul className="flex flex-col">
				{test.content.map((argsValBlock) => (
					<CompareArgsVal
						key={argsValBlock.id}
						argsValBlock={argsValBlock}
						enableChartView={test.enable_chart_view}
						enableTableView={test.enable_table_view}
						statsById={statsById}
						totalsById={totalsById}
						{...blockProps}
					/>
				))}
			</ul>
		</li>
	);
}

interface CompareArgsValProps extends CompareBlockProps {
	argsValBlock: ReportCompareArgsValBlock;
	enableChartView: boolean;
	enableTableView: boolean;
}

function CompareArgsVal(props: CompareArgsValProps) {
	const { argsValBlock, statsById, totalsById, ...recordProps } = props;
	const { search } = useLocation();
	const args = Object.entries(argsValBlock.args_vals).map(([name, value]) => ({
		name,
		value: String(value),
		className: 'bg-badge-1'
	}));
	const records = argsValBlock.content.flatMap((m) => m.content);
	const isEmpty = !args.length && !argsValBlock.label;

	return (
		<li
			id={encodeURIComponent(argsValBlock.id)}
			data-testid="run-report-compare-arg-val"
			data-report-item-id={argsValBlock.id}
			data-offset={ARGS_VAL_HEADER_TOP}
		>
			<CardHeader
				className={cn(
					'sticky z-[8] border-y border-border-primary bg-bg-primary',
					isEmpty && 'hidden'
				)}
				style={{ top: ARGS_VAL_HEADER_TOP }}
				label={
					<div className="flex items-center gap-2">
						<LinkWithProject
							className={linkStyles}
							to={{ search, hash: encodeURIComponent(argsValBlock.id) }}
						>
							{argsValBlock.label}
						</LinkWithProject>
						<PresenceBadge presence={argsValBlock.presence} />
						<ChangedCountBadge
							changed={countChangedRecords(records, statsById)}
							total={totalsById.get(argsValBlock.id) ?? records.length}
						/>
					</div>
				}
			/>
			{args.length ? (
				<div className="border-b border-border-primary p-4">
					<RunReportArgs label="Argument Values" items={args} />
				</div>
			) : null}
			<ul className="flex flex-col">
				{argsValBlock.content.map((measurement) => (
					<li
						key={measurement.id}
						id={encodeURIComponent(measurement.id)}
						data-testid="run-report-compare-measurement"
						data-report-item-id={measurement.id}
						data-offset={RECORD_OFFSET}
					>
						<CardHeader
							className="border-b border-border-primary bg-primary-wash"
							label={
								<div className="flex items-center gap-2">
									<LinkWithProject
										className={linkStyles}
										to={{ search, hash: encodeURIComponent(measurement.id) }}
									>
										{measurement.label}
									</LinkWithProject>
									<PresenceBadge presence={measurement.presence} />
								</div>
							}
						/>
						<ul>
							{measurement.content.map((record) => (
								<li
									key={record.id}
									className="border-b border-border-primary"
									data-offset={RECORD_OFFSET}
								>
									<CompareRecord
										record={record}
										stats={statsById.get(record.id)}
										{...recordProps}
									/>
								</li>
							))}
						</ul>
					</li>
				))}
			</ul>
		</li>
	);
}

interface CompareRecordProps
	extends Omit<CompareBlockProps, 'statsById' | 'totalsById'> {
	record: ReportCompareRecordBlock;
	stats?: RecordStats;
	enableChartView: boolean;
	enableTableView: boolean;
}

function CompareRecord(props: CompareRecordProps) {
	const { record, stats, threshold, pageContainer, onValueClick } = props;
	const { gainBaseSeries, pairGainColumns } = props;
	const { enableChartView, enableTableView } = props;
	const { search } = useLocation();
	const contentRef = useRef<HTMLDivElement>(null);
	const hoverLink = useReportHoverLink();
	const shouldRenderHeavyContent = useRenderWhenVisible(contentRef, {
		root: pageContainer,
		rootMargin: '600px 0px',
		threshold: 0,
		freezeOnceVisible: true
	});
	// Without a chart the record is only as tall as its table
	const isTableOnly = !enableChartView && enableTableView;

	return (
		<div
			id={encodeURIComponent(record.id)}
			className="flex flex-col"
			data-testid="run-report-compare-record"
			data-report-item-id={record.id}
			data-change={stats?.change}
			ref={contentRef}
		>
			<CardHeader
				className="bg-bg-primary"
				label={
					<div className="flex items-center gap-2">
						<LinkWithProject
							className={linkStyles}
							to={{ search, hash: encodeURIComponent(record.id) }}
						>
							{record.label}
						</LinkWithProject>
						<RecordChangeBadge stats={stats} />
					</div>
				}
			/>
			<div
				className={cn(
					'flex min-h-0 overflow-hidden',
					isTableOnly ? 'max-h-[376px]' : 'h-[376px]'
				)}
			>
				{shouldRenderHeavyContent ? (
					<>
						{enableChartView ? (
							<div className={cn(enableTableView ? 'w-1/2' : 'w-full')}>
								<RunReportCompareChart
									record={record}
									threshold={threshold}
									onValueClick={onValueClick}
									toolbar={<CompareStackedAdd id={record.id} />}
									hoverLink={hoverLink}
								/>
							</div>
						) : null}
						{enableTableView ? (
							<div
								className={cn(
									'overflow-auto',
									enableChartView
										? 'w-1/2 border-l border-border-primary'
										: 'w-full'
								)}
								data-run-report-table-scroll="true"
							>
								<RunReportCompareTable
									record={record}
									threshold={threshold}
									onValueClick={onValueClick}
									hoverLink={hoverLink}
									gainBaseSeries={gainBaseSeries}
									pairGainColumns={pairGainColumns}
								/>
							</div>
						) : null}
					</>
				) : (
					<div className="h-40 w-full p-2">
						<div className="h-full w-full animate-pulse rounded bg-primary-wash/60" />
					</div>
				)}
			</div>
		</div>
	);
}

export { RunReportCompare };
