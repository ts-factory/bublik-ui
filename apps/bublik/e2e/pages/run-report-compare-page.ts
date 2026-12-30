/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: 2026 OKTET LTD */
import { expect, Locator, Page } from '@playwright/test';

import { ReportRecordHover } from '../support/report-record-hover';
import { UrlParams, urlParams } from '../support/url-params';

function attributeSelector(name: string, value: string): string {
	return `[${name}="${value.replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"]`;
}

/** The report page opened with a base run: `?config=<id>&base=<run id>`. */
class RunReportComparePage {
	readonly url: UrlParams;

	constructor(private readonly page: Page) {
		this.url = urlParams(page);
	}

	async goto(
		runId: number,
		configId: number,
		baseRunId: number
	): Promise<void> {
		await this.page.goto(
			`runs/${runId}/report?config=${configId}&base=${baseRunId}`
		);
	}

	get root(): Locator {
		return this.page.getByTestId('run-report-compare-page');
	}

	/** The server builds both reports on request, slowly under load. */
	async expectLoaded(): Promise<void> {
		await expect(this.root).toBeVisible({ timeout: 120_000 });
	}

	run(side: 'base' | 'target'): Locator {
		return this.root.locator(
			`[data-testid="run-report-compare-run"]${attributeSelector(
				'data-side',
				side
			)}`
		);
	}

	async expectRun(side: 'base' | 'target', runId: number): Promise<void> {
		await expect(
			this.run(side).getByRole('link', { name: `Run ${runId}`, exact: true })
		).toBeVisible();
	}

	testBlock(id: string): Locator {
		return this.root.locator(
			`[data-testid="run-report-compare-test"]${attributeSelector(
				'data-report-item-id',
				id
			)}`
		);
	}

	get mapCells(): Locator {
		return this.root.getByTestId('run-report-compare-map-cell');
	}

	/** Change map cells of the records that changed by the threshold or more. */
	get changedMapCells(): Locator {
		return this.root.locator(
			[
				'[data-testid="run-report-compare-map-cell"][data-change="increase"]',
				'[data-testid="run-report-compare-map-cell"][data-change="decrease"]',
				'[data-testid="run-report-compare-map-cell"][data-change="mixed"]'
			].join(', ')
		);
	}

	get records(): Locator {
		return this.root.getByTestId('run-report-compare-record');
	}

	record(id: string): Locator {
		return this.root.locator(
			`[data-testid="run-report-compare-record"]${attributeSelector(
				'data-report-item-id',
				id
			)}`
		);
	}

	/** The line of the header that compares the tags of the two runs. */
	get tags(): Locator {
		return this.root.getByTestId('run-report-compare-tags');
	}

	/** Names of the tags shown with a value that changed, in page order. */
	async tagChangeKeys(): Promise<string[]> {
		const changes = this.tags.getByTestId('run-report-compare-tag-change');

		return changes.evaluateAll((items) =>
			items.map((item) => item.getAttribute('data-key') ?? '')
		);
	}

	/** Tags shown as the ones only one of the runs has. */
	async tagsOnlyIn(side: 'base' | 'target'): Promise<string[]> {
		const tags = this.tags.locator(
			`[data-testid="run-report-compare-tag-only"]${attributeSelector(
				'data-side',
				side
			)} > span:first-child`
		);

		return tags.allInnerTexts();
	}

	get sameTagsToggle(): Locator {
		return this.tags.getByTestId('run-report-compare-tags-same');
	}

	/** The chart and the table of a record, which point at each other. */
	recordHover(id: string): ReportRecordHover {
		return new ReportRecordHover(this.page, this.record(id));
	}

	/** Pick the chart of a record for the stacked chart. */
	async addRecordToStacked(id: string): Promise<void> {
		const record = this.record(id);
		await record.scrollIntoViewIfNeeded();

		// A record renders its chart once it is in view
		const button = record.getByTestId('run-report-stacked-add');
		await expect(button).toBeVisible({ timeout: 30_000 });
		await button.click();
		await expect(button).toHaveAttribute('aria-pressed', 'true');
	}

	async expectSelectedChartCount(count: number): Promise<void> {
		const label = `${count} chart${count === 1 ? '' : 's'} selected`;
		await expect(this.page.getByRole('button', { name: label })).toBeVisible({
			timeout: 15_000
		});
	}

	get stackedDrawer(): Locator {
		return this.page.getByTestId('run-report-stacked-drawer');
	}

	async openStackedDrawer(): Promise<void> {
		const openButton = this.page.getByRole('button', {
			name: 'Stacked',
			exact: true
		});

		if (!(await openButton.isVisible())) {
			await this.page.getByRole('button', { name: /charts? selected/ }).click();
		}

		await openButton.click();
		await this.expectStackedDrawerOpen();
	}

	async expectStackedDrawerOpen(): Promise<void> {
		await expect(this.stackedDrawer).toBeVisible({ timeout: 30_000 });
		await expect(
			this.stackedDrawer.getByText('Stacked Chart', { exact: true })
		).toBeVisible({ timeout: 30_000 });
		await expect(this.stackedDrawer.locator('canvas').first()).toBeVisible({
			timeout: 30_000
		});
	}

	/** What the stacked chart shows: the values of both runs or their change. */
	stackedMode(name: 'Values' | 'Change, %'): Locator {
		return this.stackedDrawer.getByRole('radio', { name, exact: true });
	}

	threshold(percent: number): Locator {
		return this.root.getByRole('radio', { name: `±${percent}%`, exact: true });
	}

	async setThreshold(percent: number): Promise<void> {
		await this.threshold(percent).click();
	}

	async expectThreshold(percent: number): Promise<void> {
		await expect(this.threshold(percent)).toHaveAttribute(
			'aria-checked',
			'true'
		);
	}

	async toggleDifferencesOnly(): Promise<void> {
		await this.root.getByTestId('run-report-compare-changed-only').click();
	}

	async swap(): Promise<void> {
		await this.root.getByTestId('run-report-compare-swap').click();
	}

	async stopComparing(): Promise<void> {
		await this.root.getByTestId('run-report-compare-exit').click();
	}

	/**
	 * On the report of a run: open the Compare popover if it is closed and put
	 * a run ID or a pasted link into its search.
	 */
	async searchPicker(text: string): Promise<void> {
		const input = this.page.getByTestId('run-report-compare-picker-input');

		if (!(await input.isVisible())) {
			await this.page.getByTestId('run-report-compare-picker').click();
		}
		await input.fill(text);
	}

	/** Why the run the search names cannot be compared with. */
	pickerNote(status: 'no-report' | 'missing' | 'current' | 'no-run'): Locator {
		return this.page.locator(
			`[data-testid="run-report-compare-picker-note"][data-status="${status}"]`
		);
	}

	/**
	 * On the report of a run: choose the run to compare it with, named by its
	 * ID or by a link to it.
	 */
	async compareWith(baseRunId: number, link?: string): Promise<void> {
		await this.searchPicker(link ?? String(baseRunId));
		// The run's card when it is among the listed runs; otherwise the row
		// offered once the run is known to have the same report.
		const listed = this.page.locator(
			`[data-testid="run-report-compare-picker-run"][data-run-id="${baseRunId}"]`
		);
		const typed = this.page.locator(
			'[data-testid="run-report-compare-picker-submit"][data-status="comparable"]'
		);

		await listed.or(typed).first().click();
	}
}

export { RunReportComparePage };
