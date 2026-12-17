/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: 2024-2026 OKTET LTD */
import { useEffect } from 'react';
import { useLocation, matchPath } from 'react-router-dom';

import { docsUrl, USER_GUIDE } from '@/bublik/config';
import { Icon, cn } from '@/shared/tailwind-ui';
import {
	LinkWithProject,
	useNavigateWithProject
} from '@/bublik/features/projects';
import {
	getModeFromSearch,
	type LogSidebarMode
} from '@/bublik/features/sidebar';
import {
	OpenIssueCountBadge,
	SidebarKeyBadge,
	runKeyTooltip
} from '@/bublik/features/result-classification';
import {
	SidebarNavLinkWrapper,
	SidebarNavInternalLink,
	SidebarNavToggle,
	SidebarNavCollapsibleContainer,
	SidebarNavInfoButton,
	SidebarNavSubmenuItemContainer,
	type SidebarNavSubmenuModeSwitchItem
} from '@/bublik/features/sidebar-nav';
import { LOG_MODES, useRunSidebarState } from './use-run-sidebar-state';

/**
 * After the entry's name: pulled in from the link's `gap-3.5` to a hairline
 * gap, as the number needs every pixel the row has. The `?` fades out while
 * the number's hover overlay is up, rather than peek out from under it.
 */
const RUN_TRAILING_CLASS = cn(
	'flex min-w-0 flex-1 items-center gap-0.5 -ml-2.5',
	'[&:has([data-key-overlay=shown])>[data-info-button]]:!opacity-0'
);

/** Right after the name, with no padding of its own to spend. */
const INFO_BUTTON_PLACEMENT = 'ml-0 shrink-0 p-0';

const RUN_SIDEBAR_PATTERNS = [
	{ path: '/runs/:runId' },
	{ path: '/runs/:runId/report' },
	{ path: '/runs/:runId/issues' },
	{ path: '/log/:runId' }
];

const LOG_MODE_ITEMS: ReadonlyArray<
	SidebarNavSubmenuModeSwitchItem<LogSidebarMode>
> = [
	{
		value: 'treeAndinfoAndlog',
		icon: 'LayoutLogHeaderSidebar',
		label: 'Tree + info + log'
	},
	{ value: 'treeAndlog', icon: 'LayoutLogSidebar', label: 'Tree + log' },
	{ value: 'infoAndlog', icon: 'LayoutLogHeader', label: 'Info + log' },
	{ value: 'log', icon: 'LayoutLogSingle', label: 'Log' }
];

function runOpenIssuesTooltip(openCount: number, totalCount: number): string {
	const base = `${openCount} open ${
		openCount === 1 ? 'issue classifies' : 'issues classify'
	} results of this run`;

	return totalCount > openCount ? `${base}, of ${totalCount} in all` : base;
}

export function RunSidebarNav() {
	const location = useLocation();
	const navigate = useNavigateWithProject();
	const {
		isDetailsAvailable,
		isReportAvailable,
		isIssuesAvailable,
		isLogAvailable,
		isMainLinkAvailable,
		detailsUrl,
		reportUrl,
		reportMenuItems,
		issuesUrl,
		logUrl,
		getLogModeUrl,
		mainLinkUrl,
		activeRunId,
		activeRunName,
		isReportLoading,
		isIssuesLoading,
		issueCount,
		openIssueCount,
		setLastVisited
	} = useRunSidebarState();

	/**
	 * The run id comes from `matchPath`, not `useParams`: the sidebar renders in
	 * the pathless layout route, above the `Outlet`, so `useParams` there only
	 * ever sees the layout's own (empty) params and this effect never ran.
	 *
	 * `/runs/:runId/report` is deliberately absent -- the report page records
	 * itself once it has a config id, and two writers in one commit clobber
	 * each other's `_s`.
	 */
	useEffect(() => {
		const issuesMatch = matchPath('/runs/:runId/issues', location.pathname);
		const match = issuesMatch ?? matchPath('/runs/:runId', location.pathname);
		const matchedRunId = match?.params.runId;

		if (!matchedRunId || !/^\d+$/.test(matchedRunId)) return;

		setLastVisited(
			issuesMatch ? 'issues' : 'details',
			location.pathname + location.search,
			matchedRunId
		);
	}, [location.pathname, location.search, setLastVisited]);

	// A bare log URL is the log-only layout, so that icon lights on it.
	const activeLogMode = matchPath('/log/:runId', location.pathname)
		? getModeFromSearch(location.search, LOG_MODES, 'log')
		: null;

	return (
		<SidebarNavCollapsibleContainer patterns={RUN_SIDEBAR_PATTERNS}>
			<SidebarNavCollapsibleContainer.Item>
				<SidebarNavLinkWrapper label="Run">
					<SidebarNavInternalLink
						to={mainLinkUrl}
						linkComponent={LinkWithProject}
						disabled={!isMainLinkAvailable}
					>
						<SidebarNavInternalLink.Icon name="PieChart" />
						<SidebarNavInternalLink.Label>Run</SidebarNavInternalLink.Label>
						{/*
						 * The docs button and the run's number share one item of the
						 * link, so the row's wide gap comes once: the `?` keeps its place
						 * just after the name, whatever the number's length, and the
						 * number takes the rest of the row up to the chevron. The `?`
						 * holds its room while hidden, so the number never moves when it
						 * fades in.
						 */}
						<span className={RUN_TRAILING_CLASS}>
							<SidebarNavInfoButton
								disabled={!isMainLinkAvailable}
								className={INFO_BUTTON_PLACEMENT}
								href={docsUrl(USER_GUIDE.run)}
								label="Run"
							/>
							{activeRunId ? (
								<SidebarKeyBadge
									label={`#${activeRunId}`}
									tooltip={runKeyTooltip(activeRunId, activeRunName)}
									copy={{ value: activeRunId, noun: 'run ID' }}
									testId="run-sidebar-key"
								/>
							) : null}
						</span>
					</SidebarNavInternalLink>
				</SidebarNavLinkWrapper>
				<SidebarNavToggle />
			</SidebarNavCollapsibleContainer.Item>

			<SidebarNavCollapsibleContainer.Submenu>
				<SidebarNavSubmenuItemContainer
					to={detailsUrl}
					pattern={{ path: '/runs/:runId' }}
					disabled={!isDetailsAvailable}
					linkComponent={LinkWithProject}
				>
					<SidebarNavSubmenuItemContainer.Icon
						name="Paper"
						className="size-6"
					/>
					<SidebarNavSubmenuItemContainer.Label>
						Details
					</SidebarNavSubmenuItemContainer.Label>
					<SidebarNavSubmenuItemContainer.InfoButton
						href={docsUrl(USER_GUIDE.runDetails)}
						label="Run details"
					/>
				</SidebarNavSubmenuItemContainer>
				<SidebarNavSubmenuItemContainer
					to={logUrl}
					pattern={{ path: '/log/:runId' }}
					disabled={!isLogAvailable}
					linkComponent={LinkWithProject}
				>
					<SidebarNavSubmenuItemContainer.Icon name="PaperText" />
					<SidebarNavSubmenuItemContainer.Label>
						Log
					</SidebarNavSubmenuItemContainer.Label>
					<SidebarNavSubmenuItemContainer.ModeSwitch
						aria-label="Log layout"
						items={LOG_MODE_ITEMS}
						value={activeLogMode}
						onSelect={(mode) => navigate(getLogModeUrl(mode))}
						testId="run-sidebar-log-mode"
					/>
				</SidebarNavSubmenuItemContainer>
				<SidebarNavSubmenuItemContainer
					to={reportUrl ?? '/runs'}
					pattern={{ path: '/runs/:runId/report' }}
					disabled={!isReportAvailable}
					linkComponent={LinkWithProject}
				>
					<SidebarNavSubmenuItemContainer.Icon name="LineChart" />
					<SidebarNavSubmenuItemContainer.Label>
						Report
					</SidebarNavSubmenuItemContainer.Label>
					{isReportLoading ? (
						<Icon
							name="InformationCircleProgress"
							className="ml-auto size-5 animate-spin text-primary"
						/>
					) : reportMenuItems.length > 0 ? (
						<SidebarNavSubmenuItemContainer.LinksMenu
							aria-label="Reports"
							items={reportMenuItems}
							linkComponent={LinkWithProject}
							testId="run-sidebar-reports"
						/>
					) : (
						<SidebarNavSubmenuItemContainer.InfoButton
							href={docsUrl(USER_GUIDE.runReport)}
							label="Run report"
						/>
					)}
				</SidebarNavSubmenuItemContainer>
				<SidebarNavSubmenuItemContainer
					to={issuesUrl}
					pattern={{ path: '/runs/:runId/issues' }}
					disabled={!isIssuesAvailable}
					linkComponent={LinkWithProject}
				>
					<SidebarNavSubmenuItemContainer.Icon
						name="IssueIcon"
						className="size-6"
					/>
					<SidebarNavSubmenuItemContainer.Label>
						Issues
					</SidebarNavSubmenuItemContainer.Label>
					{isIssuesLoading ? (
						<Icon
							name="InformationCircleProgress"
							className="ml-auto size-5 animate-spin text-primary"
						/>
					) : issueCount > 0 ? (
						// A run whose issues are all closed keeps its Issues page but
						// shows no badge: there is nothing open to count.
						openIssueCount > 0 && (
							<OpenIssueCountBadge
								count={openIssueCount}
								tooltip={runOpenIssuesTooltip(openIssueCount, issueCount)}
								isActive={
									matchPath('/runs/:runId/issues', location.pathname) !== null
								}
								testId="run-sidebar-issue-count"
							/>
						)
					) : (
						<SidebarNavSubmenuItemContainer.InfoButton
							href={docsUrl(USER_GUIDE.runIssues)}
							label="Run issues"
						/>
					)}
				</SidebarNavSubmenuItemContainer>
			</SidebarNavCollapsibleContainer.Submenu>
		</SidebarNavCollapsibleContainer>
	);
}
