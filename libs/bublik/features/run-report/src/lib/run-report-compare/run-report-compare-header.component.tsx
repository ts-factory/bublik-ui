/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: 2026 OKTET LTD */
import { useMemo, useState } from 'react';
import { useLocation } from 'react-router-dom';

import { routes } from '@/router';
import type { RunDetailsAPIResponse } from '@/shared/types';
import {
	Badge,
	ButtonTw,
	CardHeader,
	ConclusionBadge,
	Icon,
	SegmentedTabs,
	Separator,
	Skeleton,
	Tooltip,
	cn
} from '@/shared/tailwind-ui';
import { parseDetailDate } from '@/shared/utils';
import { CopyShortUrlButtonContainer } from '@/bublik/features/copy-url';
import { LinkWithProject } from '@/bublik/features/projects';

import { COMPARE_THRESHOLDS } from './run-report-compare.utils';
import {
	getCompareTagsDiff,
	getRunsDistance
} from './run-report-compare-header.utils';

function getReportUrl(runId: number, configId: number, baseRunId?: number) {
	const base = baseRunId === undefined ? '' : `&base=${baseRunId}`;

	return `/runs/${runId}/report/?config=${configId}${base}`;
}

/**
 * The same comparison the other way round. Its records have the same ids, so
 * the threshold, the filter and the charts picked for stacking all stay.
 */
function getSwappedSearch(search: string, baseRunId: number): string {
	const params = new URLSearchParams(search);
	params.set('base', String(baseRunId));

	return `?${params.toString()}`;
}

interface RunReportCompareHeaderProps {
	configId: number;
	baseRunId: number;
	targetRunId: number;
	baseDetails?: RunDetailsAPIResponse;
	targetDetails?: RunDetailsAPIResponse;
	threshold: number;
	onThresholdChange: (threshold: number) => void;
	changedOnly: boolean;
	onChangedOnlyChange: (changedOnly: boolean) => void;
}

function RunReportCompareHeader(props: RunReportCompareHeaderProps) {
	const { configId, baseRunId, targetRunId, threshold, changedOnly } = props;
	const { search } = useLocation();
	const thresholds = COMPARE_THRESHOLDS.includes(
		threshold as (typeof COMPARE_THRESHOLDS)[number]
	)
		? COMPARE_THRESHOLDS
		: [...COMPARE_THRESHOLDS, threshold].sort((a, b) => a - b);

	return (
		<>
			{/* -mb-1 cancels the column gap so the bar stays flush on the runs card */}
			<div className="sticky top-0 z-20 -mb-1">
				<div className="rounded-t bg-bg-primary">
					<CardHeader
						label={
							<span className="text-[0.75rem] font-semibold leading-[0.875rem] text-text-primary">
								Report Comparison
							</span>
						}
					>
						<div className="flex items-center gap-2">
							<Tooltip content="A change smaller than this is not counted as one">
								<span className="text-[0.6875rem] font-medium leading-[0.875rem] text-text-menu">
									Threshold
								</span>
							</Tooltip>
							<SegmentedTabs
								aria-label="Change threshold"
								value={String(threshold)}
								onChange={(value) => props.onThresholdChange(Number(value))}
								items={thresholds.map((value) => ({
									value: String(value),
									label: `±${value}%`
								}))}
							/>
							<Tooltip content="Hide the records that are the same in both runs">
								<ButtonTw
									type="button"
									variant={changedOnly ? 'primary' : 'secondary'}
									size="xss"
									aria-pressed={changedOnly}
									data-testid="run-report-compare-changed-only"
									onClick={() => props.onChangedOnlyChange(!changedOnly)}
								>
									<Icon name="Filter" size={16} className="mr-1.5" />
									Differences Only
								</ButtonTw>
							</Tooltip>
							<Separator orientation="vertical" className="h-5" />
							<Tooltip content="Count the changes the other way round">
								<ButtonTw asChild variant="secondary" size="xss">
									<LinkWithProject
										to={{
											pathname: `/runs/${baseRunId}/report/`,
											search: getSwappedSearch(search, targetRunId)
										}}
										data-testid="run-report-compare-swap"
									>
										<Icon name="SwapArrows" size={16} className="mr-1.5" />
										Swap
									</LinkWithProject>
								</ButtonTw>
							</Tooltip>
							<ButtonTw asChild variant="secondary" size="xss">
								<LinkWithProject
									to={getReportUrl(targetRunId, configId)}
									data-testid="run-report-compare-exit"
								>
									<Icon name="CrossSimple" size={16} className="mr-1.5" />
									Stop Comparing
								</LinkWithProject>
							</ButtonTw>
							<Separator orientation="vertical" className="h-5" />
							<CopyShortUrlButtonContainer />
						</div>
					</CardHeader>
				</div>
			</div>
			<div className="rounded-b bg-bg-primary">
				{/* One grid for both runs, so what they have lines up */}
				<ul className="grid grid-cols-[max-content_max-content_max-content_max-content_minmax(0,1fr)_max-content] gap-x-4 max-lg:block">
					<CompareRun
						side="base"
						runId={baseRunId}
						configId={configId}
						details={props.baseDetails}
					/>
					<CompareRun
						side="target"
						runId={targetRunId}
						configId={configId}
						details={props.targetDetails}
						distance={getRunsDistance(
							props.baseDetails?.start,
							props.targetDetails?.start
						)}
					/>
				</ul>
				<CompareTags
					base={props.baseDetails?.important_tags}
					target={props.targetDetails?.important_tags}
				/>
			</div>
		</>
	);
}

const labelStyles =
	'w-20 shrink-0 text-[0.6875rem] font-semibold uppercase leading-[0.875rem] text-text-menu';
const tagStyles = 'text-[0.625rem] font-medium leading-[1.125rem]';

interface CompareRunProps {
	side: 'base' | 'target';
	runId: number;
	configId: number;
	details?: RunDetailsAPIResponse;
	/** How far the run is from the other one, e.g. `2 days later`. */
	distance?: string | null;
}

function CompareRun(props: CompareRunProps) {
	const { side, runId, configId, details, distance } = props;

	return (
		<li
			className="col-span-full grid grid-cols-subgrid items-center border-b border-border-primary px-4 py-2 last:border-b-0 max-lg:flex max-lg:flex-wrap max-lg:gap-x-4 max-lg:gap-y-1.5"
			data-testid="run-report-compare-run"
			data-side={side}
		>
			<Tooltip
				content={
					side === 'base'
						? 'The run the changes are counted from'
						: 'The run the changes are counted towards'
				}
			>
				<span className={cn(labelStyles, 'flex items-center gap-2')}>
					<svg width="18" height="6" aria-hidden="true">
						<line
							x1="0"
							y1="3"
							x2="18"
							y2="3"
							stroke="currentColor"
							strokeWidth={side === 'base' ? 1.5 : 2}
							strokeDasharray={side === 'base' ? '4 3' : undefined}
						/>
					</svg>
					{side}
				</span>
			</Tooltip>
			{details ? (
				<>
					<span className="flex items-center gap-2 whitespace-nowrap">
						<LinkWithProject
							to={routes.run({ runId })}
							className="text-[0.75rem] font-semibold leading-[0.875rem] text-text-primary underline decoration-border-separator underline-offset-[3px] hover:text-primary"
						>
							Run {runId}
						</LinkWithProject>
						<span className="text-[0.6875rem] font-medium leading-[0.875rem] text-text-menu">
							{details.main_package}
						</span>
					</span>
					<span className="whitespace-nowrap text-[0.6875rem] font-medium leading-[0.875rem] text-text-menu">
						{parseDetailDate(details.start)}
						{distance ? (
							<span
								className="font-semibold text-text-primary"
								data-testid="run-report-compare-distance"
							>
								{' '}
								&middot; {distance}
							</span>
						) : null}
					</span>
					<span className="flex">
						<ConclusionBadge status={details.conclusion} />
					</span>
				</>
			) : (
				<Skeleton className="col-span-3 h-5 w-80 rounded" />
			)}
			{/* Takes the room that is left, which puts the links at the end */}
			<span className="max-lg:hidden" aria-hidden="true" />
			<div className="flex shrink-0 items-center gap-2 max-lg:ml-auto">
				<ButtonTw asChild variant="secondary" size="xss">
					<LinkWithProject to={routes.run({ runId })}>
						<Icon name="BoxArrowRight" className="mr-1.5" />
						Run
					</LinkWithProject>
				</ButtonTw>
				<ButtonTw asChild variant="secondary" size="xss">
					<LinkWithProject to={getReportUrl(runId, configId)}>
						<Icon name="LineChartSingle" size={24} className="mr-1.5" />
						Report
					</LinkWithProject>
				</ButtonTw>
			</div>
		</li>
	);
}

interface CompareTagsProps {
	base?: string[];
	target?: string[];
}

/**
 * The tags of the two runs as a comparison: every tag that differs once, from
 * its value in the base run to its value in the target one, and the tags the
 * runs share behind a count.
 */
function CompareTags({ base, target }: CompareTagsProps) {
	const [isSameOpen, setIsSameOpen] = useState(false);
	const diff = useMemo(
		() => (base && target ? getCompareTagsDiff(base, target) : undefined),
		[base, target]
	);

	if (base && target && !base.length && !target.length) return null;

	const differs = diff
		? diff.changed.length + diff.onlyBase.length + diff.onlyTarget.length
		: 0;
	const same = diff?.shared.length ?? 0;
	const only = [
		...(diff?.onlyBase ?? []).map((tag) => ({ tag, side: 'base' })),
		...(diff?.onlyTarget ?? []).map((tag) => ({ tag, side: 'target' }))
	];

	return (
		<div
			className="flex items-start gap-4 border-t border-border-primary px-4 py-2"
			data-testid="run-report-compare-tags"
		>
			<span className={cn(labelStyles, 'flex min-h-[1.375rem] items-center')}>
				Tags
			</span>
			{diff ? (
				<ul className="flex min-w-0 flex-1 flex-wrap items-center gap-1.5">
					{differs ? (
						<li
							className={cn(
								tagStyles,
								'border border-transparent py-px text-text-menu'
							)}
							aria-hidden="true"
						>
							base &rarr; target
						</li>
					) : (
						<li
							className="text-[0.6875rem] font-medium leading-[0.875rem] text-text-menu"
							data-testid="run-report-compare-tags-match"
						>
							The tags are the same in both runs.
						</li>
					)}
					{diff.changed.map((change) => (
						<li
							key={change.key}
							className={cn(
								tagStyles,
								'inline-flex max-w-full overflow-hidden rounded border border-border-primary'
							)}
							data-testid="run-report-compare-tag-change"
							data-key={change.key}
						>
							<span className="whitespace-nowrap bg-badge-0 px-2 py-px text-text-menu">
								{change.key}
							</span>
							<span className="flex min-w-0 flex-wrap gap-x-1.5 px-2 py-px [overflow-wrap:anywhere]">
								<span className="text-text-menu">
									<span className="sr-only">base </span>
									{change.base}
								</span>
								<span className="text-text-menu" aria-hidden="true">
									&rarr;
								</span>
								<span className="font-bold text-text-primary">
									<span className="sr-only">target </span>
									{change.target}
								</span>
							</span>
						</li>
					))}
					{only.map(({ tag, side }) => (
						<li
							key={`${side}-${tag}`}
							className={cn(
								tagStyles,
								'inline-flex max-w-full overflow-hidden rounded border border-dashed border-border-separator'
							)}
							data-testid="run-report-compare-tag-only"
							data-side={side}
						>
							<span className="bg-badge-0 px-2 py-px text-text-menu [overflow-wrap:anywhere]">
								{tag}
							</span>
							<span className="whitespace-nowrap px-2 py-px text-text-menu">
								only in {side}
							</span>
						</li>
					))}
					{same ? (
						<li className="flex">
							{/* The box of a tag, so its text is on their line */}
							<button
								type="button"
								className={cn(
									tagStyles,
									'rounded border border-transparent px-1.5 py-px font-semibold text-primary hover:bg-primary-wash'
								)}
								aria-expanded={isSameOpen}
								data-testid="run-report-compare-tags-same"
								onClick={() => setIsSameOpen((open) => !open)}
							>
								{isSameOpen
									? `Hide the ${same} same`
									: differs
									? `${same} same in both`
									: `Show the ${same} tags`}
							</button>
						</li>
					) : null}
					{isSameOpen && same ? (
						<li className="basis-full">
							<ul className="flex flex-wrap items-center gap-1">
								{diff.shared.map((tag) => (
									<li key={tag}>
										<Badge className="border-border-primary bg-transparent text-text-menu">
											<span className={tagStyles}>{tag}</span>
										</Badge>
									</li>
								))}
							</ul>
						</li>
					) : null}
				</ul>
			) : (
				<Skeleton className="h-5 w-80 rounded" />
			)}
		</div>
	);
}

export { RunReportCompareHeader, getReportUrl };
