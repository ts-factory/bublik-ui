/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: 2024-2026 OKTET LTD */
import { ReactNode } from 'react';

import { ToggleGroupItem, ToggleGroupRoot } from '../toggle-group';
import { Tooltip } from '../tooltip';
import { cn } from '../utils';

export interface SegmentedTabItem<T extends string> {
	value: T;
	label: ReactNode;
	tooltip?: string;
	disabled?: boolean;
}

export interface SegmentedTabsProps<T extends string> {
	value: T;
	onChange: (value: T) => void;
	items: SegmentedTabItem<T>[];
	'aria-label': string;
	className?: string;
	/**
	 * `subtle` is a smaller, quieter switch for a control that repeats down a
	 * page, e.g. on every chart: the filled one would outweigh the content.
	 */
	variant?: 'solid' | 'subtle';
}

/**
 * Single-select mode switch: labelled tabs on a tinted tray, the active one
 * filled, coloured like the sidebar's layout switch of the Log item.
 * Re-clicking the active item keeps it selected.
 */
export function SegmentedTabs<T extends string>(props: SegmentedTabsProps<T>) {
	const { value, onChange, items, className, variant = 'solid' } = props;
	const isSubtle = variant === 'subtle';

	return (
		<ToggleGroupRoot
			type="single"
			value={value}
			onValueChange={(next) => {
				// Radix reports '' when the active item is clicked again.
				if (next) onChange(next as T);
			}}
			aria-label={props['aria-label']}
			className={cn(
				'flex w-fit shrink-0 items-center gap-0.5 rounded-md p-0.5',
				isSubtle ? 'bg-primary-wash' : 'bg-primary/10',
				className
			)}
		>
			{items.map((item) => {
				const tab = (
					<ToggleGroupItem
						value={item.value}
						disabled={item.disabled}
						className={cn(
							'flex items-center whitespace-nowrap rounded font-medium transition-colors',
							'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40',
							'disabled:cursor-not-allowed disabled:opacity-50',
							isSubtle
								? 'h-5 px-1.5 text-[0.6875rem] leading-[0.875rem]'
								: 'h-6 px-2 text-xs',
							value === item.value
								? isSubtle
									? 'bg-bg-primary text-primary shadow-sm'
									: 'bg-primary text-white'
								: isSubtle
								? 'text-text-menu enabled:hover:text-text-primary'
								: 'text-primary enabled:hover:bg-primary-wash'
						)}
					>
						{item.label}
					</ToggleGroupItem>
				);

				return item.tooltip ? (
					<Tooltip key={item.value} content={item.tooltip}>
						{/* A disabled button fires no pointer events, so the tooltip
						    hangs on a wrapper. */}
						<span className="flex">{tab}</span>
					</Tooltip>
				) : (
					<span key={item.value} className="flex">
						{tab}
					</span>
				);
			})}
		</ToggleGroupRoot>
	);
}
