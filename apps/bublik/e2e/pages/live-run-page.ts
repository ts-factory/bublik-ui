/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: 2024-2026 OKTET LTD */
import { expect } from '@playwright/test';
import type {
	APIRequestContext,
	Locator,
	Page,
	Request,
	Route
} from '@playwright/test';

import { LogPage } from './log-page';
import { RunPage } from './run-page';

/** Uploads land within one poll of the run (5 s) and the tail (2 s). */
const LIVE_TIMEOUT = 30_000;

/**
 * What the run and log pages show of a run that is still going: the running
 * markers and the live view of a running test.
 */
class LiveRunPage {
	readonly log: LogPage;
	readonly run: RunPage;

	constructor(private readonly page: Page) {
		this.log = new LogPage(page);
		this.run = new RunPage(page);
	}

	// Run page

	get runningRows(): Locator {
		return this.page.locator('[data-testid="run-row"][data-running="true"]');
	}

	/** The run's status, in the run's details at the top of its page. */
	get runStatus(): Locator {
		return this.page.getByTestId('conclusion-badge').first();
	}

	async expectRunShownAsRunning(): Promise<void> {
		await expect(this.runStatus).toHaveAttribute('data-status', 'run-running', {
			timeout: LIVE_TIMEOUT
		});
	}

	async expectRunShownAsFinished(): Promise<void> {
		await expect(this.page.getByTestId('run-table')).toBeVisible({
			timeout: LIVE_TIMEOUT
		});
		await expect(this.runStatus).not.toHaveAttribute(
			'data-status',
			'run-running',
			{ timeout: LIVE_TIMEOUT }
		);
		await expect(this.runningRows).toHaveCount(0, { timeout: LIVE_TIMEOUT });
	}

	/** Opens the packages down to a test and returns its row on the run table. */
	async runTableRow(path: string[]): Promise<Locator> {
		await this.run.expandPackagePath(path.slice(0, -1));
		const row = this.run.testNodeRow(path.at(-1) ?? '').first();
		return row;
	}

	async expectRunTableRow(path: string[]): Promise<void> {
		await expect
			.poll(
				async () => {
					await this.run.expandPackagePath(path.slice(0, -1));
					return this.run.testNodeRow(path.at(-1) ?? '').count();
				},
				{ timeout: LIVE_TIMEOUT }
			)
			.toBeGreaterThan(0);
	}

	/**
	 * Waits for a test's row to be marked so. Its packages are opened again on
	 * every try: a package the run has just started is not on the table yet.
	 */
	private async expectRunTableRowMarked(
		path: string[],
		running: boolean
	): Promise<Locator> {
		let row = this.run.testNodeRow(path.at(-1) ?? '').first();
		await expect(async () => {
			row = await this.runTableRow(path);
			await expect(row).toHaveAttribute('data-running', String(running), {
				timeout: 2_000
			});
		}).toPass({ timeout: LIVE_TIMEOUT });
		return row;
	}

	async expectRunTableRowRunning(path: string[]): Promise<void> {
		const row = await this.expectRunTableRowMarked(path, true);
		await expect(row.getByTestId('run-row-running')).toBeVisible();
	}

	async expectRunTableRowNotRunning(path: string[]): Promise<void> {
		await this.expectRunTableRowMarked(path, false);
	}

	/**
	 * Waits for a test of the run's plan that has not started yet on the run
	 * table: greyed out, with no counts, as nothing of it has run.
	 */
	async expectPlannedRunTableRow(path: string[]): Promise<void> {
		const name = path.at(-1) ?? '';
		await expect(async () => {
			await this.run.expandPackagePath(path.slice(0, -1));
			await expect(this.run.plannedTestNodeRow(name).first()).toBeVisible({
				timeout: 2_000
			});
		}).toPass({ timeout: LIVE_TIMEOUT });
		await expect(
			this.run.firstCountBadge(this.run.plannedTestNodeRow(name).first())
		).toHaveCount(0);
	}

	// Log page

	/** Items of the log tree the run has yet to run, by name. */
	plannedTreeItems(name: string): Locator {
		return this.page
			.locator(
				'[data-testid="log-tree-item"][data-log-tree-item-planned="true"]'
			)
			.filter({ hasText: name });
	}

	async expectPlannedTreeItem(name: string): Promise<void> {
		await expect(this.plannedTreeItems(name).first()).toBeVisible({
			timeout: LIVE_TIMEOUT
		});
	}

	/** The tree's root, the run's main package, marked as running. */
	async expectTreeRootRunning(): Promise<void> {
		await expect(this.log.treeItems().first()).toHaveAttribute(
			'data-log-tree-item-running',
			'true',
			{ timeout: LIVE_TIMEOUT }
		);
	}

	async expectTreeItemRunning(resultId: number): Promise<void> {
		await expect(this.log.treeItem(resultId)).toHaveAttribute(
			'data-log-tree-item-running',
			'true',
			{ timeout: LIVE_TIMEOUT }
		);
	}

	async expectTreeItemNotRunning(resultId: number): Promise<void> {
		await expect(this.log.treeItem(resultId)).toHaveAttribute(
			'data-log-tree-item-running',
			'false',
			{ timeout: LIVE_TIMEOUT }
		);
	}

	/** The "Running" toggle of the tree header: on, the log follows the running test. */
	get followRunning(): Locator {
		return this.page.getByTestId('log-tree-follow-running');
	}

	async followRunningTest(): Promise<void> {
		await this.followRunning.click();
		await this.expectFollowing(true);
	}

	async expectFollowing(isFollowing: boolean): Promise<void> {
		await expect(this.followRunning).toHaveAttribute(
			'aria-pressed',
			String(isFollowing),
			{ timeout: LIVE_TIMEOUT }
		);
	}

	/** The header of a running test's log, above its rows in the live view. */
	get liveHeader(): Locator {
		return this.liveView.getByTestId('live-log-header');
	}

	async expectLiveHeader(testName: string): Promise<void> {
		await expect(this.liveHeader).toContainText(testName, {
			timeout: LIVE_TIMEOUT
		});
		await expect(this.liveHeader).toContainText('RUNNING');
	}

	get liveView(): Locator {
		return this.page.getByTestId('live-log-view');
	}

	get liveRows(): Locator {
		return this.page.getByTestId('live-log-rows');
	}

	get quickRows(): Locator {
		return this.page.getByTestId('live-log-quick-rows');
	}

	async openTestLog(runId: number, resultId: number): Promise<void> {
		await this.log.goto(
			runId,
			new URLSearchParams({ focusId: String(resultId) })
		);
	}

	/** The log of a test with the run's tree beside it, the test focused in it. */
	async openTestLogWithTree(runId: number, resultId: number): Promise<void> {
		await this.log.goto(
			runId,
			new URLSearchParams({
				mode: 'treeAndinfoAndlog',
				focusId: String(resultId)
			})
		);
	}

	/** The run's log, with its tree: the log page opens without one by default. */
	async openRunLog(runId: number): Promise<void> {
		await this.log.goto(
			runId,
			new URLSearchParams({ mode: 'treeAndinfoAndlog' })
		);
	}

	get notYet(): Locator {
		return this.page.getByTestId('live-log-not-yet');
	}

	async expectLiveView(): Promise<void> {
		await expect(this.liveView).toBeVisible({ timeout: LIVE_TIMEOUT });
	}

	/** The test shown live has ended: its page, or its rows, replace the view. */
	async expectLiveViewGone(): Promise<void> {
		await expect(this.liveView).toHaveCount(0, { timeout: LIVE_TIMEOUT });
	}

	/**
	 * The run's own log, a page as far as the run has gone (or its banner while
	 * the page is built), not a live view and not "no log yet".
	 */
	async expectRunLogShown(): Promise<void> {
		await expect(this.log.logTable.or(this.quickRows).first()).toBeVisible({
			timeout: LIVE_TIMEOUT
		});
		await expect(this.notYet).toHaveCount(0);
	}

	/**
	 * Waits until the page has asked the server once more and shown what it
	 * got: the request after the next one is only made once that answer is
	 * in. A check that something is not shown means something after this.
	 */
	async afterNextAnswerOf(what: 'tree' | 'tail'): Promise<void> {
		const path = what === 'tree' ? /\/api\/v2\/tree\// : /\/logs\/live\/tail\b/;
		const isAsked = (request: Request) =>
			path.test(new URL(request.url()).pathname);
		const asked = await this.page.waitForRequest(isAsked, {
			timeout: LIVE_TIMEOUT
		});
		await asked.response();
		await this.page.waitForRequest(isAsked, { timeout: LIVE_TIMEOUT });
	}

	/** Marks the document, so that `expectNotReloaded` can tell it is the same. */
	async markNotReloaded(): Promise<void> {
		await this.page.evaluate(() => {
			(window as { liveRunMark?: boolean }).liveRunMark = true;
		});
	}

	async expectNotReloaded(): Promise<void> {
		expect(
			await this.page.evaluate(
				() => (window as { liveRunMark?: boolean }).liveRunMark === true
			),
			'the page was not reloaded'
		).toBe(true);
	}

	/** A row on the log panel: on the log page, or in its rows while it is built. */
	async expectLogRow(text: string): Promise<void> {
		await expect(
			this.log.logTable
				.or(this.quickRows)
				.getByText(text, { exact: false })
				.first()
		).toBeVisible({ timeout: LIVE_TIMEOUT });
	}

	async expectNoLogRow(text: string): Promise<void> {
		await expect(this.page.getByText(text, { exact: false })).toHaveCount(0);
	}

	async expectLiveRow(text: string): Promise<void> {
		await expect(
			this.liveRows.getByText(text, { exact: false }).first()
		).toBeVisible({
			timeout: LIVE_TIMEOUT
		});
	}

	async expectNoLiveRow(text: string): Promise<void> {
		await expect(this.liveRows.getByText(text, { exact: false })).toHaveCount(
			0
		);
	}

	async expectLiveRowOnce(text: string): Promise<void> {
		await this.expectLiveRow(text);
		await expect(this.liveRows.getByText(text, { exact: false })).toHaveCount(
			1
		);
	}

	/** The finished page of a test, with one of its rows. */
	async expectLogPage(text: string): Promise<void> {
		await expect(this.liveView).toHaveCount(0, { timeout: LIVE_TIMEOUT });
		await expect(this.quickRows).toHaveCount(0, { timeout: LIVE_TIMEOUT });
		await expect(
			this.log.logTable.getByText(text, { exact: false }).first()
		).toBeVisible({ timeout: LIVE_TIMEOUT });
	}

	async expectQuickRows(text: string): Promise<void> {
		await expect(this.quickRows).toBeVisible({ timeout: LIVE_TIMEOUT });
		await expect(
			this.quickRows.getByText(text, { exact: false }).first()
		).toBeVisible({ timeout: LIVE_TIMEOUT });
	}

	/**
	 * Answers the live log pages with 503 and `Retry-After`, as the server
	 * does while another request builds the run's pages, until the returned
	 * function is called. (Without `Retry-After`, a 503 says building failed.)
	 */
	async holdLivePages(): Promise<() => Promise<void>> {
		const isLivePage = (url: URL) =>
			/\/logs\/live\/(?!tail\b)/.test(url.pathname);
		const handler = (route: Route) =>
			route.fulfill({
				status: 503,
				headers: { 'Retry-After': '1' },
				contentType: 'text/plain',
				body: 'The log pages of this run are being built'
			});
		await this.page.route(isLivePage, handler);

		return () => this.page.unroute(isLivePage, handler);
	}

	// API, for what the pages do not show

	static async expectHandedOver(
		request: APIRequestContext,
		runId: number,
		resultId: number
	): Promise<void> {
		await expect
			.poll(
				async () => {
					const response = await request.get(`/api/v2/runs/${runId}/details`);
					if (!response.ok()) return 'no details';
					const details = (await response.json()) as {
						live_logs?: boolean;
						conclusion?: string;
					};
					return details.live_logs === true ? 'live' : details.conclusion;
				},
				{ message: 'the final import took over the run', timeout: 120_000 }
			)
			.not.toMatch(/^(live|run-running|no details)$/);

		const urls = await request.get(`/api/v2/logs/${resultId}/json`);
		expect(urls.status(), await urls.text()).toBe(200);
		expect(((await urls.json()) as { url: string }).url).not.toContain(
			'/logs/live/'
		);

		const tail = await request.get(
			`/api/v2/logs/live/tail?${new URLSearchParams({
				run: String(runId),
				result: String(resultId)
			})}`
		);
		expect(tail.status()).toBe(404);
	}

	static async expectInterrupted(
		request: APIRequestContext,
		runId: number
	): Promise<void> {
		await expect
			.poll(
				async () => {
					const response = await request.get(`/api/v2/runs/${runId}/details`);
					return ((await response.json()) as { conclusion?: string })
						.conclusion;
				},
				{ timeout: LIVE_TIMEOUT }
			)
			.toBe('run-interrupted');
	}
}

export { LIVE_TIMEOUT, LiveRunPage };
