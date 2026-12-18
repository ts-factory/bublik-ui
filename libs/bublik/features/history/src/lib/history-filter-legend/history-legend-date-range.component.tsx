/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: 2021-2023 OKTET Labs Ltd. */
import { useMemo, useState } from 'react';
import {
	CalendarDate,
	DateValue,
	getLocalTimeZone,
	isSameDay
} from '@internationalized/date';

import {
	Badge,
	BadgeVariants,
	ButtonTw,
	DEFAULT_RANGES,
	Icon,
	Popover,
	PopoverContent,
	PopoverTrigger,
	RangeCalendar
} from '@/shared/tailwind-ui';
import { formatTimeToDot } from '@/shared/utils';

import { LegendItem } from './history-filter-legend.component';

export interface HistoryDateRange {
	startDate: Date;
	finishDate: Date;
}

interface CalendarRange {
	start: DateValue;
	end: DateValue;
}

const toCalendarDate = (date: Date) =>
	new CalendarDate(date.getFullYear(), date.getMonth() + 1, date.getDate());

export interface HistoryLegendDateRangeProps extends HistoryDateRange {
	onChange: (range: HistoryDateRange) => void;
}

/**
 * The legend's date item, as a control: the whole item opens the calendar,
 * and picking another range applies it at once, without a trip through the
 * search form.
 */
export const HistoryLegendDateRange = ({
	startDate,
	finishDate,
	onChange
}: HistoryLegendDateRangeProps) => {
	const [open, setOpen] = useState(false);

	const value = useMemo<CalendarRange>(
		() => ({
			start: toCalendarDate(startDate),
			end: toCalendarDate(finishDate)
		}),
		[startDate, finishDate]
	);

	const apply = (range: CalendarRange) => {
		setOpen(false);

		if (isSameDay(range.start, value.start) && isSameDay(range.end, value.end))
			return;

		onChange({
			startDate: range.start.toDate(getLocalTimeZone()),
			finishDate: range.end.toDate(getLocalTimeZone())
		});
	};

	return (
		<Popover open={open} onOpenChange={setOpen}>
			<PopoverTrigger asChild>
				<LegendItem
					isInteractive
					label="Date"
					iconName="Calendar"
					iconSize={24}
					data-testid="history-legend-date"
					content={
						<Badge
							variant={BadgeVariants.Primary}
							className="bg-primary-wash gap-1"
						>
							<span className="text-[0.6875rem] leading-[0.875rem] text-text-secondary">
								{formatTimeToDot(startDate.toISOString())} —{' '}
								{formatTimeToDot(finishDate.toISOString())}
							</span>
							<Icon
								name="ArrowShortTop"
								size={14}
								className="text-text-menu rotate-180"
							/>
						</Badge>
					}
				/>
			</PopoverTrigger>
			<PopoverContent
				portal
				align="start"
				sideOffset={8}
				className="p-4 bg-bg-elevated flex flex-col gap-4 rounded-lg shadow-popover"
			>
				<RangeCalendar
					mode="default"
					value={value}
					onChange={apply}
					aria-label="Dates"
					autoFocus
				/>
				<ul className="flex items-center gap-4 pt-2 border-t border-border-primary">
					{DEFAULT_RANGES.map(({ label, range }) => {
						if (!range?.start || !range.end) return null;
						const preset = { start: range.start, end: range.end };
						const isActive =
							isSameDay(preset.start, value.start) &&
							isSameDay(preset.end, value.end);

						return (
							<li key={label}>
								<ButtonTw
									type="button"
									size="xs"
									variant={isActive ? 'primary' : 'secondary'}
									onClick={() => apply(preset)}
								>
									{label}
								</ButtonTw>
							</li>
						);
					})}
				</ul>
			</PopoverContent>
		</Popover>
	);
};
