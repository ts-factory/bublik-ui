/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: 2026 OKTET LTD */
import { useLayoutEffect, useRef, useState } from 'react';
import { To } from 'react-router-dom';

import {
	ButtonTw,
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuItem,
	DropdownMenuLabel,
	DropdownMenuSeparator,
	DropdownMenuTrigger,
	Icon,
	Separator
} from '@/shared/tailwind-ui';
import { LinkWithProject } from '@/bublik/features/projects';

import { fitRunTabs } from './run-tabs.utils';

/** `gap-1` between the tabs, which the fitting has to count. */
const TAB_GAP = 4;

interface RunTabsProps {
	runIds: readonly string[];
	selectedRunId: string;
	linkTo: (runId: string) => To;
	onSelect: (runId: string) => void;
}

/**
 * One tab per merged run. The tabs that do not fit the header fold into a
 * "+N" menu, so a long list of runs never pushes the run's actions off the
 * card; the selected run always keeps its tab.
 */
function RunTabs({ runIds, selectedRunId, linkTo, onSelect }: RunTabsProps) {
	const stripRef = useRef<HTMLDivElement>(null);
	const measureRef = useRef<HTMLDivElement>(null);
	const [visible, setVisible] = useState<number[] | null>(null);
	const [isMenuOpen, setIsMenuOpen] = useState(false);
	const selectedIndex = runIds.indexOf(selectedRunId);
	const runsKey = runIds.join(',');

	useLayoutEffect(() => {
		const strip = stripRef.current;
		const measure = measureRef.current;
		if (!strip || !measure) return;

		const update = () => {
			const tabs = measure.querySelectorAll<HTMLElement>(
				'[data-measure="tab"]'
			);
			const more = measure.querySelector<HTMLElement>('[data-measure="more"]');
			const next = fitRunTabs({
				tabWidths: Array.from(tabs, (tab) => tab.getBoundingClientRect().width),
				available: strip.getBoundingClientRect().width,
				gap: TAB_GAP,
				moreWidth: more?.getBoundingClientRect().width ?? 0,
				selectedIndex
			});

			setVisible((previous) =>
				previous && previous.join(',') === next.join(',') ? previous : next
			);
		};

		update();

		if (typeof ResizeObserver === 'undefined') return;

		// The strip resizes with the window and the header's other buttons; the
		// measured tabs resize once the font arrives.
		const observer = new ResizeObserver(update);
		observer.observe(strip);
		observer.observe(measure);

		return () => observer.disconnect();
	}, [runsKey, selectedIndex]);

	const shown = visible ?? runIds.map((_, index) => index);
	const hidden = runIds.filter((_, index) => !shown.includes(index));

	return (
		<div
			ref={stripRef}
			className="relative flex items-center gap-1 flex-1 min-w-0"
			data-testid="run-multiple-tabs"
		>
			{shown.map((index) => {
				const runId = runIds[index];

				return (
					<ButtonTw
						key={runId}
						variant="secondary"
						size="xss"
						rounded="md"
						state={selectedRunId === runId ? 'active' : 'default'}
						className="shrink-0 whitespace-nowrap"
						asChild
					>
						<LinkWithProject
							to={linkTo(runId)}
							onClick={() => onSelect(runId)}
							replace
						>
							<RunTabContent runId={runId} />
						</LinkWithProject>
					</ButtonTw>
				);
			})}
			{hidden.length ? (
				<DropdownMenu open={isMenuOpen} onOpenChange={setIsMenuOpen}>
					<DropdownMenuTrigger asChild>
						<ButtonTw
							variant="secondary"
							size="xss"
							rounded="md"
							state={isMenuOpen ? 'active' : 'default'}
							className="shrink-0 whitespace-nowrap"
							aria-label={`${hidden.length} more runs`}
						>
							<MoreRunsContent count={hidden.length} />
						</ButtonTw>
					</DropdownMenuTrigger>
					<DropdownMenuContent align="start">
						<DropdownMenuLabel>More runs</DropdownMenuLabel>
						<DropdownMenuSeparator />
						{hidden.map((runId) => (
							<DropdownMenuItem key={runId} asChild className="pl-2 gap-2">
								<LinkWithProject
									to={linkTo(runId)}
									onClick={() => onSelect(runId)}
									replace
								>
									<Icon name="Paper" size={16} className="text-primary" />
									<span className="tabular-nums">Run {runId}</span>
								</LinkWithProject>
							</DropdownMenuItem>
						))}
					</DropdownMenuContent>
				</DropdownMenu>
			) : null}
			{/* Every tab laid out off-screen, so the strip knows each one's width
			    before deciding which of them fit. */}
			<div
				ref={measureRef}
				className="absolute left-0 top-0 flex gap-1 w-max invisible pointer-events-none"
				aria-hidden
			>
				{runIds.map((runId) => (
					<ButtonTw
						key={runId}
						variant="secondary"
						size="xss"
						rounded="md"
						className="shrink-0 whitespace-nowrap"
						data-measure="tab"
						asChild
					>
						<span>
							<RunTabContent runId={runId} />
						</span>
					</ButtonTw>
				))}
				<ButtonTw
					variant="secondary"
					size="xss"
					rounded="md"
					className="shrink-0 whitespace-nowrap"
					data-measure="more"
					asChild
				>
					<span>
						<MoreRunsContent count={Math.max(runIds.length - 1, 1)} />
					</span>
				</ButtonTw>
			</div>
		</div>
	);
}

function RunTabContent({ runId }: { runId: string }) {
	return (
		<>
			<Icon name="Paper" className="size-5 mr-1.5" />
			<span className="tabular-nums">Run {runId}</span>
		</>
	);
}

function MoreRunsContent({ count }: { count: number }) {
	return (
		<>
			<span className="tabular-nums">+{count}</span>
			<Separator className="mx-1.5 h-3.5" orientation="vertical" />
			<Icon name="ArrowShortTop" size={18} className="rotate-180" />
		</>
	);
}

export { RunTabs };
export type { RunTabsProps };
