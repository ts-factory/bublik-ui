/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: 2026 OKTET LTD */
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MouseEvent } from 'react';
import { describe, expect, it, vi } from 'vitest';

import { SidebarProvider, TooltipProvider } from '@/shared/tailwind-ui';

import { SidebarKeyBadge, SidebarKeyCopy } from './sidebar-key-badge.component';

const clipboard = vi.hoisted(() => ({ copy: vi.fn() }));

vi.mock('clipboard-copy', () => ({ default: clipboard.copy }));

vi.mock('@/shared/tailwind-ui', async (importOriginal) => {
	const actual = await importOriginal<typeof import('@/shared/tailwind-ui')>();

	return { ...actual, Icon: () => <svg /> };
});

function renderKey(copy?: SidebarKeyCopy) {
	const followed = vi.fn();

	function handleLinkClick(event: MouseEvent<HTMLAnchorElement>) {
		if (!event.defaultPrevented) followed();
		event.preventDefault();
	}

	render(
		<TooltipProvider>
			<SidebarProvider isSidebarOpen>
				<a href="/runs/20694693" onClick={handleLinkClick}>
					Run
					<SidebarKeyBadge
						label="#20694693"
						tooltip="Run #20694693"
						copy={copy}
						testId="key"
					/>
				</a>
			</SidebarProvider>
		</TooltipProvider>
	);

	return { followed };
}

describe('the sidebar key', () => {
	it('copies the bare key on a click instead of following the entry', async () => {
		clipboard.copy.mockResolvedValue(undefined);
		const { followed } = renderKey({ value: '20694693', noun: 'run ID' });

		fireEvent.click(screen.getByTestId('key'));

		await waitFor(() =>
			expect(clipboard.copy).toHaveBeenCalledWith('20694693')
		);
		expect(followed).not.toHaveBeenCalled();
	});

	it('follows the entry on a click when it does not copy', () => {
		clipboard.copy.mockClear();
		const { followed } = renderKey();

		fireEvent.click(screen.getByTestId('key'));

		expect(followed).toHaveBeenCalled();
		expect(clipboard.copy).not.toHaveBeenCalled();
	});

	it('shows the whole key with its copy icon on hover', () => {
		renderKey({ value: '20694693', noun: 'run ID' });
		const overlay = screen.getByTestId('key-overlay');

		expect(overlay).toHaveClass('opacity-0');
		fireEvent.pointerEnter(screen.getByTestId('key'));
		expect(overlay).toHaveClass('opacity-100');
		expect(overlay).toHaveTextContent('#20694693');
		expect(overlay.querySelector('svg')).not.toBeNull();
	});
});
