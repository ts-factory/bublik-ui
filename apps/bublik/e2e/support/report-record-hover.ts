/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: 2026 OKTET LTD */
import { expect, Locator, Page } from '@playwright/test';

/**
 * The chart and the table of one report record, which point at each other:
 * a value under the pointer in one of them is shown in the other.
 */
class ReportRecordHover {
	constructor(private readonly page: Page, private readonly record: Locator) {}

	private get canvas(): Locator {
		return this.record.locator('canvas').first();
	}

	/** ECharts puts the tooltip next to the element that holds the canvas. */
	get chartTooltip(): Locator {
		return this.record.locator('div:has(> canvas) + div').first();
	}

	/** Table cells marked as the ones the chart points at. */
	get markedCells(): Locator {
		return this.record.locator('td[data-hover]');
	}

	/** A record renders its chart and its table once it is in view. */
	async expectRendered(): Promise<void> {
		await this.record.scrollIntoViewIfNeeded();
		await expect(this.canvas).toBeVisible({ timeout: 30_000 });
		await expect(this.record.locator('tbody tr').first()).toBeVisible({
			timeout: 30_000
		});
	}

	/**
	 * Point at a value of the first row a chart can show: a chart of a report
	 * plots numbers only, and an x value can be a list, e.g. of packet sizes.
	 */
	async pointAtTableValue(): Promise<void> {
		const rows = this.record.locator('tbody tr');
		const xValues = await rows.locator('td:first-child').allInnerTexts();
		const index = xValues.findIndex(
			(value) => value.trim() !== '' && Number.isFinite(Number(value))
		);
		if (index < 0) {
			throw new Error(
				'Required E2E capability is missing: the table of the record has no numeric x value.'
			);
		}

		await rows.nth(index).locator('td').nth(1).hover();
	}

	async expectChartTooltip(): Promise<void> {
		await expect(this.chartTooltip).toBeVisible({ timeout: 15_000 });
		await expect(this.chartTooltip).not.toBeEmpty();
	}

	/** Move the pointer over the middle of the chart, where its points are. */
	async pointAtChart(): Promise<void> {
		await this.canvas.scrollIntoViewIfNeeded();
		const box = await this.canvas.boundingBox();
		if (!box) throw new Error('The chart of the record has no size.');

		const x = box.x + box.width / 2;
		const y = box.y + box.height / 2;

		// A chart reacts to the pointer moving, not to its arrival
		await this.page.mouse.move(x - 4, y);
		await this.page.mouse.move(x, y, { steps: 4 });
	}

	async expectTableRowMarked(): Promise<void> {
		await expect
			.poll(() => this.markedCells.count(), { timeout: 15_000 })
			.toBeGreaterThan(0);
	}
}

export { ReportRecordHover };
