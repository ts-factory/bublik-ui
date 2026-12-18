/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: 2026 OKTET LTD */
import { MouseEvent } from 'react';

import { useCopyToClipboard } from '@/shared/hooks';
import {
	Badge,
	BadgeVariants,
	cn,
	Icon,
	toast,
	Tooltip
} from '@/shared/tailwind-ui';
import { KEY_BADGE_CLASS } from '@/bublik/features/result-classification';

import { rowCornerLayer } from './run-comment-chip.component';

interface RunIdChipProps {
	runId: number;
	overHeader: boolean;
}

/**
 * The run's number on the row's top border over the Dates column, in the
 * sidebar's key chip face. A click copies the bare number. The chip sits on
 * an opaque backing so the row's border does not show through its wash.
 *
 * The button is a flex box: as a block, its line box would set the inline
 * badge on the text baseline, below the row's border, where the comment chip
 * is centred on it.
 */
function RunIdChip({ runId, overHeader }: RunIdChipProps) {
	const [, copy] = useCopyToClipboard();

	function handleClick(event: MouseEvent<HTMLButtonElement>) {
		// The row selects on a click.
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
				data-testid="run-id-chip"
				className={cn(
					'group absolute -top-2.5 left-1 flex rounded bg-bg-primary',
					'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/20',
					rowCornerLayer(overHeader)
				)}
				onClick={handleClick}
			>
				<Badge
					as="span"
					variant={BadgeVariants.Neutral}
					isInteractive
					className={cn(KEY_BADGE_CLASS, 'whitespace-nowrap')}
				>
					#{runId}
					{/*
					 * The copy icon of the session log's meta, set off from the
					 * number by a hairline, in on hover or focus. It opens from no
					 * width rather than taking its room hidden: the chip floats over
					 * the row, so growing moves nothing else.
					 */}
					<span
						aria-hidden
						className={cn(
							'inline-flex shrink-0 items-center gap-1 overflow-hidden transition-all',
							'ml-0 max-w-0 opacity-0',
							'group-hover:ml-1 group-hover:max-w-[20px] group-hover:opacity-100',
							'group-focus-visible:ml-1 group-focus-visible:max-w-[20px] group-focus-visible:opacity-100'
						)}
					>
						{/* In the colour of the chip's hovered border. */}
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

export { RunIdChip };
export type { RunIdChipProps };
