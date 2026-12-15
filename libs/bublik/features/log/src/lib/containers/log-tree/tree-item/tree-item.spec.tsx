/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: 2026 OKTET LTD */
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';

import { NodeEntity } from '@/shared/types';
import { TooltipProvider } from '@/shared/tailwind-ui';

import { TreeItem, TreeItemProps } from './tree-item';
import { getTreeNodeClick } from '../tree-node';

function renderItem(props: Partial<TreeItemProps>) {
	const onClick = vi.fn();

	render(
		<TooltipProvider>
			<TreeItem
				id="-7"
				entity={NodeEntity.Test}
				label="first"
				isOpen={false}
				isFocused={false}
				isScrolled={false}
				isShowingRunLog={false}
				isRoot={false}
				hasError={false}
				paddingStyle={{}}
				onClick={onClick}
				{...props}
			/>
		</TooltipProvider>
	);

	return { item: screen.getByTestId('log-tree-item'), onClick };
}

describe('a node of the tree of a run still going', () => {
	it('slides to its new place and is marked while it is new', () => {
		const { item } = renderItem({ isLive: true, isNew: true });
		const row = item.closest('[data-log-tree-row-new]');

		expect(row?.getAttribute('data-log-tree-row-new')).toBe('true');
		expect(row?.className).toContain('motion-safe:transition-[top]');
	});

	it('stays put in the tree of a finished run', () => {
		const { item } = renderItem({});

		expect(item.closest('[data-log-tree-row-new]')).toBeNull();
		expect(item.parentElement?.className).not.toContain('transition');
	});
});

describe('a planned node of the log tree', () => {
	it('is marked planned, muted and shows the iterations it stands for', () => {
		const { item } = renderItem({ isPlanned: true, iterations: 3 });

		expect(item.getAttribute('data-log-tree-item-planned')).toBe('true');
		expect(item.getAttribute('aria-disabled')).toBe('true');
		expect(item.className).toContain('text-text-menu');
		expect(item.className).toContain('cursor-default');
		expect(screen.getByTestId('log-tree-item-iterations').textContent).toBe(
			'× 3'
		);
	});

	it('shows no count for a single iteration, nor a running marker', () => {
		renderItem({ isPlanned: true, iterations: 1 });

		expect(screen.queryByTestId('log-tree-item-iterations')).toBeNull();
		expect(screen.queryByTestId('running-indicator')).toBeNull();
	});

	it('is never shown focused, as it has no log', () => {
		const { item } = renderItem({ isPlanned: true, isFocused: true });

		expect(item.getAttribute('data-log-tree-item-focused')).toBe('false');
	});

	it('leaves a started node as it was', () => {
		const { item, onClick } = renderItem({ id: '12', iterations: 3 });

		expect(item.getAttribute('data-log-tree-item-planned')).toBe('false');
		expect(item.hasAttribute('aria-disabled')).toBe(false);
		expect(item.className).toContain('cursor-pointer');
		expect(screen.queryByTestId('log-tree-item-iterations')).toBeNull();

		fireEvent.click(item);
		expect(onClick).toHaveBeenCalledTimes(1);
	});
});

describe('a click on a tree node', () => {
	const test = {
		isMainPackage: false,
		isPackage: false,
		isSuite: false,
		isTest: true
	};
	const pkg = { ...test, isPackage: true, isTest: false };

	it('does nothing on a planned test', () => {
		expect(getTreeNodeClick({ ...test, isPlanned: true })).toEqual({
			focus: false,
			toggle: false
		});
	});

	it('only opens a planned package, to show what it has yet to run', () => {
		expect(getTreeNodeClick({ ...pkg, isPlanned: true })).toEqual({
			focus: false,
			toggle: true
		});
	});

	it('focuses a started test and opens a started package', () => {
		expect(getTreeNodeClick(test).focus).toBe(true);
		expect(getTreeNodeClick(pkg)).toEqual({ focus: true, toggle: true });
	});
});
