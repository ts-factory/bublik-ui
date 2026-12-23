/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: 2024-2026 OKTET LTD */
import { expect, Locator, Page } from '@playwright/test';

import { exactText } from '../support/e2e-data';
import { applyRulesWith, facetOptionName } from '../support/classification';
import { UrlParams, urlParams } from '../support/url-params';
import { ClassifyDrawer } from './classify-drawer';

type ResultColumn =
	| 'obtained-result'
	| 'artifacts'
	| 'parameters'
	| 'requirements';

type ResultFilterTitle =
	| 'Obtained Result'
	| 'Result Type'
	| 'Verdicts'
	| 'Artifacts'
	| 'Parameters'
	| 'Category'
	| 'Classification';

/** The filters whose options carry a `(<count>)` after the badge. */
const COUNTED_RESULT_FILTERS: ReadonlySet<ResultFilterTitle> = new Set([
	'Category',
	'Classification'
]);

interface DiscriminatingResultBadge {
	column: ResultColumn;
	text: string;
	rowIndex: number;
	matchingRows: number;
	totalRows: number;
}

type ObtainedResultPart = 'all' | 'result' | 'verdicts';

const RUN_URL_PARAMS = {
	expanded: {
		codec: 'lz-string compressed JSON',
		values: 'a map of row id to true',
		whenAbsent: 'the first row is expanded',
		writtenBy:
			'the tree toggles. Migrated on mount from plain JSON and from dot-separated legacy row ids'
	},
	sorting: {
		codec: 'lz-string compressed JSON',
		values: 'a tanstack SortingState',
		whenAbsent: 'the rows are in tree order',
		writtenBy: 'the column headers'
	},
	globalFilter: {
		codec: 'lz-string compressed JSON',
		values: 'a list of strings',
		whenAbsent: 'no toolbar filter is applied',
		writtenBy: 'the toolbar search'
	},
	rowState: {
		codec: 'lz-string compressed JSON',
		values: 'per-row result-table state',
		whenAbsent: 'no result table is open',
		writtenBy: 'opening a result table from a count badge'
	},
	visibility: {
		codec: 'lz-string compressed JSON',
		values: 'a tanstack VisibilityState',
		whenAbsent:
			'localStorage `run-column-visibility[:projectId]`, then the computed default — the URL wins over both',
		writtenBy: 'the Columns menu'
	},
	columnFilters: {
		codec: 'lz-string compressed JSON, written with replaceIn',
		values: 'a map of row id to a tanstack ColumnFiltersState',
		whenAbsent: 'no result-table filter is applied',
		writtenBy: 'result badges and the faceted filters'
	},
	columnOrder: {
		codec: 'JsonParam — plain JSON, *not* compressed',
		values: 'a list of column ids',
		whenAbsent:
			'localStorage `run-column-order[:projectId]`, then the default order',
		writtenBy: 'dragging a column; written to the URL and localStorage both'
	},
	globalRequirements: {
		codec: 'ArrayParam — the key is repeated once per value',
		values: 'requirement names',
		whenAbsent: 'no requirement filter is applied',
		writtenBy: 'the requirements filter'
	},
	targetIterationId: {
		codec: 'NumberParam',
		values: 'an iteration id',
		whenAbsent: 'nothing is targeted',
		writtenBy: 'links that open a run at one iteration'
	},
	resultFilter: {
		codec: 'StringParam',
		values: 'a result column id',
		whenAbsent: 'no column is pre-filtered',
		writtenBy: 'incoming links only — the table does not write it back'
	}
} as const;

type RunUrlParam = keyof typeof RUN_URL_PARAMS;

const RUN_COMPRESSED_URL_PARAMS = [
	'expanded',
	'sorting',
	'globalFilter',
	'rowState',
	'visibility',
	'columnFilters'
] as const satisfies readonly RunUrlParam[];

class RunPage {
	private readonly url: UrlParams;

	constructor(private readonly page: Page) {
		this.url = urlParams(page);
	}

	async goto(runId: number): Promise<void> {
		await this.page.goto(`runs/${runId}`);
		await expect(this.page).toHaveURL(new RegExp(`/runs/${runId}`));
	}

	async expectLoaded(name: string): Promise<void> {
		await expect(this.page.getByTestId('run-table')).toBeVisible({
			timeout: 30_000
		});
		await expect(
			this.page.getByText(name, { exact: false }).first()
		).toBeVisible({ timeout: 30_000 });
	}

	rows(): Locator {
		return this.page.getByTestId('run-row');
	}

	packageRows(options: { expanded?: boolean } = {}): Locator {
		const expanded =
			options.expanded === undefined
				? ''
				: `[data-expanded="${options.expanded}"]`;

		return this.page.locator(
			`[data-testid="run-row"]:not([data-node-type="test"])${expanded}`
		);
	}

	resultTables(): Locator {
		return this.page.getByTestId('run-result-table');
	}

	async expectExpandedPackage(): Promise<void> {
		await expect(this.packageRows({ expanded: true }).first()).toBeVisible({
			timeout: 30_000
		});
	}

	async expectResultTableVisible(): Promise<void> {
		await expect(this.resultTables().first()).toBeVisible({ timeout: 30_000 });
	}

	async expectNoResultTable(): Promise<void> {
		await expect(this.resultTables()).toHaveCount(0);
	}

	get toolbar(): Locator {
		return this.page.getByTestId('run-table-toolbar');
	}

	async previewNok(): Promise<void> {
		await this.toolbar.getByRole('button', { name: 'Preview NOK' }).click();
	}

	async openNok(): Promise<void> {
		await this.toolbar.getByRole('button', { name: 'Open NOK' }).click();
	}

	async resetTable(): Promise<void> {
		await this.toolbar
			.getByRole('button', { name: 'Reset', exact: true })
			.click();
	}

	detail(label: string): Locator {
		return this.page.locator(
			`[data-testid="run-detail"][data-label="${label}"]`
		);
	}

	async expectDetail(label: string, value?: string): Promise<void> {
		const detail = this.detail(label);
		await expect(detail).toBeVisible({ timeout: 30_000 });
		if (value !== undefined) await expect(detail).toContainText(value);
	}

	async toggleFullMode(): Promise<void> {
		await this.page.getByRole('button', { name: /^(Expose|Hide)$/ }).click();
	}

	packageRow(packageName: string): Locator {
		return this.page.locator(
			`[data-testid="run-row"]:not([data-node-type="test"]):not([data-planned="true"])[data-test-name="${packageName}"]`
		);
	}

	/**
	 * The root is open and has a row for each of these packages, in this
	 * order, and none besides.
	 */
	async expectPackageRowsUnderRoot(packageNames: string[]): Promise<void> {
		const names = () =>
			this.packageRows().evaluateAll((rows) =>
				rows.map((row) => row.getAttribute('data-test-name'))
			);

		// The first package row is the root itself.
		await expect
			.poll(async () => (await names()).slice(1), { timeout: 30_000 })
			.toEqual(packageNames);
	}

	/**
	 * The root is open, nothing under it is, and it has these rows in this
	 * order, and none besides: the tests the suite runs itself and its
	 * packages.
	 */
	async expectRowsUnderRoot(
		nodes: Array<{ type: string; name: string }>
	): Promise<void> {
		const rows = () =>
			this.rows().evaluateAll((rows) =>
				rows.map((row) => ({
					type: row.getAttribute('data-node-type'),
					name: row.getAttribute('data-test-name')
				}))
			);

		// The first row is the root itself.
		await expect
			.poll(async () => (await rows()).slice(1), { timeout: 30_000 })
			.toEqual(nodes);
	}

	/**
	 * The test rows that follow `packageRow`, up to the next package: the
	 * tests of the package when it is open. Each test has one row.
	 */
	async expectNoRepeatedTestRowsAfter(packageRow: Locator): Promise<void> {
		const testNames = () =>
			packageRow.evaluate((row) => {
				const names: Array<string | null> = [];
				let next = row.nextElementSibling;

				while (next?.getAttribute('data-node-type') === 'test') {
					names.push(next.getAttribute('data-test-name'));
					next = next.nextElementSibling;
				}

				return names;
			});

		await expect
			.poll(async () => (await testNames()).length, { timeout: 30_000 })
			.toBeGreaterThan(0);

		const names = await testNames();
		expect(names).toEqual([...new Set(names)]);
	}

	// Rows of what a live run has yet to run (data-planned) are left out:
	// they have no results, and share their names with those that have.
	testRow(testName: string): Locator {
		return this.page.locator(
			`[data-testid="run-row"]:not([data-planned="true"])[data-test-name="${testName}"]`
		);
	}

	testNodeRow(testName: string): Locator {
		return this.page.locator(
			`[data-testid="run-row"][data-node-type="test"]:not([data-planned="true"])[data-test-name="${testName}"]`
		);
	}

	/** A test's row among what a live run has yet to run. */
	plannedTestNodeRow(testName: string): Locator {
		return this.page.locator(
			`[data-testid="run-row"][data-node-type="test"][data-planned="true"][data-test-name="${testName}"]`
		);
	}

	resultTable(testName: string): Locator {
		return this.page.locator(
			`[data-testid="run-result-table"][data-test-name="${testName}"]`
		);
	}

	countBadge(row: Locator, columnId: string): Locator {
		return row.locator(
			`[data-testid="tw-badge"][data-column-id="${columnId}"]`
		);
	}

	firstCountBadge(row: Locator): Locator {
		return row.locator('[data-testid="tw-badge"][data-column-id]').first();
	}

	async toggleTreeNode(row: Locator): Promise<void> {
		await row.getByRole('button').first().click();
	}

	testRows(): Locator {
		return this.page.locator(
			'[data-testid="run-row"][data-node-type="test"]:not([data-planned="true"])'
		);
	}

	async expandUntilTestRow(maxDepth = 10): Promise<Locator> {
		for (let depth = 0; depth < maxDepth; depth += 1) {
			if (await this.testRows().first().isVisible()) break;

			const collapsed = this.packageRows({ expanded: false }).first();
			await expect(collapsed).toBeVisible({ timeout: 30_000 });
			await this.toggleTreeNode(collapsed);
		}

		const testRow = this.testRows().first();
		await expect(testRow).toBeVisible({ timeout: 30_000 });
		return testRow;
	}

	async expandPackagePath(packageNames: string[]): Promise<void> {
		// The probes below do not wait: before the tree has rendered they
		// would find no row and leave every package collapsed.
		await expect(this.page.getByTestId('run-row').first()).toBeVisible({
			timeout: 30_000
		});

		for (const name of packageNames) {
			const row = this.page
				.locator(
					`[data-testid="run-row"]:not([data-node-type="test"])[data-test-name="${name}"]`
				)
				.first();

			if (!(await row.isVisible())) continue;

			if ((await row.getAttribute('data-expanded')) === 'true') continue;

			await this.toggleTreeNode(row);
			await expect(row).toHaveAttribute('data-expanded', 'true', {
				timeout: 30_000
			});
		}
	}

	async openResultTableAt(
		packageNames: string[],
		testName: string
	): Promise<Locator> {
		await this.showColumn('Total');
		await this.expandPackagePath(packageNames);

		const testRow = this.testNodeRow(testName).first();
		await expect(testRow).toBeVisible({ timeout: 60_000 });
		await this.countBadge(testRow, 'TOTAL').first().click();

		const table = this.resultTable(testName).first();
		await expect(table).toBeVisible({ timeout: 60_000 });
		await expect
			.poll(() => this.resultRowCount(table), { timeout: 60_000 })
			.toBeGreaterThan(1);

		return table;
	}

	resultCells(table: Locator, columnId: ResultColumn): Locator {
		return table.locator(`[data-column-id="${columnId}"]`);
	}

	resultRowCount(table: Locator): Promise<number> {
		return this.resultCells(table, 'obtained-result').count();
	}

	obtainedResultBadge(table: Locator, index = 0): Locator {
		return this.resultCells(table, 'obtained-result')
			.nth(index)
			.getByTestId('tw-badge')
			.first();
	}

	verdictBadges(table: Locator, index = 0): Locator {
		return this.resultCells(table, 'obtained-result')
			.nth(index)
			.getByTestId('tw-badge');
	}

	artifactBadges(table: Locator, index = 0): Locator {
		return this.resultCells(table, 'artifacts')
			.nth(index)
			.getByTestId('tw-badge');
	}

	parameterButtons(table: Locator, index = 0): Locator {
		return this.resultCells(table, 'parameters').nth(index).locator('button');
	}

	requirementBadges(table: Locator, index = 0): Locator {
		return this.resultCells(table, 'requirements')
			.nth(index)
			.getByTestId('tw-badge');
	}

	async resultIdOf(table: Locator, index = 0): Promise<number> {
		const cell = this.resultCells(table, 'obtained-result').nth(index);
		await expect(cell).toBeVisible({ timeout: 30_000 });

		return Number(await cell.getAttribute('data-result-id'));
	}

	/** The row of the result with this id in an open result table. */
	async resultIndexOf(table: Locator, resultId: number): Promise<number> {
		await expect(this.resultCellOf(table, resultId)).toHaveCount(1, {
			timeout: 30_000
		});

		return this.resultCells(table, 'obtained-result').evaluateAll(
			(cells, id) =>
				cells.findIndex(
					(cell) => cell.getAttribute('data-result-id') === String(id)
				),
			resultId
		);
	}

	/**
	 * Picks a result by a click on its row, clear of the badges and links that
	 * filter or navigate instead, and of the hover tray over its top edge: in
	 * the bottom left corner. A click on a picked row drops it, so a picked
	 * one is left alone.
	 */
	async selectResultCell(cell: Locator): Promise<void> {
		await expect(cell).toBeVisible({ timeout: 30_000 });
		if ((await cell.getAttribute('data-selected')) === null) {
			const box = await cell.boundingBox();
			await cell.click({
				position: { x: 2, y: Math.max(2, (box?.height ?? 0) - 3) }
			});
		}
		await expect(cell).toHaveAttribute('data-selected', '');
	}

	/** Opens the Classify drawer for the picked results, from the selection popover. */
	async classifySelection(): Promise<ClassifyDrawer> {
		const trigger = this.page.getByTestId('bulk-classify-trigger');
		// The popover opens with the first pick, unless it was shut before:
		// then only its pill shows, and the pill opens it.
		await expect(this.page.getByTestId('results-selection-toggle')).toBeVisible(
			{ timeout: 15_000 }
		);
		const opened = await trigger
			.waitFor({ state: 'visible', timeout: 3_000 })
			.then(() => true)
			.catch(() => false);
		if (!opened) {
			await this.page.getByTestId('results-selection-toggle').click();
		}
		await expect(trigger).toBeEnabled({ timeout: 15_000 });
		await trigger.click();
		const drawer = new ClassifyDrawer(this.page);
		await drawer.expectOpen();

		return drawer;
	}

	/** Opens the Classify drawer on a picked row, from the selection popover. */
	async openClassify(table: Locator, index = 0): Promise<ClassifyDrawer> {
		await this.selectResultCell(
			this.resultCells(table, 'obtained-result').nth(index)
		);

		return this.classifySelection();
	}

	/**
	 * Opens the Classify drawer on one row alone, from the Classify button
	 * shown over its obtained result while the row is hovered.
	 */
	async openRowClassify(table: Locator, index = 0): Promise<ClassifyDrawer> {
		const cell = this.resultCells(table, 'obtained-result').nth(index);
		const trigger = cell.getByTestId('result-classify-toggle');

		await expect(cell).toBeVisible({ timeout: 30_000 });
		await cell.hover();
		await expect(trigger).toBeVisible({ timeout: 15_000 });
		await trigger.click();
		const drawer = new ClassifyDrawer(this.page);
		await drawer.expectOpen();

		return drawer;
	}

	/** One stamp per issue under a result's verdicts; `display: contents`, so count them. */
	resultStamps(table: Locator, index = 0): Locator {
		return this.resultCells(table, 'obtained-result')
			.nth(index)
			.locator('[data-testid="result-issue-stamp"]');
	}

	stampKeyLink(stamp: Locator): Locator {
		return stamp.getByTestId('issue-key-link');
	}

	stampCategoryBadge(stamp: Locator, label: string): Locator {
		return stamp
			.locator('[data-category]')
			.filter({ hasText: exactText(label) });
	}

	async expectStampFor(
		table: Locator,
		index: number,
		issueId: number
	): Promise<void> {
		// The stamp itself carries the issue id, so it is matched directly rather
		// than through a descendant filter.
		const stamp = this.resultCells(table, 'obtained-result')
			.nth(index)
			.locator(
				`[data-testid="result-issue-stamp"][data-issue-id="${issueId}"]`
			);
		await expect(stamp).toHaveCount(1, { timeout: 30_000 });
		await expect(this.stampKeyLink(stamp)).toBeVisible({ timeout: 15_000 });
	}

	/** The obtained-result cell of the result with this id, wherever it sits. */
	resultCellOf(table: Locator, resultId: number): Locator {
		return table.locator(
			`[data-column-id="obtained-result"][data-result-id="${resultId}"]`
		);
	}

	async expectNoStampForResult(
		table: Locator,
		resultId: number,
		issueId: number
	): Promise<void> {
		const cell = this.resultCellOf(table, resultId);
		await expect(cell).toHaveCount(1, { timeout: 30_000 });
		await expect(
			cell.locator(
				`[data-testid="result-issue-stamp"][data-issue-id="${issueId}"]`
			)
		).toHaveCount(0, { timeout: 30_000 });
	}

	async expectNoStampFor(
		table: Locator,
		index: number,
		issueId: number
	): Promise<void> {
		await expect(
			this.resultCells(table, 'obtained-result')
				.nth(index)
				.locator(
					`[data-testid="result-issue-stamp"][data-issue-id="${issueId}"]`
				)
		).toHaveCount(0, { timeout: 30_000 });
	}

	/** Picks `label` in the result table's faceted filter titled `title`. */
	async toggleResultFacetOption(
		table: Locator,
		title: ResultFilterTitle,
		label: string
	): Promise<void> {
		await this.facetedFilter(table, title).click();
		const option = this.page.getByRole('option', {
			name: COUNTED_RESULT_FILTERS.has(title) ? facetOptionName(label) : label,
			exact: true
		});
		await expect(option).toBeVisible({ timeout: 15_000 });
		await option.click();
		await this.page.keyboard.press('Escape');
		await expect(option).toBeHidden({ timeout: 15_000 });
	}

	/**
	 * Picks a result type in its facet, whose options read as the badges in the
	 * cells do: EXPECTED, UNEXPECTED, NOT RUN.
	 */
	async toggleResultType(
		table: Locator,
		type: 'Expected' | 'Unexpected' | 'Not Run'
	): Promise<void> {
		await this.toggleResultFacetOption(
			table,
			'Result Type',
			type.toUpperCase()
		);
	}

	get applyRulesButton(): Locator {
		return this.page.getByRole('banner').getByTestId('apply-rules-button');
	}

	/** Applies the rules from the run header and resolves with the toast's wording. */
	async applyRules(): Promise<string> {
		return applyRulesWith(this.page, this.applyRulesButton);
	}

	/** The run submenu's Issues item in the sidebar, a link once the run has issues. */
	runSidebarIssuesLink(runId: number): Locator {
		return this.page
			.getByRole('navigation')
			.locator(`a[href*="/runs/${runId}/issues"]`);
	}

	get runSidebarIssueCount(): Locator {
		return this.page.getByTestId('run-sidebar-issue-count');
	}

	/** The N of the run submenu's "N | Open" badge, once it shows. */
	async readRunSidebarOpenIssueCount(): Promise<number> {
		const text = (await this.runSidebarIssueCount.textContent()) ?? '';

		return Number(/^(\d+)\s*\|\s*Open$/i.exec(text.trim())?.[1]);
	}

	async clickResultBadge(
		table: Locator,
		columnId: ResultColumn,
		text: string
	): Promise<void> {
		const items =
			columnId === 'parameters'
				? this.resultCells(table, columnId).locator('button')
				: this.resultCells(table, columnId).getByTestId('tw-badge');

		await items
			.filter({ hasText: exactText(text) })
			.first()
			.click();
	}

	async resultValuesByRow(
		table: Locator,
		columnId: ResultColumn,
		part: ObtainedResultPart = 'all'
	): Promise<string[][]> {
		return table.evaluate(
			(root, { column, part: which }) => {
				const cells = Array.from(
					root.querySelectorAll(`[data-column-id="${column}"]`)
				);

				return cells.map((cell) => {
					const items = Array.from(
						cell.querySelectorAll('[data-testid="tw-badge"], button')
					).map((item) => (item.textContent ?? '').trim());

					if (which === 'result') return items.slice(0, 1);
					if (which === 'verdicts') return items.slice(1);

					return items;
				});
			},
			{ column: columnId, part }
		);
	}

	async pickDiscriminatingResultBadge(
		table: Locator,
		columnId: ResultColumn,
		part: ObtainedResultPart = 'all'
	): Promise<DiscriminatingResultBadge> {
		const byRow = await this.resultValuesByRow(table, columnId, part);
		const counts = new Map<string, number[]>();

		for (const [rowIndex, values] of byRow.entries()) {
			for (const value of new Set(values)) {
				counts.set(value, [...(counts.get(value) ?? []), rowIndex]);
			}
		}

		for (const [text, rows] of counts) {
			if (rows.length === byRow.length || !text) continue;

			return {
				column: columnId,
				text,
				rowIndex: rows[0],
				matchingRows: rows.length,
				totalRows: byRow.length
			};
		}

		throw new Error(
			`No value in the result table's "${columnId}" column is carried by only some of its ${byRow.length} rows, so clicking one cannot be observed. Check the fixture plan.`
		);
	}

	async expectResultRowsNarrowedTo(
		table: Locator,
		columnId: ResultColumn,
		text: string,
		expectedRows: number,
		part: ObtainedResultPart = 'all'
	): Promise<void> {
		await expect
			.poll(() => this.resultRowCount(table), {
				timeout: 15_000,
				message: `result rows after filtering by "${text}"`
			})
			.toBe(expectedRows);

		const byRow = await this.resultValuesByRow(table, columnId, part);
		expect(byRow).toHaveLength(expectedRows);
		for (const values of byRow) {
			expect(values).toContain(text);
		}
	}

	async expectResultRowsNarrowedByResult(
		table: Locator,
		text: string,
		before: number
	): Promise<void> {
		await expect
			.poll(() => this.resultRowCount(table), {
				timeout: 15_000,
				message: `result rows after filtering by "${text}"`
			})
			.toBeLessThan(before);

		const byRow = await this.resultValuesByRow(
			table,
			'obtained-result',
			'result'
		);

		expect(byRow.length).toBeGreaterThan(0);
		for (const values of byRow) {
			expect(values).toContain(text);
		}
	}

	facetedFilter(table: Locator, title: ResultFilterTitle): Locator {
		return table.getByRole('button', { name: new RegExp(`^${title}`) }).first();
	}

	async expectToolbarVisible(table: Locator): Promise<void> {
		await expect(this.facetedFilter(table, 'Obtained Result')).toBeVisible({
			timeout: 15_000
		});
	}

	/** The toolbar's Select All, pressed while every listed result is selected. */
	selectAllButton(table: Locator): Locator {
		return table.getByTestId('result-table-select-all');
	}

	selectedResultCount(table: Locator): Promise<number> {
		return table
			.locator('[data-column-id="obtained-result"][data-selected]')
			.count();
	}

	/** The rows a click or Select All can pick: the plain passes cannot be. */
	selectableResultCells(table: Locator): Locator {
		return table.locator('[data-column-id="obtained-result"][data-selectable]');
	}

	selectableResultCount(table: Locator): Promise<number> {
		return this.selectableResultCells(table).count();
	}

	/**
	 * The facet reports `label` as picked. Where the toolbar has room its
	 * trigger shows the picked values; a narrow toolbar shows only their
	 * count there, and the facet's list ticks the picked options.
	 */
	async expectFacetedFilterReports(
		table: Locator,
		title: ResultFilterTitle,
		label: string
	): Promise<void> {
		const trigger = this.facetedFilter(table, title);

		// Something is picked once the trigger says more than its title.
		await expect(trigger).not.toHaveText(title, { timeout: 15_000 });
		if ((await trigger.innerText()).includes(label)) return;

		await trigger.click();
		const picked = this.page
			.locator('[cmdk-item][aria-checked="true"]')
			.filter({ hasText: label });
		await expect(picked).toHaveCount(1, { timeout: 15_000 });
		// A tooltip under the pointer may take the first Escape on webkit.
		await expect(async () => {
			await this.page.keyboard.press('Escape');
			await expect(picked).toBeHidden({ timeout: 1_000 });
		}).toPass({ timeout: 15_000 });
	}

	async expectNoFacetedFilterSelection(table: Locator): Promise<void> {
		for (const title of [
			'Obtained Result',
			'Result Type',
			'Verdicts',
			'Artifacts',
			'Parameters'
		] as const) {
			await expect(this.facetedFilter(table, title)).toHaveText(title, {
				timeout: 15_000
			});
		}
	}

	async resetResultFilters(table: Locator): Promise<void> {
		await table
			.getByRole('button', { name: 'Reset', exact: true })
			.first()
			.click();
	}

	async expectColumnFiltersInUrl(): Promise<void> {
		await this.url.expectWritten('columnFilters');
	}

	async gotoWithParams(
		runId: number,
		params: Record<string, string | string[]>
	): Promise<void> {
		const searchParams = new URLSearchParams();
		for (const [key, value] of Object.entries(params)) {
			for (const item of Array.isArray(value) ? value : [value]) {
				searchParams.append(key, item);
			}
		}

		const search = searchParams.size ? `?${searchParams.toString()}` : '';
		await this.page.goto(`runs/${runId}${search}`);
		await expect(this.page).toHaveURL(new RegExp(`/runs/${runId}`));
	}

	async expectParams(expected: Record<string, string | null>): Promise<void> {
		await this.url.expect(expected);
	}

	async expectParamsPresent(keys: readonly string[]): Promise<void> {
		await this.url.expectPresent(keys);
	}

	async expectParamsAbsent(keys: readonly string[]): Promise<void> {
		await this.url.expectAbsent(keys);
	}

	paramValue(key: string): string | null {
		return this.url.get(key);
	}

	async expectRepeatedParam(
		key: string,
		values: readonly string[]
	): Promise<void> {
		await this.url.expectRepeated(key, values);
	}

	async expectCompressedParams(
		keys: readonly string[] = RUN_COMPRESSED_URL_PARAMS
	): Promise<void> {
		for (const key of keys) await this.url.expectWritten(key);
	}

	async expectParamsUnchangedWhile(
		keys: readonly string[],
		action: () => Promise<void>
	): Promise<void> {
		await this.url.expectUnchangedWhile(keys, action);
	}

	captureLink(): string {
		return this.page.url();
	}

	async expandedRowNames(): Promise<string[]> {
		return this.page
			.locator('[data-testid="run-row"][data-expanded="true"]')
			.evaluateAll((rows) =>
				rows.map((row) => row.getAttribute('data-test-name') ?? '')
			);
	}

	async expectExpandedRowNames(names: readonly string[]): Promise<void> {
		await expect
			.poll(async () => (await this.expandedRowNames()).sort(), {
				timeout: 30_000,
				message: 'expanded rows'
			})
			.toEqual([...names].sort());
	}

	async visibleColumnLabels(): Promise<string[]> {
		return this.page
			.getByTestId('run-table')
			.locator('thead th')
			.evaluateAll((cells) =>
				cells.map((cell) => (cell.textContent ?? '').trim()).filter(Boolean)
			);
	}

	get columnsMenuTrigger(): Locator {
		return this.page
			.getByTestId('run-table-toolbar')
			.getByRole('button', { name: /Columns/ });
	}

	async openColumnsMenu(): Promise<void> {
		await this.columnsMenuTrigger.click();
		await expect(this.page.getByRole('menu')).toBeVisible({ timeout: 15_000 });
	}

	async toggleColumn(label: string): Promise<void> {
		await this.openColumnsMenu();
		await this.page.getByRole('menu').getByText(label, { exact: true }).click();
		await this.page.keyboard.press('Escape');
	}

	private columnsMenuItems(): Locator {
		return this.page.getByRole('menu').getByTestId('column-visibility-item');
	}

	private async closeColumnsMenu(): Promise<void> {
		await this.page.keyboard.press('Escape');
		await expect(this.page.getByRole('menu')).toBeHidden({ timeout: 15_000 });
	}

	private openColumnsMenuIds(): Promise<string[]> {
		return this.columnsMenuItems().evaluateAll((items) =>
			items.map((item) => item.getAttribute('data-column-id') ?? '')
		);
	}

	/** Column ids as the Columns menu lists them, hidden columns included. */
	async columnsMenuOrder(): Promise<string[]> {
		await this.openColumnsMenu();
		const ids = await this.openColumnsMenuIds();
		await this.closeColumnsMenu();

		return ids;
	}

	/** Column ids of the visible header cells, left to right, without the tree. */
	headerColumnOrder(): Promise<string[]> {
		return this.page
			.getByTestId('run-table')
			.locator('thead')
			.first()
			.locator('th[data-column-id]')
			.evaluateAll((cells) =>
				cells
					.map((cell) => cell.getAttribute('data-column-id') ?? '')
					.filter((id) => id !== 'TREE')
			);
	}

	async showAllColumns(): Promise<void> {
		await this.openColumnsMenu();
		const hiddenIds = await this.columnsMenuItems()
			.and(this.page.locator('[data-state="unchecked"]'))
			.evaluateAll((items) =>
				items.map((item) => item.getAttribute('data-column-id') ?? '')
			);

		for (const id of hiddenIds) {
			const item = this.columnsMenuItems().and(
				this.page.locator(`[data-column-id="${id}"]`)
			);
			await item.click();
			await expect(item).toHaveAttribute('data-state', 'checked');
		}

		await this.closeColumnsMenu();
	}

	/** Reads the Columns menu that is already open. */
	async expectColumnsMenuToLeadWith(ids: string[]): Promise<void> {
		await expect
			.poll(
				async () => (await this.openColumnsMenuIds()).slice(0, ids.length),
				{ timeout: 15_000 }
			)
			.toEqual(ids);
	}

	/** Reads the Columns menu that is already open. */
	async expectColumnsMenuTotalsToLeadTheirColumns(): Promise<void> {
		const totalled: Record<string, string[]> = {
			TOTAL: ['RUN'],
			EXPECTED_TOTAL: ['PASSED_EXPECTED', 'FAILED_EXPECTED'],
			UNEXPECTED_TOTAL: ['PASSED_UNEXPECTED', 'FAILED_UNEXPECTED']
		};
		const followers = (ids: string[]) =>
			Object.fromEntries(
				Object.entries(totalled).map(([total, columns]) => {
					const next = ids[ids.indexOf(total) + 1];

					return [total, columns.includes(next) ? 'its column' : next ?? null];
				})
			);

		await expect
			.poll(async () => followers(await this.openColumnsMenuIds()), {
				timeout: 15_000,
				message: 'the column after each total in the Columns menu'
			})
			.toEqual({
				TOTAL: 'its column',
				EXPECTED_TOTAL: 'its column',
				UNEXPECTED_TOTAL: 'its column'
			});
	}

	async expectColumnsMenuOrder(ids: string[]): Promise<void> {
		await expect
			.poll(() => this.columnsMenuOrder(), { timeout: 15_000 })
			.toEqual(ids);
	}

	/** Expects every column to be shown, since the menu lists hidden ones too. */
	async expectHeaderToMatchColumnsMenu(): Promise<void> {
		const menuOrder = await this.columnsMenuOrder();

		await expect
			.poll(() => this.headerColumnOrder(), {
				timeout: 15_000,
				message: 'header columns in the Columns menu order'
			})
			.toEqual(menuOrder);
	}

	async expectRowCountAbove(previous: number): Promise<void> {
		await expect
			.poll(() => this.rows().count(), { timeout: 30_000 })
			.toBeGreaterThan(previous);
	}

	async openCompareForm(): Promise<Locator> {
		await this.page
			.getByRole('button', { name: 'Compare', exact: true })
			.first()
			.click();

		const form = this.page.locator('form').filter({ hasText: 'Compare Runs' });
		await expect(form).toBeVisible({ timeout: 15_000 });
		return form;
	}

	commentValue(): Locator {
		return this.page.getByTestId('run-comment-value');
	}

	loginRequiredAction(message: string): Locator {
		return this.page.getByRole('button', { name: message, exact: true });
	}

	async openCommentEditor(): Promise<void> {
		await this.page
			.getByRole('banner')
			.getByRole('button', { name: /^(Edit|Add a comment)$/ })
			.click();
		await expect(this.page.getByTestId('run-comment-drawer')).toBeVisible({
			timeout: 15_000
		});
	}

	async submitComment(comment: string): Promise<void> {
		const textarea = this.page.getByPlaceholder('Run comment...');
		await textarea.fill(comment);
		await this.page
			.getByRole('button', {
				name: comment === '' ? 'Delete' : /^(Create|Update)$/
			})
			.click();
		await expect(this.page.getByTestId('run-comment-drawer')).toBeHidden({
			timeout: 15_000
		});
	}

	async expectComment(comment: string): Promise<void> {
		await expect(this.commentValue()).toHaveText(comment, { timeout: 15_000 });
	}

	async expectNoComment(): Promise<void> {
		await expect(this.page.getByTestId('run-comment-add')).toBeVisible({
			timeout: 15_000
		});
	}

	async showColumn(label: string): Promise<void> {
		await this.toolbar.getByRole('button', { name: 'Columns' }).click();
		const menu = this.page.getByRole('menu');
		await expect(menu).toBeVisible({ timeout: 15_000 });
		await menu.getByText(label, { exact: true }).click();
		await this.page.keyboard.press('Escape');
		await expect(menu).toBeHidden({ timeout: 15_000 });
	}

	noteCell(row: Locator): Locator {
		return row.getByTestId('run-note-cell');
	}

	notePopover(heading: string): Locator {
		return this.page
			.getByRole('dialog')
			.filter({ has: this.page.getByRole('heading', { name: heading }) });
	}

	async addNote(row: Locator, note: string): Promise<void> {
		await this.noteCell(row).getByRole('button', { name: 'Add Note' }).click();

		const popover = this.notePopover('Add Note');
		await expect(popover).toBeVisible({ timeout: 15_000 });
		await popover.getByPlaceholder('Example note...').fill(note);
		await popover.getByRole('button', { name: 'Submit' }).click();
		await expect(popover).toBeHidden({ timeout: 15_000 });
	}

	async expectNote(row: Locator, note: string): Promise<void> {
		await expect(this.noteCell(row).locator('pre')).toHaveText(note, {
			timeout: 30_000
		});
	}

	async expectNoNote(row: Locator): Promise<void> {
		await expect(
			this.noteCell(row).getByRole('button', { name: 'Add Note' })
		).toBeVisible({ timeout: 30_000 });
	}

	async deleteNote(row: Locator): Promise<void> {
		await this.noteCell(row).getByRole('button').first().click();

		const popover = this.notePopover('Notes');
		await expect(popover).toBeVisible({ timeout: 15_000 });
		await popover.getByRole('button', { name: 'Delete Note' }).first().click();

		const confirm = this.page.getByRole('alertdialog');
		await expect(confirm).toBeVisible({ timeout: 15_000 });
		await confirm.getByRole('button', { name: 'Delete' }).click();
		await this.page.keyboard.press('Escape');
	}

	compromiseTrigger(): Locator {
		return this.page.getByRole('button', { name: 'Compromised form' });
	}

	async openCompromiseForm(): Promise<Locator> {
		await this.compromiseTrigger().click();

		const form = this.page
			.locator('form')
			.filter({ hasText: 'Mark as compromised' });
		await expect(form).toBeVisible({ timeout: 15_000 });
		return form;
	}

	async markCompromised(values: {
		comment: string;
		bugId: string;
	}): Promise<void> {
		const form = await this.openCompromiseForm();
		await form.getByLabel('Comment').fill(values.comment);
		await form.getByLabel('Bug ID').fill(values.bugId);
		await form.getByRole('button', { name: 'Submit' }).click();
	}

	async removeCompromised(): Promise<void> {
		await this.compromiseTrigger().click();
		await this.page
			.getByRole('button', { name: 'Remove compomised status' })
			.click();
	}

	async expectCompromised(): Promise<void> {
		await expect(this.compromiseTrigger()).toHaveText(/Run is compromised/, {
			timeout: 30_000
		});
	}

	async expectNotCompromised(): Promise<void> {
		await expect(this.compromiseTrigger()).toHaveText(/Mark as compromised/, {
			timeout: 30_000
		});
	}

	async ensureNotCompromised(): Promise<void> {
		const trigger = this.compromiseTrigger();
		await expect(trigger).toBeVisible({ timeout: 30_000 });

		if (/Run is compromised/.test((await trigger.textContent()) ?? '')) {
			await this.removeCompromised();
		}

		await this.expectNotCompromised();
	}

	/**
	 * The History links of the table's results, which carry each result's
	 * parameters; not the test's own one in the filter toolbar, which
	 * `openTestNodeHistory()` follows.
	 */
	historyLink(testName: string): Locator {
		return this.resultTable(testName)
			.getByRole('link', { name: 'History' })
			.and(
				this.page.locator(':not([data-testid="result-table-history-link"])')
			);
	}

	async openResultHistoryMenu(testName: string): Promise<void> {
		await this.resultTable(testName)
			.locator('button[aria-haspopup="menu"]')
			.first()
			.click();
		await expect(this.page.getByRole('menu')).toBeVisible({ timeout: 15_000 });
	}

	async chooseHistoryLink(
		label: string,
		section: 'direct' | 'prefilled' = 'direct'
	): Promise<void> {
		const items = this.page.getByRole('menuitem', { name: label, exact: true });
		await (section === 'direct' ? items.first() : items.last()).click();
	}

	/**
	 * Expands the test row and follows the History link at the end of its
	 * result table's filter toolbar.
	 */
	async openTestNodeHistory(row: Locator): Promise<void> {
		const testName = (await row.getAttribute('data-test-name')) ?? '';

		await this.toggleTreeNode(row);

		const table = this.resultTable(testName).first();
		await expect(table).toBeVisible({ timeout: 60_000 });
		await table.getByTestId('result-table-history-link').click();
	}
}

export { RUN_COMPRESSED_URL_PARAMS, RUN_URL_PARAMS, RunPage };
export type {
	DiscriminatingResultBadge,
	ObtainedResultPart,
	ResultColumn,
	ResultFilterTitle
};
