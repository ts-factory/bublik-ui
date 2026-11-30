/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: 2024-2026 OKTET LTD */
import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import { CellNoteButton, isNotesColumn } from './cell-note.component';

vi.mock('./cell-card-link.component', () => ({
	CellCardRunLink: ({ runId }: { runId: number }) => (
		<a href={`/runs/${runId}`}>Run</a>
	)
}));

const COMMENT = 'Flaky **link** on host-2\nSecond line';

describe('isNotesColumn', () => {
	it('knows the Notes column by its key or name', () => {
		expect(isNotesColumn('Notes', 'Notes')).toBe(true);
		expect(isNotesColumn('comment', 'notes')).toBe(true);
		expect(isNotesColumn('Notes extra', 'Run notes')).toBe(false);
	});
});

describe('CellNoteButton', () => {
	it('opens the run comment in a popover', async () => {
		render(<CellNoteButton value={COMMENT} heading="Notes" runId={42} />);

		const button = screen.getByRole('button', { name: 'Show Notes' });
		expect(screen.queryByText(/Flaky/)).toBeNull();

		await userEvent.click(button);

		const popover = await screen.findByTestId('dashboard-note-popover');
		expect(popover.textContent).toContain('Flaky');
		expect(popover.textContent).toContain('Second line');
		expect(screen.getByRole('heading', { name: 'Notes' })).toBeTruthy();
		expect(screen.getByRole('link', { name: 'Run' }).getAttribute('href')).toBe(
			'/runs/42'
		);
		expect(button.className).toContain('bg-primary');
	});
});
