/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: 2024 OKTET LTD */
import { useState } from 'react';

import { useGetRunReportConfigsQuery } from '@/services/bublik-api';
import {
	ButtonTw,
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuItem,
	DropdownMenuLabel,
	DropdownMenuSeparator,
	DropdownMenuTrigger,
	Icon,
	Separator,
	Tooltip
} from '@/shared/tailwind-ui';
import { LinkWithProject } from '@/bublik/features/projects';

interface RunReportConfigsContainerProps {
	runId: string | number;
	/** Open the reports compared with this run: the changes are counted from it. */
	baseRunId?: string | number;
	label?: string;
}

function RunReportConfigsContainer(props: RunReportConfigsContainerProps) {
	const { runId, baseRunId, label = 'Reports' } = props;
	const { isLoading, data, isError } = useGetRunReportConfigsQuery(runId);
	const [open, setOpen] = useState(false);

	return (
		<DropdownMenu open={open} onOpenChange={setOpen}>
			<DropdownMenuTrigger asChild>
				<ButtonTw
					variant="secondary"
					size="xss"
					disabled={isError || !data?.run_report_configs.length}
					state={
						isLoading
							? 'loading'
							: isError || !data?.run_report_configs.length
							? 'disabled'
							: open
							? 'active'
							: 'default'
					}
				>
					{isLoading ? (
						<Icon
							name="ProgressIndicator"
							size={20}
							className="mr-1.5 animate-spin"
						/>
					) : (
						<Icon name="LineChartSingle" size={20} className="mr-2" />
					)}
					<span>{label}</span>
					<Separator className="mx-1.5" orientation="vertical" />
					<Icon name="ArrowShortTop" size={18} className="rotate-180" />
				</ButtonTw>
			</DropdownMenuTrigger>
			<DropdownMenuContent>
				{data ? (
					<>
						<DropdownMenuLabel>{label}</DropdownMenuLabel>
						<DropdownMenuSeparator />
						{data.run_report_configs.map((config) => (
							<Tooltip
								key={config.id}
								content={config.description}
								side="right"
								sideOffset={8}
							>
								<DropdownMenuItem asChild className="pl-2 gap-4">
									<LinkWithProject
										to={`/runs/${runId}/report/?config=${config.id}${
											baseRunId === undefined ? '' : `&base=${baseRunId}`
										}`}
									>
										{config.name}
										<Icon
											name="BoxArrowRight"
											className="text-primary ml-auto w-4 h-4"
										/>
									</LinkWithProject>
								</DropdownMenuItem>
							</Tooltip>
						))}
					</>
				) : null}
			</DropdownMenuContent>
		</DropdownMenu>
	);
}

export { RunReportConfigsContainer };
