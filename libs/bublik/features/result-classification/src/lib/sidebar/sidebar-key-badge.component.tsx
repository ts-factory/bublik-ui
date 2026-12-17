/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: 2026 OKTET LTD */
import { MouseEvent, PointerEvent, useEffect, useState } from 'react';

import { useCopyToClipboard } from '@/shared/hooks';
import {
	Badge,
	BadgeVariants,
	Icon,
	Tooltip,
	cn,
	toast,
	useSidebar
} from '@/shared/tailwind-ui';

import { CLASSIFICATION_BADGE_CLASS } from '../classification/classification.constants';

/** Names the run beside its number: the entry itself only says "Run" or "Log". */
export function runKeyTooltip(runId: string, runName: string): string {
	return runName ? `Run #${runId}: ${runName}` : `Run #${runId}`;
}

/**
 * The key chip's face, for a `Neutral` badge: mono, unshouted, in the body
 * colour, with a faint outline that holds up on a highlighted row.
 */
export const KEY_BADGE_CLASS = cn(
	CLASSIFICATION_BADGE_CLASS,
	'py-0 px-1.5 leading-4 normal-case tracking-normal font-mono',
	'text-text-primary border-text-menu/15'
);

/** How long the copy icon stays a check mark after a copy. */
const COPIED_MS = 1500;

/**
 * The key's own face, a step tighter than the chip's: every pixel of padding
 * it gives up is room for the number in a row it shares with the entry's name.
 */
const SIDEBAR_KEY_CLASS = cn(KEY_BADGE_CLASS, 'px-1');

/**
 * Whether the badge's text overflows it. Measured in fractional pixels:
 * `scrollWidth` and `clientWidth` round, and a key wider than its box by a
 * fraction of a pixel already shows the ellipsis.
 */
function isTextCut(badge: HTMLElement): boolean {
	const text = badge.firstElementChild;
	if (!text) return false;
	const style = getComputedStyle(badge);
	const room =
		badge.getBoundingClientRect().width -
		parseFloat(style.borderLeftWidth) -
		parseFloat(style.borderRightWidth) -
		parseFloat(style.paddingLeft) -
		parseFloat(style.paddingRight);
	// A hundredth of a pixel of slack for layout rounding.
	return text.getBoundingClientRect().width > room + 0.01;
}

export interface SidebarKeyCopy {
	/** What lands on the clipboard: the bare key, without the drawn `#`. */
	value: string;
	/** Names it in the toast: `run ID`. */
	noun: string;
}

export interface SidebarKeyBadgeProps {
	/** The entity's key or number, as drawn: `E2E-146`, `#1234`. */
	label: string;
	/** Names the entity: the entry itself only says "Issue" or "Run". */
	tooltip: string;
	/** Struck through and faded, for an entity that is done with. */
	closed?: boolean;
	/**
	 * Makes a click on the key copy it instead of following the entry, with a
	 * copy icon on hover. Without it the key is a label, and a click on it
	 * follows the entry.
	 */
	copy?: SidebarKeyCopy;
	testId: string;
}

/**
 * The active entity's key at the right edge of a top-level sidebar entry, in
 * the key chip's mono face. It renders inside the entry's link. Faded out,
 * like the counts, when the sidebar is collapsed.
 */
export function SidebarKeyBadge({
	label,
	tooltip,
	closed = false,
	copy,
	testId
}: SidebarKeyBadgeProps) {
	const { isSidebarOpen } = useSidebar();
	const [, copyToClipboard] = useCopyToClipboard();
	const [isHovered, setIsHovered] = useState(false);
	const [isCut, setIsCut] = useState(false);
	const [isCopied, setIsCopied] = useState(false);

	useEffect(() => {
		if (!isCopied) return;
		const timeout = setTimeout(() => setIsCopied(false), COPIED_MS);
		return () => clearTimeout(timeout);
	}, [isCopied]);

	function handlePointerEnter(event: PointerEvent<HTMLElement>) {
		const badge = event.currentTarget;
		setIsCut(isTextCut(badge));
		setIsHovered(true);
	}

	function handleClick(event: MouseEvent<HTMLElement>) {
		if (!copy) return;
		// The key sits in the entry's link: copying is the whole click.
		event.preventDefault();
		event.stopPropagation();
		copyToClipboard(copy.value).then((isSuccess) => {
			if (isSuccess) {
				setIsCopied(true);
				toast.success(`Copied ${copy.noun} ${copy.value}`);
			} else {
				toast.error(`Failed to copy ${copy.noun}`);
			}
		});
	}

	// A key that copies opens on every hover, for its icon; a plain one only
	// when it is cut short, as one that fits has nothing more to show.
	const isOverlayShown = isSidebarOpen && isHovered && (Boolean(copy) || isCut);

	return (
		// `ml-auto` pushes the key to the edge, just left of the chevron.
		// `min-w-0` lets it truncate when the row runs short, as it does once
		// the sidebar grows a scrollbar: the entry's name keeps its width, and a
		// badge that could not shrink would ride over the chevron instead, taking
		// its right margin with it.
		<span className="relative ml-auto mr-1 flex min-w-0 max-w-[9rem] self-center">
			<Tooltip content={tooltip} side="right">
				<Badge
					as="span"
					variant={BadgeVariants.Neutral}
					// Sized like the count badges, with the faint outline they take
					// on the current item kept on always: the entry is highlighted
					// whenever one of its pages is open, and the key must hold up on
					// it either way. Right to left, so a key cut short loses its
					// head, not its tail: runs and issues of a project share their
					// leading digits, and it is the last ones that tell them apart.
					className={cn(
						SIDEBAR_KEY_CLASS,
						'block min-w-0 truncate transition-opacity [direction:rtl]',
						closed && 'line-through opacity-60',
						!isSidebarOpen && 'opacity-0'
					)}
					data-testid={testId}
					data-key-state={closed ? 'closed' : undefined}
					onPointerEnter={handlePointerEnter}
					onPointerLeave={() => setIsHovered(false)}
					onClick={copy ? handleClick : undefined}
				>
					{/* Isolated, so the key reads left to right in the RTL box. */}
					<bdi dir="ltr">{label}</bdi>
				</Badge>
			</Tooltip>
			{/*
			 * The whole key, on hover, faded in over the badge from its right edge,
			 * like the run number chip over a runs table row: it grows left over
			 * the entry's name and moves nothing. The number keeps the place it has
			 * in the badge, to the pixel: what the hover adds goes on its left,
			 * the head of a cut key and then the copy icon, set off by a hairline
			 * as on that chip. On an opaque backing, so the name
			 * does not show through a faded closed key. It takes no pointer: the
			 * hover and the click stay the badge's, and the `?` to its left is
			 * reached by leaving it.
			 */}
			{isSidebarOpen ? (
				<span
					aria-hidden
					data-testid={`${testId}-overlay`}
					data-key-overlay={isOverlayShown ? 'shown' : undefined}
					className={cn(
						'pointer-events-none absolute right-0 top-0 z-10 rounded bg-bg-primary',
						'transition-opacity duration-150',
						isOverlayShown ? 'opacity-100' : 'opacity-0'
					)}
				>
					<Badge
						as="span"
						variant={BadgeVariants.Neutral}
						className={cn(
							SIDEBAR_KEY_CLASS,
							'flex w-max items-center whitespace-nowrap',
							closed && 'opacity-60'
						)}
					>
						{copy ? (
							<>
								<Icon
									name={isCopied ? 'BoxCheckmark' : 'PaperStack'}
									size={14}
									className="mr-1 shrink-0 text-primary"
								/>
								{/* In the colour of the chip's hovered border. */}
								<span className="mr-1 h-3 w-px shrink-0 bg-text-menu/40" />
							</>
						) : null}
						<span className={cn(closed && 'line-through')}>{label}</span>
					</Badge>
				</span>
			) : null}
		</span>
	);
}
