/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: 2024-2026 OKTET LTD */
import { useState } from 'react';

import {
	DESCRIPTION_MARKDOWN_CLASS,
	DESCRIPTION_SURFACE_CLASS,
	DescriptionPanel
} from '@/bublik/features/result-classification';
import {
	cn,
	Icon,
	Markdown,
	Popover,
	PopoverContent,
	PopoverTrigger
} from '@/shared/tailwind-ui';

import { CellCardRunLink } from './cell-card-link.component';

/**
 * Whether a column holds the run comments. The dashboard does not say which
 * meta category a column shows, so the column is known by its name: `Notes`.
 */
export const isNotesColumn = (key: string, name: string): boolean =>
	[key, name].some((label) => label.trim().toLowerCase() === 'notes');

export interface CellNoteButtonProps {
	value: string | number;
	heading?: string;
	runId?: number;
}

/**
 * A run comment in the Notes column, as a button that opens it in a popover
 * headed by the column, with the `dashboard-notes-button` flag on
 * (Settings → Beta).
 */
export function CellNoteButton({ value, heading, runId }: CellNoteButtonProps) {
	const [open, setOpen] = useState(false);
	const title = heading ?? 'Notes';

	return (
		<Popover open={open} onOpenChange={setOpen}>
			<PopoverTrigger
				aria-label={`Show ${title}`}
				className={cn(
					'grid p-1 transition-colors rounded-md place-items-center text-primary hover:bg-primary-wash',
					open && 'bg-primary text-white hover:bg-primary hover:text-white'
				)}
				data-testid="dashboard-note-button"
			>
				<Icon name="PaperText" size={16} />
			</PopoverTrigger>
			<PopoverContent
				portal
				align="start"
				sideOffset={4}
				collisionPadding={8}
				className={cn(
					DESCRIPTION_SURFACE_CLASS,
					'max-h-[min(60vh,var(--radix-popover-content-available-height))]'
				)}
				data-testid="dashboard-note-popover"
			>
				<DescriptionPanel
					title={title}
					action={
						runId !== undefined ? <CellCardRunLink runId={runId} /> : null
					}
				>
					<Markdown breaks className={cn('p-2', DESCRIPTION_MARKDOWN_CLASS)}>
						{String(value)}
					</Markdown>
				</DescriptionPanel>
			</PopoverContent>
		</Popover>
	);
}
