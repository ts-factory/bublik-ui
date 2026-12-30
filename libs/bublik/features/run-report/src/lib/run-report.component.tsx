/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: 2024 OKTET LTD */
import {
	ReactNode,
	useCallback,
	useEffect,
	useMemo,
	useRef,
	useState
} from 'react';
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { BooleanParam, useQueryParam, withDefault } from 'use-query-params';
import {
	createColumnHelper,
	flexRender,
	getCoreRowModel,
	useReactTable
} from '@tanstack/react-table';

import {
	ButtonTw,
	CardHeader,
	cn,
	Collapsible,
	CollapsibleContent,
	CollapsibleTrigger,
	Icon,
	Kbd,
	ParameterValue,
	Separator,
	Spinner,
	Tooltip
} from '@/shared/tailwind-ui';
import {
	NotProcessedPoint,
	ReportRoot,
	RunDetailsAPIResponse,
	TestBlock
} from '@/shared/types';
import { config } from '@/bublik/config';
import { LinkWithProject } from '@/bublik/features/projects';
import { BublikEmptyState, BublikErrorState } from '@/bublik/features/ui-state';
import { useIsSticky, usePhysicalHotkeys } from '@/shared/hooks';

import { RunReportHeader } from './run-report-header';
import { RunReportTestBlock } from './run-report-test';
import { WarningsHoverCard } from './run-report-warnings';
import { RunReportArgs } from './run-report-args';
import {
	RUN_REPORT_TABLE_OF_CONTENTS_ID,
	getArgsValNavigationTarget,
	getCurrentArgsValNavigationItem,
	getVisibleArgsValNavigationItems,
	scrollToReportItem
} from './run-report-navigation.utils';
import type { ArgValNavigationItem } from './run-report-navigation.utils';
import { RUN_REPORT_STICKY_HEADER_HEIGHT } from './run-report.constants';

interface UseArgValBlockKeyboardNavigationConfig {
	items: ArgValNavigationItem[];
	testItems: ArgValNavigationItem[];
	onNavigate: (id: string) => void;
	onTableOfContentsNavigate: () => void;
	onPairGainColumnsToggle: (id: string) => void;
}

function useArgValBlockKeyboardNavigation(
	config: UseArgValBlockKeyboardNavigationConfig
) {
	const {
		items,
		testItems,
		onNavigate,
		onTableOfContentsNavigate,
		onPairGainColumnsToggle
	} = config;

	usePhysicalHotkeys(
		[
			{
				code: 'KeyT',
				callback: () => onTableOfContentsNavigate(),
				options: { requireReset: true }
			},
			{
				code: 'KeyP',
				callback: () => {
					const scroller = document.getElementById('page-container');
					if (!scroller) return;

					const currentTest = getCurrentArgsValNavigationItem(
						testItems,
						scroller
					);

					if (currentTest) onPairGainColumnsToggle(currentTest.id);
				},
				options: { requireReset: true }
			},
			{
				code: 'KeyJ',
				callback: () => {
					const scroller = document.getElementById('page-container');
					if (!scroller) return;

					const currentItem = getCurrentArgsValNavigationItem(items, scroller);
					const targetItem = currentItem
						? getArgsValNavigationTarget(items, currentItem.id, 'next')
						: items[0];

					if (targetItem) onNavigate(targetItem.id);
				},
				options: { requireReset: true }
			},
			{
				code: 'KeyK',
				callback: () => {
					const scroller = document.getElementById('page-container');
					if (!scroller) return;

					const currentItem = getCurrentArgsValNavigationItem(items, scroller);
					const targetItem = currentItem
						? getArgsValNavigationTarget(items, currentItem.id, 'previous')
						: undefined;

					if (targetItem) onNavigate(targetItem.id);
				},
				options: { requireReset: true }
			}
		],
		{
			ignoreInputs: true,
			preventDefault: true
		}
	);
}

interface TableOfContentsItem {
	type: string;
	id: string;
	label: string;
	/** Shown after the label, e.g. what a comparison found in the item. */
	badge?: ReactNode;
	children?: TableOfContentsItem[];
}

/** Search params that say which report is open: a contents link keeps them. */
const REPORT_IDENTITY_PARAMS = ['config', 'base', 'threshold', 'changed'];

function getReportIdentitySearch(params: URLSearchParams): string {
	const search = new URLSearchParams();

	for (const name of REPORT_IDENTITY_PARAMS) {
		const value = params.get(name);
		if (value !== null) search.set(name, value);
	}

	return `?${search.toString()}`;
}

function generateTableOfContents(data: ReportRoot): TableOfContentsItem[] {
	return data.content
		.filter((b) => b.type === 'test-block')
		.map((t) => ({
			id: t.id,
			type: t.type,
			label: t.label,
			children: t.content.map((a) => ({
				id: a.id,
				label: a.label,
				type: a.type,
				children: a.content.map((c) => ({
					id: c.id,
					type: c.type,
					label: c.label,
					children: c.content.map((r) => ({
						id: r.id,
						label: r.label ?? '',
						type: r.type
					}))
				}))
			}))
		}));
}

interface RunReportTableOfContentsProps {
	contents: TableOfContentsItem[];
}

function RunReportTableOfContents({ contents }: RunReportTableOfContentsProps) {
	return (
		<div
			id={RUN_REPORT_TABLE_OF_CONTENTS_ID}
			data-testid="run-report-toc"
			className="bg-bg-primary flex flex-col rounded"
			data-offset={RUN_REPORT_STICKY_HEADER_HEIGHT}
		>
			<CardHeader label="Table Of Contents" />
			<ul className="flex flex-col py-2">
				{contents.map((item, idx, arr) => {
					return (
						<li key={item.id}>
							<TableOfContentsItem item={item} />
							{idx < arr.length - 1 && (
								<Separator orientation="horizontal" className="my-2" />
							)}
						</li>
					);
				})}
			</ul>
		</div>
	);
}

interface TableOfContentsItemProps {
	item: TableOfContentsItem;
	depth?: number;
}

function TableOfContentsItem({ item, depth = 0 }: TableOfContentsItemProps) {
	const isOpenByDefault =
		item.type === 'arg-val-block' || item.type === 'test-block';
	const [open, setOpen] = useQueryParam(
		item.id,
		withDefault(BooleanParam, isOpenByDefault)
	);
	const [params] = useSearchParams();

	return (
		<Collapsible open={open} onOpenChange={setOpen}>
			<div
				data-testid="run-report-toc-item"
				data-report-item-id={item.id}
				data-report-item-type={item.type}
				data-report-item-open={String(open)}
				className={cn(
					'flex items-center gap-1 h-[22px] pr-2',
					// In case of an empty label, hide the item (argument values block might be empty)
					!item.label && 'hidden'
				)}
				style={{ paddingLeft: `${depth * 12 + 16}px` }}
			>
				<div className="border h-full rounded border-transparent px-1 hover:border-primary flex items-center gap-1 w-full">
					{item.children ? (
						<CollapsibleTrigger
							data-testid="run-report-toc-toggle"
							aria-label={`Toggle ${item.label}`}
							className="grid place-items-center p-0.5 rounded hover:bg-primary-wash hover:text-text-primary"
						>
							<Icon
								name="ChevronDown"
								className={cn('size-3', open ? '' : '-rotate-90')}
							/>
						</CollapsibleTrigger>
					) : (
						<div className="size-4 rounded-full" />
					)}
					<LinkWithProject
						data-testid="run-report-toc-link"
						to={{
							search: getReportIdentitySearch(params),
							hash: encodeURIComponent(item.id)
						}}
						className={cn(
							'text-text-primary leading-[0.875rem] font-medium text-[0.875rem]',
							item.type === 'test-block' || item.type === 'arg-val-block'
								? 'font-semibold'
								: 'font-medium'
						)}
						onClick={() => scrollToReportItem(item.id)}
					>
						{item.label}
					</LinkWithProject>
					{item.badge}
				</div>
			</div>
			{item.children && item.children.length ? (
				<CollapsibleContent asChild>
					<ul>
						{item.children.map((child) => (
							<li key={child.id}>
								<TableOfContentsItem item={child} depth={depth + 1} />
							</li>
						))}
					</ul>
				</CollapsibleContent>
			) : null}
		</Collapsible>
	);
}

interface RunReportProps {
	blocks: ReportRoot;
	details: RunDetailsAPIResponse;
	runId: number;
	configId?: number;
}

function RunReport(props: RunReportProps) {
	const { blocks, runId, configId, details } = props;
	const location = useLocation();
	const navigate = useNavigate();
	const [searchParams] = useSearchParams();
	const [pairGainColumnsByTestId, setPairGainColumnsByTestId] = useState<
		Record<string, boolean>
	>({});

	const testBlocks = useMemo(
		() => blocks.content.filter((b) => b.type === 'test-block'),
		[blocks.content]
	);
	const testNavigationItems = useMemo(
		() =>
			testBlocks.map((block) => ({
				id: block.id,
				label: block.label
			})),
		[testBlocks]
	);
	const argValNavigationItems = useMemo(
		() => getVisibleArgsValNavigationItems(testBlocks),
		[testBlocks]
	);
	const tableOfContents = useMemo(
		() => generateTableOfContents(blocks),
		[blocks]
	);
	const navigateToArgValBlock = useCallback(
		(id: string) => {
			scrollToReportItem(id);
			navigate({
				search: searchParams.toString(),
				hash: encodeURIComponent(id)
			});
		},
		[navigate, searchParams]
	);
	const navigateToTableOfContents = useCallback(() => {
		scrollToReportItem(RUN_REPORT_TABLE_OF_CONTENTS_ID);
		navigate({
			search: searchParams.toString(),
			hash: RUN_REPORT_TABLE_OF_CONTENTS_ID
		});
	}, [navigate, searchParams]);
	const togglePairGainColumns = useCallback((id: string) => {
		setPairGainColumnsByTestId((state) => ({
			...state,
			[id]: !state[id]
		}));
	}, []);

	useArgValBlockKeyboardNavigation({
		items: argValNavigationItems,
		testItems: testNavigationItems,
		onNavigate: navigateToArgValBlock,
		onTableOfContentsNavigate: navigateToTableOfContents,
		onPairGainColumnsToggle: togglePairGainColumns
	});

	useEffect(() => {
		if (!location.hash) return;

		const animationFrame = requestAnimationFrame(() => {
			const id = decodeURIComponent(location.hash.slice(1));
			scrollToReportItem(id);
		});

		return () => cancelAnimationFrame(animationFrame);
	}, [location.hash]);

	return (
		<div className="flex flex-col gap-1 relative">
			<RunReportHeader
				label="Info"
				details={details}
				runId={runId}
				configId={configId}
			/>
			<ReportConfigurationFrame
				warnings={blocks.warnings}
				config={blocks.config}
			/>
			<RunReportTableOfContents contents={tableOfContents} />
			<RunReportContentList
				blocks={testBlocks}
				argValNavigationItems={argValNavigationItems}
				onArgValNavigate={navigateToArgValBlock}
				onTableOfContentsNavigate={navigateToTableOfContents}
				pairGainColumnsByTestId={pairGainColumnsByTestId}
				onPairGainColumnsToggle={togglePairGainColumns}
			/>
			<NotProcessedPointsTable points={blocks.unprocessed_iters} />
		</div>
	);
}

interface ReportConfigurationFrameProps {
	warnings: string[];
	config: ReportRoot['config'];
}

function ReportConfigurationFrame(props: ReportConfigurationFrameProps) {
	const { warnings, config } = props;
	const [searchParams] = useSearchParams();

	return (
		<div className="bg-bg-primary rounded-md flex flex-col">
			<CardHeader
				label={
					<div className="flex items-center gap-2">
						<span className="text-text-primary text-[0.75rem] font-semibold leading-[0.875rem]">
							Report Description
						</span>
						<WarningsHoverCard warnings={warnings} />
					</div>
				}
			>
				<ButtonTw asChild variant="secondary" size="xss">
					<LinkWithProject
						to={`/admin/config?configId=${searchParams.get('config')}`}
					>
						<Icon name="BoxArrowRight" className="mr-1.5" />
						Config
					</LinkWithProject>
				</ButtonTw>
			</CardHeader>
			<div className="p-4 flex flex-col gap-4">
				{warnings.length ? (
					<div className="bg-bg-fillError rounded-lg p-2.5 flex flex-col gap-2">
						<div className="flex items-start gap-4">
							<div className="grid place-items-center text-text-unexpected">
								<Icon
									name="TriangleExclamationMark"
									className="text-text-unexpected size-5"
								/>
							</div>
							<div className="flex flex-col gap-1.5">
								<h2 className="text-text-primary text-[0.75rem] font-semibold leading-[0.875rem]">
									Warnings:
								</h2>
								<ul className="pl-6 flex flex-col gap-1 whitespace-break-spaces list-disc">
									{warnings.map((warning) => (
										<li
											key={warning}
											className="overflow-wrap-anywhere text-[0.6875rem] font-medium leading-[0.875rem]"
										>
											{warning}
										</li>
									))}
								</ul>
							</div>
						</div>
					</div>
				) : null}
				<dl className="grid grid-cols-[max-content_48px_1fr] gap-y-2">
					<dd className="text-[0.6875rem] font-medium leading-[0.875rem] text-text-menu col-start-1">
						Name:
					</dd>
					<dt className="text-[0.6875rem] font-medium leading-[0.875rem] col-start-3">
						{config.name}
					</dt>
					<dd className="text-[0.6875rem] font-medium leading-[0.875rem] text-text-menu col-start-1">
						Version:
					</dd>
					<dt className="text-[0.6875rem] font-medium leading-[0.875rem] col-start-3">
						{config.version}
					</dt>
					<dd className="text-[0.6875rem] font-medium leading-[0.875rem] text-text-menu col-start-1">
						Description:
					</dd>
					<dt className="text-[0.6875rem] font-medium leading-[0.875rem] col-start-3">
						{config.description}
					</dt>
				</dl>
			</div>
		</div>
	);
}

const helper = createColumnHelper<NotProcessedPoint>();

interface ArgListProps {
	args: Record<string, string | number | null>;
}

function ArgList({ args }: ArgListProps) {
	return (
		<ul className="flex flex-wrap gap-1">
			{Object.entries(args).map(([name, rawValue]) => {
				const value = String(rawValue ?? '');

				return (
					<li key={`${name}_${value}`}>
						<ParameterValue
							// An arg always has a value: keep the delimiter when it is empty
							// so it does not read as a bare tag
							name={
								value
									? name
									: `${name}${config.keyValueDisplayDelimiter.trimEnd()}`
							}
							value={value}
							className="bg-badge-1"
							displayDelimiter={config.keyValueDisplayDelimiter}
							submitDelimiter={config.keyValueSubmitDelimiter}
						/>
					</li>
				);
			})}
		</ul>
	);
}

const columns = [
	helper.accessor('test_name', {
		header: 'Test Name',
		meta: { className: 'text-xs' }
	}),
	helper.accessor('common_args', {
		header: 'Common Args',
		cell: ({ cell }) => {
			const commonArgs = cell.getValue();
			if (!commonArgs || !Object.keys(commonArgs).length) return;

			return <ArgList args={commonArgs} />;
		}
	}),
	helper.accessor('args_vals', {
		header: 'Args',
		cell: ({ cell }) => {
			const args = cell.getValue();

			return <ArgList args={args} />;
		}
	}),
	helper.accessor('reasons', {
		header: 'Reasons',
		cell: ({ cell }) => {
			const reasons = cell.getValue();

			return (
				<ul>
					{reasons.map((reason) => (
						<li className="text-xs">{reason}</li>
					))}
				</ul>
			);
		}
	})
];

interface NotProcessedPointsTableProps {
	points: NotProcessedPoint[];
	label?: string;
}

function NotProcessedPointsTable(props: NotProcessedPointsTableProps) {
	const { points, label = 'Not Processed Iterations' } = props;
	const table = useReactTable({
		columns,
		data: points,
		getCoreRowModel: getCoreRowModel()
	});

	if (points.length === 0) return null;

	return (
		<div className="bg-bg-primary rounded-md">
			<CardHeader label={label} />
			<div className="overflow-x-auto">
				<div
					className="min-w-full"
					style={{
						display: 'grid',
						gridTemplateColumns: `max-content 1fr 1fr 3fr`
					}}
				>
					{table.getHeaderGroups().map((headerGroup) =>
						headerGroup.headers.map((header) => {
							const className = header.column.columnDef.meta?.className;
							return (
								<div
									key={header.id}
									className={cn(
										'border-b flex items-center border-r border-b-border-primary text-left text-[0.6875rem] font-semibold leading-[0.875rem] px-2 py-1 h-9 bg-primary-wash',
										className
									)}
								>
									{header.isPlaceholder
										? null
										: flexRender(
												header.column.columnDef.header,
												header.getContext()
										  )}
								</div>
							);
						})
					)}
					{table.getRowModel().rows.map((row) =>
						row.getVisibleCells().map((cell) => {
							const className = cell.column.columnDef.meta?.className;
							return (
								<div
									key={cell.id}
									className={cn(
										'border-b border-r border-border-primary text-[0.625rem] font-semibold leading-[1.125rem] px-2 py-1',
										className
									)}
								>
									{flexRender(cell.column.columnDef.cell, cell.getContext())}
								</div>
							);
						})
					)}
				</div>
			</div>
		</div>
	);
}

function RunReportLoading() {
	return (
		<div className="h-screen grid place-items-center">
			<Spinner />
		</div>
	);
}

function RunReportError(props: { error: unknown }) {
	return <BublikErrorState error={props.error} />;
}

function RunReportEmpty() {
	return (
		<BublikEmptyState
			title="No data"
			description="Run report content is empty"
		/>
	);
}

interface RunReportContentListProps {
	blocks: TestBlock[];
	argValNavigationItems: ArgValNavigationItem[];
	onArgValNavigate: (id: string) => void;
	onTableOfContentsNavigate: () => void;
	pairGainColumnsByTestId: Record<string, boolean>;
	onPairGainColumnsToggle: (id: string) => void;
}

function RunReportContentList(props: RunReportContentListProps) {
	return (
		<ul className="flex flex-col gap-8">
			{props.blocks.map((block) => (
				<li key={block.id} className="relative">
					{/* LEVEL 1 */}
					<div className="absolute left-0 top-0 w-1 h-full bg-indigo-300 rounded-tl-md" />
					<RunReportContentItem
						key={block.id}
						block={block}
						argValNavigationItems={props.argValNavigationItems}
						onArgValNavigate={props.onArgValNavigate}
						onTableOfContentsNavigate={props.onTableOfContentsNavigate}
						enablePairGainColumns={Boolean(
							props.pairGainColumnsByTestId[block.id]
						)}
						onPairGainColumnsToggle={props.onPairGainColumnsToggle}
					/>
				</li>
			))}
		</ul>
	);
}

interface RunReportContentItemProps {
	block: TestBlock;
	argValNavigationItems: ArgValNavigationItem[];
	onArgValNavigate: (id: string) => void;
	onTableOfContentsNavigate: () => void;
	enablePairGainColumns: boolean;
	onPairGainColumnsToggle: (id: string) => void;
}

function RunReportContentItem({
	block,
	argValNavigationItems,
	onArgValNavigate,
	onTableOfContentsNavigate,
	enablePairGainColumns,
	onPairGainColumnsToggle
}: RunReportContentItemProps) {
	const args = useMemo(
		() =>
			Object.entries(block.common_args).map(([name, value]) => ({
				name,
				value: value.toString(),
				className: 'bg-badge-1'
			})),
		[block.common_args]
	);

	const [params] = useSearchParams();
	const [offsetTop, setOffsetTop] = useState(0);
	const headerRef = useRef<HTMLDivElement | null>(null);
	// Rounded top corners only make sense while the header sits on its own card,
	// not while it is pinned under the report toolbar
	const { isSticky } = useIsSticky(headerRef, {
		offset: -(RUN_REPORT_STICKY_HEADER_HEIGHT + 1)
	});

	const handleRef = useCallback((node: HTMLDivElement | null) => {
		headerRef.current = node;
		setOffsetTop(RUN_REPORT_STICKY_HEADER_HEIGHT + (node?.clientHeight ?? 0));
	}, []);

	return (
		<div
			id={encodeURIComponent(block.id)}
			data-testid="run-report-test-block"
			data-report-item-id={block.id}
			className="flex flex-col bg-bg-primary rounded pl-1"
			data-offset={RUN_REPORT_STICKY_HEADER_HEIGHT}
		>
			{/* LEVEL 1 */}
			<CardHeader
				className={cn('sticky bg-bg-primary z-[10]', !isSticky && 'rounded-t')}
				style={{ top: RUN_REPORT_STICKY_HEADER_HEIGHT }}
				label={
					<LinkWithProject
						className="text-text-primary text-[0.75rem] font-semibold leading-[0.875rem] hover:underline"
						to={{
							search: params.toString(),
							hash: encodeURIComponent(block.id)
						}}
					>
						{block.label}
					</LinkWithProject>
				}
				ref={handleRef}
			>
				<div className="flex items-center gap-2">
					<Tooltip content="Return to Table of Contents (t)">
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
							<Kbd>t</Kbd>
						</ButtonTw>
					</Tooltip>
					<Tooltip
						content={
							enablePairGainColumns
								? 'Show columns in original order (p)'
								: 'Place gain columns next to their base columns (p)'
						}
					>
						<ButtonTw
							type="button"
							variant={enablePairGainColumns ? 'primary' : 'secondary'}
							size="xss"
							onClick={() => onPairGainColumnsToggle(block.id)}
						>
							<Icon name="Aggregation" size={16} className="mr-1.5" />
							<span className="mr-1.5">
								{enablePairGainColumns ? 'Unpair' : 'Pair'} Gain Columns
							</span>
							<Kbd>p</Kbd>
						</ButtonTw>
					</Tooltip>
				</div>
			</CardHeader>
			<div className="p-4">
				<RunReportArgs label="Common Arguments" items={args} />
			</div>
			<RunReportTestBlock
				enableChartView={block.enable_chart_view}
				enableTableView={block.enable_table_view}
				enablePairGainColumns={enablePairGainColumns}
				argsValBlocks={block.content}
				offsetTop={offsetTop}
				argValNavigationItems={argValNavigationItems}
				onArgValNavigate={onArgValNavigate}
			/>
		</div>
	);
}

export {
	NotProcessedPointsTable,
	ReportConfigurationFrame,
	RunReport,
	RunReportEmpty,
	RunReportError,
	RunReportLoading,
	RunReportTableOfContents
};
export type { TableOfContentsItem as RunReportTableOfContentsItem };
