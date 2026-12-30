/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: 2024 OKTET LTD */
import { BooleanParam, useQueryParam, withDefault } from 'use-query-params';

import { routes } from '@/router';
import { RunDetailsAPIResponse } from '@/shared/types';
import { CopyShortUrlButtonContainer } from '@/bublik/features/copy-url';
import {
	Badge,
	ButtonTw,
	CardHeader,
	Icon,
	cn,
	ParameterValue,
	RunModeToggle
} from '@/shared/tailwind-ui';
import { isPreformattedParameterValue } from '@/shared/utils';
import { config } from '@/bublik/config';
import { RunDetails } from '@/bublik/features/run-details';
import { LinkToSourceContainer } from '@/bublik/features/link-to-source';
import { LinkWithProject } from '@/bublik/features/projects';
import { useDefaultLogMode } from '@/bublik/features/user-preferences';

import { RunReportComparePickerContainer } from '../run-report-compare/run-report-compare-picker.container';

const IsOpenParam = withDefault(BooleanParam, true);

interface RunReportHeaderProps {
	label: string;
	runId: number;
	/** The open report: with it the header offers to compare it with another run. */
	configId?: number;
	details: RunDetailsAPIResponse;
}

function RunReportHeader(props: RunReportHeaderProps) {
	const logMode = useDefaultLogMode();
	const { label, runId, configId, details } = props;
	const [isModeFull, setIsModeFull] = useQueryParam('isFullMode', IsOpenParam);

	return (
		<>
			{/* -mb-1 cancels the column gap so the bar stays flush on the details card */}
			<div className="sticky top-0 z-20 -mb-1">
				<div className="bg-bg-primary rounded-t">
					<CardHeader
						label={
							<div className="flex items-center gap-2">
								<span className="text-text-primary text-[0.75rem] font-semibold leading-[0.875rem]">
									{label}
								</span>
							</div>
						}
					>
						<div className="flex items-center gap-2">
							<RunModeToggle
								isFullMode={isModeFull}
								onToggleClick={() => setIsModeFull(!isModeFull)}
							/>
							{configId !== undefined ? (
								<RunReportComparePickerContainer
									current={{
										id: runId,
										start: details.start,
										tags: details.important_tags
									}}
									configId={configId}
									projectId={details.project_id}
								/>
							) : null}
							<LinkToSourceContainer runId={runId.toString()} />
							<ButtonTw asChild variant="secondary" size="xss">
								<LinkWithProject to={routes.run({ runId })}>
									<Icon name="BoxArrowRight" className="mr-1.5" />
									Run
								</LinkWithProject>
							</ButtonTw>
							<ButtonTw asChild variant="secondary" size="xss">
								<LinkWithProject to={routes.log({ runId, mode: logMode })}>
									<Icon name="BoxArrowRight" className="mr-1.5" />
									Log
								</LinkWithProject>
							</ButtonTw>
							<CopyShortUrlButtonContainer />
						</div>
					</CardHeader>
				</div>
			</div>
			<div className="flex flex-col gap-2 bg-bg-primary rounded-b">
				<RunDetails
					isFullMode={isModeFull}
					runId={runId}
					mainPackage={details.main_package}
					start={details.start}
					finish={details.finish}
					duration={details.duration}
					isCompromised={details.is_compromised}
					importantTags={details.important_tags}
					relevantTags={details.relevant_tags}
					branches={details.branches}
					labels={details.labels}
					revisions={details.revisions}
					specialCategories={details.special_categories}
					runStatus={details.conclusion}
					status={details.status}
					statusByNok={details.status_by_nok}
				/>
			</div>
		</>
	);
}

type Item = {
	name: string;
	value: string;
	url?: string;
	className?: string;
};

interface ListProps {
	label: string;
	items: Item[];
}

function List(props: ListProps) {
	return (
		<div className="grid items-center grid-cols-[minmax(80px,_max-content)_48px_1fr]">
			<span className="text-text-menu text-[0.6875rem] font-medium leading-[0.875rem] col-end-2 col-start-1">
				{props.label}
			</span>
			<ul className="col-start-3 flex items-center gap-2 flex-wrap">
				{props.items.map((item) => {
					if (isPreformattedParameterValue(item.value)) {
						return (
							<li key={`${item.name}_${item.value}`}>
								<ParameterValue
									name={item.name}
									value={item.value}
									mode="badge"
									className={item.className}
									displayDelimiter={config.keyValueDisplayDelimiter}
									submitDelimiter={config.keyValueSubmitDelimiter}
								/>
							</li>
						);
					}

					if (item.url) {
						return (
							<a
								key={`${item.name}_${item.value}`}
								href={item.url}
								target="_blank"
								rel="noreferrer"
							>
								<Badge className={cn(item.className, 'hover:underline')}>
									<span className="text-[0.625rem] font-medium leading-[1.125rem]">
										{item.name}
										{config.keyValueDisplayDelimiter}
										{item.value}
									</span>
								</Badge>
							</a>
						);
					}

					return (
						<Badge
							key={`${item.name}_${item.value}`}
							className={item.className}
						>
							<span className="text-[0.625rem] font-medium leading-[1.125rem]">
								{item.name}
								{config.keyValueDisplayDelimiter}
								{item.value}
							</span>
						</Badge>
					);
				})}
			</ul>
		</div>
	);
}

export { RunReportHeader, List };
