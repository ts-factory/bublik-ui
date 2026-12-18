/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: 2021-2023 OKTET Labs Ltd. */
import {
	ComponentPropsWithoutRef,
	ElementType,
	forwardRef,
	Fragment,
	ReactNode
} from 'react';

import { config } from '@/bublik/config';
import {
	Badge,
	BadgeVariants,
	cn,
	Icon,
	IconProps
} from '@/shared/tailwind-ui';
import { formatKeyValueForDisplay } from '@/shared/utils';

const formatLegendValue = (value: string) =>
	formatKeyValueForDisplay(value, {
		displayDelimiter: config.keyValueDisplayDelimiter,
		submitDelimiter: config.keyValueSubmitDelimiter
	});

const LegendItemValue = ({ value }: { value?: LegendItemProps['value'] }) => {
	if (!value) return null;

	if (!Array.isArray(value)) {
		const displayValue = formatLegendValue(value);

		return (
			<Badge variant={BadgeVariants.Primary} className="bg-primary-wash">
				<span className="text-[0.6875rem] leading-[0.875rem] text-text-secondary">
					{displayValue}
				</span>
			</Badge>
		);
	}

	if (!value.length) return null;

	return (
		<>
			{value.map((value) => {
				const displayValue = formatLegendValue(value);

				return (
					<Badge
						key={value}
						variant={BadgeVariants.Primary}
						className="bg-primary-wash"
					>
						<span className="text-[0.6875rem] leading-[0.875rem] text-text-secondary">
							{displayValue}
						</span>
					</Badge>
				);
			})}
		</>
	);
};

export type LegendItem = {
	label: string;
	iconName: IconProps['name'];
	iconSize: number;
	value?: string | string[] | null;
	/** Replaces the value badges, for values that need more than text. */
	content?: ReactNode;
	/** Replaces the whole item, for an item that is itself a control. */
	element?: ReactNode;
};

export type LegendItemProps = Omit<LegendItem, 'element'> &
	Omit<ComponentPropsWithoutRef<'button'>, 'value' | 'content'> & {
		/** The whole item is a button, as a popover trigger needs. */
		isInteractive?: boolean;
	};

export const LegendItem = forwardRef<HTMLButtonElement, LegendItemProps>(
	(
		{
			label,
			value,
			content,
			iconName,
			iconSize,
			isInteractive,
			className,
			...props
		},
		ref
	) => {
		const Component = (isInteractive ? 'button' : 'div') as ElementType;

		return (
			<Component
				ref={ref}
				type={isInteractive ? 'button' : undefined}
				className={cn(
					'flex items-center justify-center gap-2 px-2.5 py-1.5 rounded border border-border-input',
					isInteractive &&
						// As the text fields: a primary border on hover, and their focus
						// ring on keyboard focus and while the calendar is open
						'group cursor-pointer transition-all hover:border-primary focus-visible:outline-none focus-visible:border-primary focus-visible:shadow-text-field data-[state=open]:border-primary data-[state=open]:shadow-text-field',
					className
				)}
				{...props}
			>
				<div className="flex items-center gap-1.5 flex-shrink-0 text-text-menu ">
					<Icon
						name={iconName}
						size={iconSize}
						className={cn(
							'grid place-items-center text-text-menu',
							isInteractive &&
								'transition-colors group-hover:text-primary group-data-[state=open]:text-primary'
						)}
					/>
					<span className="text-[0.75rem] font-semibold leading-[0.875rem] text-text-secondary">
						{label}:
					</span>
				</div>
				<div className="flex flex-wrap items-center gap-3">
					{content ?? <LegendItemValue value={value} />}
				</div>
			</Component>
		);
	}
);

LegendItem.displayName = 'LegendItem';

export interface LegendProps {
	items: LegendItem[];
}

export const HistoryFilterLegend = ({ items }: LegendProps) => {
	return (
		<div className="flex flex-wrap items-center gap-4">
			{items.map(({ label, iconName, value, content, element, iconSize }) =>
				element ? (
					<Fragment key={label}>{element}</Fragment>
				) : (
					<LegendItem
						key={label}
						label={label}
						iconSize={iconSize}
						iconName={iconName}
						value={value}
						content={content}
					/>
				)
			)}
		</div>
	);
};

HistoryFilterLegend.displayName = 'HistoryFilterLegend';
