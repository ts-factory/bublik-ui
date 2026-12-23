/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: 2026 OKTET LTD */
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';

import { TooltipProvider } from '@/shared/tailwind-ui';

import { TreeHeader, TreeHeaderProps } from './tree-header';

function renderHeader(props: Partial<TreeHeaderProps>) {
	const onFollowClick = vi.fn();

	render(
		<TooltipProvider>
			<TreeHeader
				hasErrors={false}
				isNokMode={false}
				isShowingRunLog={false}
				onScrollToFocusClick={vi.fn()}
				onRunButtonClick={vi.fn()}
				onNokClick={vi.fn()}
				onFollowClick={onFollowClick}
				{...props}
			/>
		</TooltipProvider>
	);

	return {
		toggle: screen.queryByTestId('log-tree-follow-running'),
		onFollowClick
	};
}

describe('the "Running" toggle of the log tree', () => {
	it('is not there for a run that is not going', () => {
		expect(renderHeader({ isRunRunning: false }).toggle).toBeNull();
	});

	it('is off until the running test is followed', () => {
		const { toggle, onFollowClick } = renderHeader({
			isRunRunning: true,
			runningTestName: 'first'
		});

		expect(toggle?.getAttribute('aria-pressed')).toBe('false');

		if (toggle) fireEvent.click(toggle);

		expect(onFollowClick).toHaveBeenCalledTimes(1);
	});

	it('is on while the running test is followed', () => {
		const { toggle } = renderHeader({ isRunRunning: true, isFollowing: true });

		expect(toggle?.getAttribute('aria-pressed')).toBe('true');
	});

	it('stays between two tests, when none is running', () => {
		const { toggle } = renderHeader({
			isRunRunning: true,
			runningTestName: undefined
		});

		expect(toggle).not.toBeNull();
	});
});
