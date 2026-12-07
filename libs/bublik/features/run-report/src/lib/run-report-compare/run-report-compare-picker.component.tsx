/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: 2026 OKTET LTD */
import { MouseEvent, useEffect, useState } from 'react';
import { format, isThisYear } from 'date-fns';

import { useCopyToClipboard } from '@/shared/hooks';
import { RUN_STATUS } from '@/shared/types';
import {
	Badge,
	BadgeVariants,
	Command,
	CommandGroup,
	CommandItem,
	CommandList,
	ConclusionHoverCard,
	Icon,
	Skeleton,
	Tooltip,
	cn,
	getRunStatusInfo,
	toast
} from '@/shared/tailwind-ui';

import { getCardColumns } from './run-report-compare-picker.utils';
import type {
	PickerCardColumns,
	PickerRun,
	PickerTyped,
	PickerTypedStatus
} from './run-report-compare-picker.utils';

const MAX_CARD_TAGS = 2;
/** The cmdk value of the row for the run the search names. */
const TYPED_RUN_VALUE = 'typed-run';

/** Short enough to keep on one line: "Apr 24, 12:09", with the year if not this one. */
function formatRunStart(start: string): string {
	const date = new Date(start);

	if (Number.isNaN(date.getTime())) return start;

	return format(date, isThisYear(date) ? 'MMM d, HH:mm' : 'MMM d, yyyy HH:mm');
}

const cardsGroupStyles = cn(
	'p-2',
	'[&_[cmdk-group-heading]]:px-1 [&_[cmdk-group-heading]]:pb-1.5 [&_[cmdk-group-heading]]:text-[0.625rem] [&_[cmdk-group-heading]]:font-semibold [&_[cmdk-group-heading]]:uppercase [&_[cmdk-group-heading]]:leading-[0.875rem] [&_[cmdk-group-heading]]:tracking-wide [&_[cmdk-group-heading]]:text-text-menu',
	'[&_[cmdk-group-items]]:flex [&_[cmdk-group-items]]:flex-col [&_[cmdk-group-items]]:gap-1.5'
);
const CARD_HEIGHT = 'h-[5rem]';
// As a row of the runs table: outlined when pointed at, tinted when chosen.
const choiceStyles =
	'cursor-pointer rounded-md border border-border-primary bg-bg-primary transition-colors hover:border-primary data-[selected=true]:border-primary data-[selected=true]:bg-primary-wash data-[selected=true]:text-text-primary';
// The card's own face is its body: the stripe has no outline, as on the
// runs page.
const cardItemStyles = cn(
	CARD_HEIGHT,
	'group flex cursor-pointer items-stretch rounded bg-transparent p-0 data-[selected=true]:bg-transparent data-[selected=true]:text-text-primary'
);
const cardBodyStyles = cn(
	'flex min-w-0 flex-1 items-center rounded-r border-y border-r border-border-primary bg-bg-primary py-2 pl-2 pr-2.5 transition-colors',
	'group-hover:border-primary group-data-[selected=true]:border-primary group-data-[selected=true]:bg-primary-wash'
);
const cardLabelStyles = 'text-text-menu';
/**
 * The face of the runs table's run ID chip: the sidebar's key chip, mono and
 * unshouted, with a faint outline.
 */
const RUN_ID_CHIP_CLASS =
	'whitespace-nowrap py-0 px-1.5 font-mono text-[0.6875rem] leading-4 normal-case tracking-normal text-text-primary border-text-menu/15';

interface RunPickerCardProps {
	item: PickerRun;
	/**
	 * How wide the numbers of the listed cards get, so that each card keeps
	 * them close together and they still line up from card to card.
	 */
	columns?: PickerCardColumns;
}

/**
 * A run to compare with, as a selected run of the runs page: its conclusion
 * as the stripe on the left, then what tells it apart, a line each: its number
 * to copy with when and how long it ran, how its tests went, and the tags the
 * open run does not have. Every card is the same height and every line keeps
 * to one line.
 */
function RunPickerCard(props: RunPickerCardProps) {
	const { item, columns = getCardColumns([item]) } = props;
	const { run, differingTags, startedRelative, duration } = item;
	const { stats } = run;
	const when = [duration, startedRelative].filter(Boolean);

	return (
		<>
			<ConclusionStripe
				conclusion={run.conclusion}
				conclusionReason={run.conclusion_reason}
			/>
			<div className={cardBodyStyles}>
				<dl className="grid min-w-0 flex-1 grid-cols-[2.25rem,minmax(0,1fr)] items-center gap-x-2 gap-y-1.5 text-[0.6875rem] font-medium leading-[0.875rem]">
					<dt className={cardLabelStyles}>Run:</dt>
					<dd className="flex min-w-0 items-center gap-2">
						<span
							className="flex shrink-0 font-mono"
							// The chip's digits and "#", its padding and its outline.
							style={{ minWidth: `calc(${columns.idDigits + 1}ch + 0.875rem)` }}
						>
							<RunIdCopyChip runId={run.id} />
						</span>
						<span className="min-w-0 truncate" title={run.start}>
							{formatRunStart(run.start)}
							{when.map((part) => (
								<span key={part} className="text-text-menu">
									{' · '}
									{part}
								</span>
							))}
						</span>
					</dd>
					<dt className={cardLabelStyles}>Tests:</dt>
					<dd className="min-w-0">
						<RunResults
							total={stats.tests_total}
							ok={stats.tests_total_ok}
							nok={stats.tests_total_nok}
							okPercent={stats.tests_total_ok_percent}
							nokPercent={stats.tests_total_nok_percent}
							columns={columns}
						/>
					</dd>
					<dt className={cardLabelStyles}>Tags:</dt>
					<dd className="min-w-0">
						<RunTagDiff tags={differingTags} />
					</dd>
				</dl>
			</div>
		</>
	);
}

interface ConclusionStripeProps {
	conclusion: RUN_STATUS;
	conclusionReason?: string | null;
}

/** The conclusion's colour and icon, as on a selected run of the runs page. */
function ConclusionStripe({
	conclusion,
	conclusionReason
}: ConclusionStripeProps) {
	const { icon, bg, color } = getRunStatusInfo(conclusion);

	return (
		<ConclusionHoverCard
			conclusion={conclusion}
			conclusionReason={conclusionReason}
			side="left"
			align="start"
		>
			<div
				className={cn(
					'grid shrink-0 place-items-center rounded-l px-0.5',
					bg,
					color
				)}
				data-testid="run-report-compare-picker-conclusion"
				data-conclusion={conclusion}
			>
				{icon}
			</div>
		</ConclusionHoverCard>
	);
}

/**
 * The run's number as on the runs table: a click copies it instead of picking
 * the run, the copy icon slides in on hover.
 */
function RunIdCopyChip({ runId }: { runId: number }) {
	const [, copy] = useCopyToClipboard();

	function handleClick(event: MouseEvent<HTMLButtonElement>) {
		// The card picks the run on a click.
		event.stopPropagation();
		copy(String(runId)).then((isSuccess) => {
			if (isSuccess) {
				toast.success(`Copied run ID ${runId}`);
			} else {
				toast.error('Failed to copy run ID');
			}
		});
	}

	return (
		<Tooltip content="Copy run ID">
			<button
				type="button"
				aria-label={`Copy run ID ${runId}`}
				className="group shrink-0 rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/20"
				onClick={handleClick}
				onPointerDown={(event) => event.stopPropagation()}
				data-testid="run-report-compare-picker-run-id"
			>
				<Badge
					as="span"
					variant={BadgeVariants.Neutral}
					isInteractive
					className={RUN_ID_CHIP_CLASS}
				>
					#{runId}
					<span
						aria-hidden
						className={cn(
							'inline-flex shrink-0 items-center gap-1 overflow-hidden transition-all',
							'ml-0 max-w-0 opacity-0',
							'group-hover:ml-1 group-hover:max-w-[20px] group-hover:opacity-100',
							'group-focus-visible:ml-1 group-focus-visible:max-w-[20px] group-focus-visible:opacity-100'
						)}
					>
						<span className="h-3 w-px shrink-0 bg-text-menu/40" />
						<Icon
							name="PaperStack"
							size={14}
							className="shrink-0 text-primary"
						/>
					</span>
				</Badge>
			</button>
		</Tooltip>
	);
}

interface RunResultsProps {
	total: number;
	ok: number;
	nok: number;
	okPercent: number;
	nokPercent: number;
	columns: PickerCardColumns;
}

interface ResultBadgeProps {
	label: string;
	count: number;
	/** How many digits the count takes on the widest of the listed cards. */
	digits: number;
	percent?: number;
	className: string;
}

/**
 * One count of the runs table's statistic summary, in its colour: the label,
 * the count and its share, ruled apart. As wide on every card, so the badges
 * line up from card to card.
 */
function ResultBadge(props: ResultBadgeProps) {
	const { label, count, digits, percent, className } = props;
	const columns = [
		'auto',
		`${digits + 0.75}ch`,
		...(percent === undefined ? [] : ['5ch'])
	];

	return (
		<span
			className={cn(
				'inline-grid shrink-0 gap-x-1 whitespace-nowrap rounded px-1 text-[0.6875rem] font-medium leading-4 tabular-nums text-text-primary',
				className
			)}
			style={{ gridTemplateColumns: columns.join(' ') }}
			data-testid="run-report-compare-picker-result"
			data-result={label.toLowerCase()}
		>
			<span>{label}:</span>
			<span className="border-l border-gray-500/30 text-right">{count}</span>
			{percent === undefined ? null : (
				<span className="border-l border-gray-500/30 text-right">
					{Math.round(percent)}%
				</span>
			)}
		</span>
	);
}

/**
 * How the tests of a run went, as the statistic summary of the runs table:
 * the total, the passed and the failed, each a badge of its colour.
 */
function RunResults(props: RunResultsProps) {
	const { total, ok, nok, okPercent, nokPercent, columns } = props;

	return (
		<div
			className="flex min-w-0 items-center gap-1 overflow-hidden"
			title={`${total} tests: ${ok} as expected, ${nok} not`}
		>
			<ResultBadge
				label="Total"
				count={total}
				digits={columns.totalDigits}
				className="bg-badge-9"
			/>
			<ResultBadge
				label="OK"
				count={ok}
				digits={columns.okDigits}
				percent={okPercent}
				className="bg-badge-3"
			/>
			<ResultBadge
				label="NOK"
				count={nok}
				digits={columns.nokDigits}
				percent={nokPercent}
				className="bg-badge-5"
			/>
		</div>
	);
}

/** The tags that set a run apart from the open one; the shared ones are noise. */
function RunTagDiff({ tags }: { tags: string[] }) {
	if (!tags.length) {
		return <span className="truncate text-text-menu">Same as this run</span>;
	}

	return (
		<ul className="flex min-w-0 items-center gap-1 overflow-hidden">
			{tags.slice(0, MAX_CARD_TAGS).map((tag) => (
				<li key={tag} className="min-w-0 max-w-[11rem]" title={tag}>
					<Badge className="max-w-full bg-badge-1 py-0">
						<span className="truncate text-[0.625rem] font-medium leading-4">
							{tag}
						</span>
					</Badge>
				</li>
			))}
			{tags.length > MAX_CARD_TAGS ? (
				<li
					className="shrink-0 text-text-menu"
					title={tags.slice(MAX_CARD_TAGS).join('\n')}
				>
					+{tags.length - MAX_CARD_TAGS}
				</li>
			) : null}
		</ul>
	);
}

/** Why the run the search names cannot be compared with. */
const TYPED_RUN_NOTES: Partial<
	Record<PickerTypedStatus, (runId?: number) => string>
> = {
	'no-report': (runId) => `Run ${runId} has no such report to compare with`,
	missing: (runId) => `Run ${runId} was not found`,
	current: () => 'That is the report you have open',
	'no-run': () => 'No run found in that link'
};

interface TypedRunRowProps {
	typed: PickerTyped;
	onPick: (runId: number) => void;
}

/**
 * The run the search names by its ID or a pasted link when it is not among the
 * listed ones: to compare with once it is known to have the same report, or a
 * note saying why it cannot be.
 */
function TypedRunRow({ typed, onPick }: TypedRunRowProps) {
	const { runId, status } = typed;
	const note = TYPED_RUN_NOTES[status];

	if (note) {
		return (
			<p
				role="status"
				className="mx-2 mt-2 flex min-h-9 items-center gap-2 rounded-md bg-primary-wash/60 px-3 py-2 text-[0.75rem] font-medium leading-4 text-text-menu"
				data-testid="run-report-compare-picker-note"
				data-status={status}
			>
				<Icon
					name="InformationCircleExclamationMark"
					size={16}
					className="shrink-0"
				/>
				{note(runId)}
			</p>
		);
	}

	const isChecking = status === 'checking';

	return (
		<CommandGroup className="p-2 pb-0">
			<CommandItem
				value={TYPED_RUN_VALUE}
				className={cn(choiceStyles, 'h-9 gap-2 px-3')}
				onSelect={() => {
					if (!isChecking && runId !== undefined) onPick(runId);
				}}
				aria-busy={isChecking}
				data-testid="run-report-compare-picker-submit"
				data-status={status}
			>
				{isChecking ? (
					<Icon
						name="ProgressIndicator"
						size={16}
						className="shrink-0 animate-spin text-primary"
					/>
				) : (
					<Icon
						name="SwapArrows"
						size={16}
						className="shrink-0 rotate-90 text-primary"
					/>
				)}
				<span className="text-[0.75rem] font-medium leading-4">
					{isChecking ? 'Checking' : 'Compare with'}
					{runId === undefined ? ' the link' : ' run '}
					<span className="font-semibold tabular-nums">{runId}</span>
					{isChecking ? '…' : null}
				</span>
			</CommandItem>
		</CommandGroup>
	);
}

interface RunPickerCommandProps {
	query: string;
	onQueryChange: (query: string) => void;
	/** Set when the search names a run by its ID or a pasted link. */
	typed?: PickerTyped;
	suggested?: PickerRun;
	runs: PickerRun[];
	/** The widths the cards share; the ones of the listed runs by default. */
	columns?: PickerCardColumns;
	/** How many runs are offered, and how many the project has besides. */
	listedCount?: number;
	totalCount?: number;
	isLoading: boolean;
	onPick: (runId: number) => void;
}

/**
 * Pick a run by searching its ID, tags or date, or by pasting a link to it or
 * to its report. The previous run of the same setup comes first, since that is
 * what a report is usually checked against.
 */
function RunPickerCommand(props: RunPickerCommandProps) {
	const { query, typed, suggested, runs, isLoading } = props;
	const { onQueryChange, onPick } = props;
	const listed = suggested ? [suggested, ...runs] : runs;
	// The named run goes first when it is listed, as its card says more than
	// a row with its number would.
	const named = listed.find((item) => item.run.id === typed?.runId);
	const cards = named
		? [named, ...listed.filter((item) => item !== named)]
		: listed;
	const typedRow = named ? undefined : typed;
	const columns = props.columns ?? getCardColumns(cards);
	const { listedCount = 0, totalCount = 0 } = props;
	// The suggested run is not the latest one: it is told apart from the rest
	const groups = (
		suggested && cards[0] === suggested
			? [
					{ heading: 'Suggested', items: [suggested] },
					{ heading: 'Latest runs', items: cards.slice(1) }
			  ]
			: [
					{
						heading: query.trim() ? 'Matching runs' : 'Latest runs',
						items: cards
					}
			  ]
	).filter((group) => group.items.length > 0);
	const isEmpty = !isLoading && !cards.length && !typed;
	// A note is not a choice: only the run to compare with can be selected.
	const isTypedSelectable =
		typedRow?.status === 'checking' || typedRow?.status === 'comparable';
	const firstValue = isTypedSelectable
		? TYPED_RUN_VALUE
		: cards[0]
		? String(cards[0].run.id)
		: '';
	const [selectedValue, setSelectedValue] = useState(firstValue);

	// The list is filtered here, not by cmdk, so it would keep pointing at a
	// run the search dropped: start each search from its first result.
	useEffect(() => setSelectedValue(firstValue), [firstValue]);

	return (
		<Command
			shouldFilter={false}
			loop
			value={selectedValue}
			onValueChange={setSelectedValue}
			className="rounded-lg bg-bg-elevated"
		>
			<label className="flex items-center gap-2 border-b border-border-primary px-3">
				<Icon
					name="MagnifyingGlass"
					size={16}
					className="shrink-0 text-text-menu"
				/>
				<input
					autoFocus
					value={query}
					onChange={(event) => onQueryChange(event.target.value)}
					placeholder="Search runs, or paste a run ID or report link"
					aria-label="Search the run to compare with"
					className="h-10 w-full border-none bg-transparent p-0 text-xs text-text-primary outline-none placeholder:text-text-menu focus:ring-0"
					data-testid="run-report-compare-picker-input"
				/>
			</label>
			<CommandList className="max-h-[24rem] overflow-y-auto">
				{typedRow ? <TypedRunRow typed={typedRow} onPick={onPick} /> : null}
				{typedRow && !cards.length && !isLoading ? (
					<div className="h-2" />
				) : null}
				{isLoading ? (
					<div className="flex flex-col gap-1.5 p-2">
						{Array.from({ length: 4 }, (_, index) => (
							<Skeleton key={index} className={cn(CARD_HEIGHT, 'rounded-md')} />
						))}
					</div>
				) : null}
				{groups.map((group, idx) => (
					<CommandGroup
						key={group.heading}
						heading={group.heading}
						className={cn(cardsGroupStyles, idx > 0 && 'pt-0')}
					>
						{group.items.map((item) => (
							<CommandItem
								key={item.run.id}
								value={String(item.run.id)}
								className={cardItemStyles}
								onSelect={() => onPick(item.run.id)}
								data-testid="run-report-compare-picker-run"
								data-run-id={item.run.id}
							>
								<RunPickerCard item={item} columns={columns} />
							</CommandItem>
						))}
					</CommandGroup>
				))}
				{cards.length && totalCount > listedCount ? (
					<p
						className="px-3 pb-3 pt-1 text-center text-[0.625rem] font-medium leading-[0.875rem] text-text-menu"
						data-testid="run-report-compare-picker-limit"
					>
						{query.trim() ? 'Searched' : 'These are'} the latest {listedCount}{' '}
						of {totalCount.toLocaleString('en-US')} runs. For an older one, type
						its ID or paste a link.
					</p>
				) : null}
				{isEmpty ? (
					<p className="px-3 py-6 text-center text-[0.6875rem] font-medium leading-4 text-text-menu">
						{query.trim()
							? 'No run among the latest ones matches. Type a run ID to compare with any run.'
							: 'No other runs found'}
					</p>
				) : null}
			</CommandList>
			<div className="flex items-center justify-between gap-3 border-t border-border-primary px-3 py-2 text-[0.625rem] font-medium leading-[0.875rem] text-text-menu">
				<span className="truncate">
					Shows what changed since the run you pick
				</span>
				<span className="flex shrink-0 items-center gap-1">
					<kbd className="rounded border border-border-primary px-1 font-sans">
						↑↓
					</kbd>
					move
					<kbd className="ml-1 rounded border border-border-primary px-1 font-sans">
						↵
					</kbd>
					compare
				</span>
			</div>
		</Command>
	);
}

export { RunPickerCard, RunPickerCommand, RunTagDiff };
