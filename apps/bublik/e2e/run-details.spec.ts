/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: 2024-2026 OKTET LTD */
import { expect, test } from './support/test';
import type { APIRequestContext, Locator, Page } from '@playwright/test';

import { DashboardPage } from './pages/dashboard-page';
import { IssuePage } from './pages/issue-page';
import { IssuesPage } from './pages/issues-page';
import { LogPage } from './pages/log-page';
import { RunPage } from './pages/run-page';
import type { DiscriminatingResultBadge } from './pages/run-page';
import { RunReportPage } from './pages/run-report-page';
import { RunsPage } from './pages/runs-page';
import { Sidebar } from './pages/sidebar';
import { HistoryPage } from './pages/history-page';
import { CATEGORY_BADGE, IssueCleanup } from './support/classification';
import {
	firstResultNode,
	importedRunId,
	projectIdByName,
	reportConfiguredImportedRun,
	representativeImportedRun
} from './support/e2e-data';
import { and, given, then, when } from './support/gherkin';
import { requireCapability } from './support/capabilities';
import { requireManifest } from './support/manifest';
import {
	artifactResultCase,
	claimFailingResult,
	classifiableRun,
	classifiableTestPaths,
	mutableRun,
	representativeNokRun,
	requirementResultCase
} from './support/sample-cases';
import type {
	ClassifiableRun,
	ClassifiableTestPath,
	ClassifyingScenario,
	ResultTableCase
} from './support/sample-cases';

const issueCleanup = new IssueCleanup('run');

function classifiable(): {
	run: ClassifiableRun;
	failing: ClassifiableTestPath;
} {
	const run = requireCapability(
		classifiableRun(requireManifest()),
		'Fixture manifest contains no second NOK run safe to classify.'
	);
	const failing = requireCapability(
		classifiableTestPaths(run)[0],
		'The classifiable run has no failing test with a verdict.'
	);

	return { run, failing };
}

/** The fixture run's page with the first failing test's result table open. */
async function openClassifiableResultTable(
	page: Page
): Promise<{ runPage: RunPage; table: Locator; run: ClassifiableRun }> {
	const { run, failing } = classifiable();
	const runPage = new RunPage(page);

	await runPage.goto(run.runId);
	await runPage.expectLoaded(run.expectedRun.name);
	const table = await runPage.openResultTableAt(
		failing.path.slice(0, -1),
		failing.testName
	);

	return { runPage, table, run };
}

/**
 * The result table holding the failing result this scenario leased, so no
 * other write scenario stamps the same result while it runs.
 */
async function openClaimedResultTable(
	page: Page,
	request: APIRequestContext,
	scenario: ClassifyingScenario
): Promise<{
	runPage: RunPage;
	table: Locator;
	run: ClassifiableRun;
	testName: string;
	resultId: number;
}> {
	const failing = await claimFailingResult(request, scenario);
	const runPage = new RunPage(page);

	await runPage.goto(failing.run.runId);
	await runPage.expectLoaded(failing.run.expectedRun.name);
	const table = await runPage.openResultTableAt(
		failing.path.slice(0, -1),
		failing.testName
	);

	return {
		runPage,
		table,
		run: failing.run,
		testName: failing.testName,
		resultId: failing.resultId
	};
}

function nokRun() {
	const representative = requireCapability(
		representativeNokRun(requireManifest()),
		'Fixture manifest contains no NOK samples.'
	);

	return { ...representative, runId: importedRunId(representative.bundle) };
}

function scratchRun() {
	const scratch = requireCapability(
		mutableRun(requireManifest()),
		'Fixture manifest contains no healthy run that is safe to mutate.'
	);

	return { ...scratch, runId: importedRunId(scratch.bundle) };
}

function artifactRun(): ResultTableCase {
	return requireCapability(
		artifactResultCase(requireManifest()),
		'Fixture manifest contains no test path whose results report differing artifacts.'
	);
}

function requirementRun(): ResultTableCase {
	return requireCapability(
		requirementResultCase(requireManifest()),
		'Fixture manifest contains no test path whose results carry both requirements and verdicts.'
	);
}

async function openResultTable(page: Page, testCase: ResultTableCase) {
	const runPage = new RunPage(page);

	await runPage.goto(testCase.runId);
	await runPage.expectLoaded(testCase.bundle.expectedRuns[0].name);

	const table = await runPage.openResultTableAt(
		testCase.path.slice(0, -1),
		testCase.testName
	);

	return { runPage, table };
}

function nokVerdictCase() {
	const manifest = requireManifest();

	for (const bundle of manifest.bundles) {
		if (!bundle.runId) continue;

		for (const expectedRun of bundle.expectedRuns) {
			const sample = (expectedRun.sampleTests.unexpectedFailed ?? []).find(
				(entry) => entry.verdicts.length > 0
			);

			if (sample) {
				return {
					bundle,
					expectedRun,
					runId: importedRunId(bundle),
					testName: sample.name || sample.pathStr
				};
			}
		}
	}

	return null;
}

function historyParams(url: string): URLSearchParams {
	return new URL(url).searchParams;
}

test.describe('Run Details Page', () => {
	test.afterEach(async ({ page }, testInfo) => {
		if (testInfo.tags.includes('@issues-write')) {
			await issueCleanup.sweep(page.request);
		}

		const cleanups: string[] = [];

		if (testInfo.tags.includes('@compromised')) cleanups.push('compromised/');
		if (testInfo.tags.includes('@comments')) cleanups.push('comment/');
		if (!cleanups.length) return;

		const { runId } = scratchRun();

		for (const resource of cleanups) {
			await page.request
				.delete(`/api/v2/runs/${runId}/${resource}`)
				.catch(() => undefined);
		}
	});

	// eslint-disable-next-line playwright/expect-expect
	test(
		'Run details show the metadata recorded in the manifest',
		{ tag: ['@smoke'] },
		async ({ page }) => {
			const runPage = new RunPage(page);
			const { expectedRun, runId } = representativeImportedRun(
				requireManifest()
			);

			await given('the fixture manifest describes an imported run', () =>
				expect(runId).toBeGreaterThan(0)
			);
			await when("I open that run's page", async () => {
				await runPage.goto(runId);
				await runPage.expectLoaded(expectedRun.name);
			});
			await then('the info card shows the run id', () =>
				runPage.expectDetail('Run ID', String(runId))
			);
			await and('the info card shows the conclusion', () =>
				runPage.expectDetail('Conclusion')
			);
		}
	);

	// eslint-disable-next-line playwright/expect-expect
	test('Exposing the run info reveals the full detail set', async ({
		page
	}) => {
		const runPage = new RunPage(page);
		const { expectedRun, runId } = representativeImportedRun(requireManifest());

		await given("I open an imported run's page", async () => {
			await runPage.goto(runId);
			await runPage.expectLoaded(expectedRun.name);
		});
		await when('I expose the full run info', () => runPage.toggleFullMode());
		await then(
			'the info card also shows the run status and duration',
			async () => {
				await runPage.expectDetail('Status');
				await runPage.expectDetail('Duration');
			}
		);
	});

	test('Expanding a package reveals the tests it contains', async ({
		page
	}) => {
		const runPage = new RunPage(page);
		const { expectedRun, runId } = representativeImportedRun(requireManifest());
		let rowsBefore = 0;

		await given("I open an imported run's page", async () => {
			await runPage.goto(runId);
			await runPage.expectLoaded(expectedRun.name);
			rowsBefore = await runPage.rows().count();
		});
		await when('I expand the first collapsed package of the tree', async () => {
			const collapsed = runPage.packageRows({ expanded: false }).first();
			await expect(collapsed).toBeVisible({ timeout: 30_000 });
			await runPage.toggleTreeNode(collapsed);
		});
		await then('more rows are shown than before', () =>
			runPage.expectRowCountAbove(rowsBefore)
		);
	});

	// eslint-disable-next-line playwright/expect-expect
	test(
		'Duration, Objective and Notes lead the Columns menu by default',
		{ tag: ['@run'] },
		async ({ page }) => {
			const runPage = new RunPage(page);
			const { expectedRun, runId } = representativeImportedRun(
				requireManifest()
			);

			await given(
				"I open an imported run's page without a saved column order",
				async () => {
					await runPage.goto(runId);
					await runPage.expectLoaded(expectedRun.name);
				}
			);
			await when('I open the Columns menu', () => runPage.openColumnsMenu());
			await then('Duration, Objective and Notes are listed first', () =>
				runPage.expectColumnsMenuToLeadWith(['DURATION', 'Objective', 'Notes'])
			);
		}
	);

	// eslint-disable-next-line playwright/expect-expect
	test(
		'Each total leads the columns it totals in the Columns menu',
		{ tag: ['@run'] },
		async ({ page }) => {
			const runPage = new RunPage(page);
			const { expectedRun, runId } = representativeImportedRun(
				requireManifest()
			);

			await given(
				"I open an imported run's page without a saved column order",
				async () => {
					await runPage.goto(runId);
					await runPage.expectLoaded(expectedRun.name);
				}
			);
			await when('I open the Columns menu', () => runPage.openColumnsMenu());
			await then(
				'Total, Expected Total and Unexpected Total each come right before a column they total',
				() => runPage.expectColumnsMenuTotalsToLeadTheirColumns()
			);
		}
	);

	// eslint-disable-next-line playwright/expect-expect
	test(
		'The table header lists columns in the Columns menu order',
		{ tag: ['@run'] },
		async ({ page }) => {
			const runPage = new RunPage(page);
			const { expectedRun, runId } = representativeImportedRun(
				requireManifest()
			);

			await given("I open an imported run's page", async () => {
				await runPage.goto(runId);
				await runPage.expectLoaded(expectedRun.name);
			});
			await when('I show every column from the Columns menu', () =>
				runPage.showAllColumns()
			);
			await then(
				'the table header lists the columns in the Columns menu order',
				() => runPage.expectHeaderToMatchColumnsMenu()
			);
		}
	);

	// eslint-disable-next-line playwright/expect-expect
	test(
		'A column order from the link reorders the table header and the Columns menu alike',
		{ tag: ['@run', '@url-params'] },
		async ({ page }) => {
			const runPage = new RunPage(page);
			const { expectedRun, runId } = representativeImportedRun(
				requireManifest()
			);
			let linkOrder: string[] = [];

			await given('a link that reverses the default column order', async () => {
				await runPage.goto(runId);
				await runPage.expectLoaded(expectedRun.name);
				linkOrder = (await runPage.columnsMenuOrder()).reverse();
			});
			await when('I open that link and show every column', async () => {
				await runPage.gotoWithParams(runId, {
					columnOrder: JSON.stringify(['TREE', ...linkOrder])
				});
				await runPage.expectLoaded(expectedRun.name);
				await runPage.showAllColumns();
			});
			await then("the Columns menu lists the columns in the link's order", () =>
				runPage.expectColumnsMenuOrder(linkOrder)
			);
			await and(
				'the table header lists the columns in the Columns menu order',
				() => runPage.expectHeaderToMatchColumnsMenu()
			);
		}
	);

	// eslint-disable-next-line playwright/expect-expect
	test(
		'Open NOK expands the result tables of the unexpected results',
		{ tag: ['@needs-nok'] },
		async ({ page }) => {
			const runPage = new RunPage(page);
			const { expectedRun, runId } = nokRun();

			await given('I open a run that has unexpected results', async () => {
				await runPage.goto(runId);
				await runPage.expectLoaded(expectedRun.name);
			});
			await when('I press Open NOK', () => runPage.openNok());
			await then('at least one result table is expanded', () =>
				runPage.expectResultTableVisible()
			);
			await when('I press Reset', () => runPage.resetTable());
			await then('no result table is expanded', () =>
				runPage.expectNoResultTable()
			);
		}
	);

	// eslint-disable-next-line playwright/expect-expect
	test(
		'Reset keeps the columns picked in the Columns menu',
		{ tag: ['@run'] },
		async ({ page }) => {
			const runPage = new RunPage(page);
			const { expectedRun, runId } = representativeImportedRun(
				requireManifest()
			);
			let pickedOrder: string[] = [];

			await given(
				"I open an imported run's page and show every column",
				async () => {
					await runPage.goto(runId);
					await runPage.expectLoaded(expectedRun.name);
					await runPage.showAllColumns();
					pickedOrder = await runPage.columnsMenuOrder();
					await runPage.expectHeaderColumnOrder(pickedOrder);
				}
			);
			await when('I press Reset', () => runPage.resetTable());
			await then('every column is still shown', () =>
				runPage.expectHeaderColumnOrder(pickedOrder)
			);
		}
	);

	test(
		'Preview NOK expands the tree without opening result tables',
		{ tag: ['@needs-nok'] },
		async ({ page }) => {
			const runPage = new RunPage(page);
			const { expectedRun, runId, sampleNames } = nokRun();

			await given('I open a run that has unexpected results', async () => {
				await runPage.goto(runId);
				await runPage.expectLoaded(expectedRun.name);
			});
			await when('I press Preview NOK', () => runPage.previewNok());
			await then('the tests with unexpected results are listed', async () => {
				for (const sampleName of sampleNames) {
					await expect(page.getByText(sampleName).first()).toBeVisible({
						timeout: 15_000
					});
				}
			});
			await and('no result table is expanded', () =>
				runPage.expectNoResultTable()
			);
		}
	);

	test("Clicking a count badge opens that test's result table", async ({
		page
	}) => {
		const runPage = new RunPage(page);
		const { expectedRun, runId } = representativeImportedRun(requireManifest());
		let testName = '';

		let testRow = page.locator('never');

		await given(
			"I open an imported run's page and expand the tree down to a test",
			async () => {
				await runPage.goto(runId);
				await runPage.expectLoaded(expectedRun.name);
				testRow = await runPage.expandUntilTestRow();
				testName = (await testRow.getAttribute('data-test-name')) ?? '';
			}
		);
		await when('I click the total count badge of that test row', () =>
			runPage.firstCountBadge(testRow).click()
		);
		await then("that test's result table is expanded", () =>
			expect(runPage.resultTable(testName)).toBeVisible({ timeout: 30_000 })
		);
	});

	test('The sidebar opens the log of the run', async ({ page }) => {
		const runPage = new RunPage(page);
		const logPage = new LogPage(page);
		const { expectedRun, runId } = representativeImportedRun(requireManifest());

		await given("I open an imported run's page", async () => {
			await runPage.goto(runId);
			await runPage.expectLoaded(expectedRun.name);
		});
		await when("I follow the sidebar's Log row", () =>
			new Sidebar(page).openRunLog()
		);
		await then('the log page for that run is open', async () => {
			await expect(page).toHaveURL(new RegExp(`/log/${runId}`));
			await logPage.expectLoaded();
		});
	});

	test('A result row links to the log of that result', async ({ page }) => {
		const runPage = new RunPage(page);
		const { expectedRun, runId } = representativeImportedRun(requireManifest());

		await given(
			"I open an imported run's page with a result table expanded",
			async () => {
				await runPage.goto(runId);
				await runPage.expectLoaded(expectedRun.name);

				const testRow = await runPage.expandUntilTestRow();
				await runPage.firstCountBadge(testRow).click();
				await runPage.expectResultTableVisible();
			}
		);
		await when("I follow the result's Log link", () =>
			runPage
				.resultTables()
				.first()
				.getByRole('link', { name: 'Log', exact: true })
				.first()
				.click()
		);
		await then('the log page opens focused on that result', () =>
			expect(page).toHaveURL(new RegExp(`/log/${runId}.*focusId=\\d+`), {
				timeout: 15_000
			})
		);
	});

	test('The compare form rejects a value that is not a run', async ({
		page
	}) => {
		const runPage = new RunPage(page);
		const { expectedRun, runId } = representativeImportedRun(requireManifest());

		await given("I open an imported run's page", async () => {
			await runPage.goto(runId);
			await runPage.expectLoaded(expectedRun.name);
		});
		await when(
			'I open the compare form and submit an invalid run reference',
			async () => {
				const form = await runPage.openCompareForm();
				await form.getByLabel('Right Run').fill('not-a-run');
				await form.getByRole('button', { name: 'Compare' }).click();
			}
		);
		await then(
			'the form reports that the value is not a valid URL or run id',
			() =>
				expect(page.getByText(/Must be a valid URL/).first()).toBeVisible({
					timeout: 15_000
				})
		);
	});

	// eslint-disable-next-line playwright/expect-expect
	test(
		'Clicking an obtained result badge filters the result table to that result',
		{ tag: ['@run'] },
		async ({ page }) => {
			const testCase = artifactRun();
			let runPage!: RunPage;
			let table!: Locator;
			let badge!: DiscriminatingResultBadge;

			await given(
				'I open a run with the result table of a test that reports artifacts expanded',
				async () => {
					({ runPage, table } = await openResultTable(page, testCase));
					badge = await runPage.pickDiscriminatingResultBadge(
						table,
						'obtained-result',
						'result'
					);
				}
			);
			await when('I click the obtained result badge of the first row', () =>
				runPage.obtainedResultBadge(table, badge.rowIndex).click()
			);
			await then('only the results of that type are listed', () =>
				runPage.expectResultRowsNarrowedByResult(
					table,
					badge.text,
					badge.totalRows
				)
			);
			await and('the Obtained Result filter of the toolbar reports it', () =>
				runPage.expectFacetedFilterReports(table, 'Obtained Result', badge.text)
			);
		}
	);

	// eslint-disable-next-line playwright/expect-expect
	test(
		'Clicking an artifact badge narrows the result table to the results reporting it',
		{ tag: ['@run'] },
		async ({ page }) => {
			const testCase = artifactRun();
			let runPage!: RunPage;
			let table!: Locator;
			let badge!: DiscriminatingResultBadge;

			await given(
				'I open a run with the result table of a test that reports artifacts expanded',
				async () => {
					({ runPage, table } = await openResultTable(page, testCase));
					badge = await runPage.pickDiscriminatingResultBadge(
						table,
						'artifacts'
					);
				}
			);
			await when(
				'I click an artifact badge that only some of the results carry',
				() => runPage.clickResultBadge(table, 'artifacts', badge.text)
			);
			await then('only the results carrying that artifact are listed', () =>
				runPage.expectResultRowsNarrowedTo(
					table,
					'artifacts',
					badge.text,
					badge.matchingRows
				)
			);
			await and('the Artifacts filter of the toolbar reports it', () =>
				runPage.expectFacetedFilterReports(table, 'Artifacts', badge.text)
			);
		}
	);

	// eslint-disable-next-line playwright/expect-expect
	test(
		'Clicking a parameter badge narrows the result table to the matching iterations',
		{ tag: ['@run'] },
		async ({ page }) => {
			const testCase = artifactRun();
			let runPage!: RunPage;
			let table!: Locator;
			let badge!: DiscriminatingResultBadge;

			await given(
				'I open a run with the result table of a test that reports artifacts expanded',
				async () => {
					({ runPage, table } = await openResultTable(page, testCase));
					badge = await runPage.pickDiscriminatingResultBadge(
						table,
						'parameters'
					);
				}
			);
			await when(
				'I click a parameter badge that only some of the iterations carry',
				() => runPage.clickResultBadge(table, 'parameters', badge.text)
			);
			await then('only the iterations carrying that parameter are listed', () =>
				runPage.expectResultRowsNarrowedTo(
					table,
					'parameters',
					badge.text,
					badge.matchingRows
				)
			);
			await and('the Parameters filter of the toolbar reports it', () =>
				runPage.expectFacetedFilterReports(table, 'Parameters', badge.text)
			);
		}
	);

	// eslint-disable-next-line playwright/expect-expect
	test(
		'The filter toolbar is always shown above the result table',
		{ tag: ['@run'] },
		async ({ page }) => {
			const testCase = artifactRun();
			let runPage!: RunPage;
			let table!: Locator;

			await given(
				'I open a run with the result table of a test that reports artifacts expanded',
				async () => {
					({ runPage, table } = await openResultTable(page, testCase));
				}
			);
			await then('the filter toolbar is shown', () =>
				runPage.expectToolbarVisible(table)
			);
			await and('no toolbar filter reports a selection', () =>
				runPage.expectNoFacetedFilterSelection(table)
			);
		}
	);

	test(
		'Select All picks every listed classifiable result for classifying at once',
		{ tag: ['@run'] },
		async ({ page }) => {
			const testCase = artifactRun();
			let runPage!: RunPage;
			let table!: Locator;
			let selectableRows = 0;

			await given(
				'I open a run with the result table of a test that reports artifacts expanded',
				async () => {
					({ runPage, table } = await openResultTable(page, testCase));
					selectableRows = requireCapability(
						(await runPage.selectableResultCount(table)) || null,
						'the artifact test must list a failed or classified result'
					);
				}
			);
			await when('I press Select All in the toolbar', () =>
				runPage.selectAllButton(table).click()
			);
			await then(
				'every listed classifiable result is selected and the button is pressed',
				async () => {
					await expect
						.poll(() => runPage.selectedResultCount(table), { timeout: 15_000 })
						.toBe(selectableRows);
					await expect(runPage.selectAllButton(table)).toHaveAttribute(
						'aria-pressed',
						'true'
					);
				}
			);
			await when('I press Select All again', () =>
				runPage.selectAllButton(table).click()
			);
			await then(
				'no listed result is selected and the button is released',
				async () => {
					await expect
						.poll(() => runPage.selectedResultCount(table), { timeout: 15_000 })
						.toBe(0);
					await expect(runPage.selectAllButton(table)).toHaveAttribute(
						'aria-pressed',
						'false'
					);
				}
			);
		}
	);

	// eslint-disable-next-line playwright/expect-expect
	test(
		'Reset clears every result table filter',
		{ tag: ['@run'] },
		async ({ page }) => {
			const testCase = artifactRun();
			let runPage!: RunPage;
			let table!: Locator;
			let totalRows = 0;

			let badge!: DiscriminatingResultBadge;

			await given(
				'I open a run with the result table of a test that reports artifacts expanded',
				async () => {
					({ runPage, table } = await openResultTable(page, testCase));
					badge = await runPage.pickDiscriminatingResultBadge(
						table,
						'artifacts'
					);
					totalRows = badge.totalRows;
				}
			);
			await when(
				'I click an artifact badge that only some of the results carry',
				() => runPage.clickResultBadge(table, 'artifacts', badge.text)
			);
			await then('only the results carrying that artifact are listed', () =>
				runPage.expectResultRowsNarrowedTo(
					table,
					'artifacts',
					badge.text,
					badge.matchingRows
				)
			);
			await when('I press Reset in the filter toolbar', () =>
				runPage.resetResultFilters(table)
			);
			await then('every result of that test is listed again', () =>
				expect
					.poll(() => runPage.resultRowCount(table), { timeout: 15_000 })
					.toBe(totalRows)
			);
			await and('no toolbar filter reports a selection', () =>
				runPage.expectNoFacetedFilterSelection(table)
			);
		}
	);

	test(
		'Result table filters are recorded in the URL and survive a reload',
		{ tag: ['@run', '@url-params'] },
		async ({ page }) => {
			const testCase = artifactRun();
			let runPage!: RunPage;
			let table!: Locator;
			let badge!: DiscriminatingResultBadge;

			await given(
				'I open a run with the result table narrowed by an artifact badge',
				async () => {
					({ runPage, table } = await openResultTable(page, testCase));
					badge = await runPage.pickDiscriminatingResultBadge(
						table,
						'artifacts'
					);

					await runPage.clickResultBadge(table, 'artifacts', badge.text);
					await runPage.expectResultRowsNarrowedTo(
						table,
						'artifacts',
						badge.text,
						badge.matchingRows
					);
				}
			);
			await then('the URL carries the result table column filters', () =>
				runPage.expectColumnFiltersInUrl()
			);
			await when('I reload the page', async () => {
				await page.reload();
				await runPage.expectLoaded(testCase.bundle.expectedRuns[0].name);
			});
			await then(
				'the result table is still narrowed the same way',
				async () => {
					const restored = runPage.resultTable(testCase.testName).first();
					await expect(restored).toBeVisible({ timeout: 60_000 });
					await runPage.expectResultRowsNarrowedTo(
						restored,
						'artifacts',
						badge.text,
						badge.matchingRows
					);
				}
			);
		}
	);

	// eslint-disable-next-line playwright/expect-expect
	test(
		'Clicking a verdict badge narrows the result table to the results reporting it',
		{ tag: ['@run', '@needs-nok'] },
		async ({ page }) => {
			test.slow();

			const testCase = requirementRun();
			let runPage!: RunPage;
			let table!: Locator;
			let badge!: DiscriminatingResultBadge;

			await given(
				'I open a run whose results carry both requirements and verdicts',
				async () => {
					({ runPage, table } = await openResultTable(page, testCase));
					badge = await runPage.pickDiscriminatingResultBadge(
						table,
						'obtained-result',
						'verdicts'
					);
				}
			);
			await when(
				'I click a verdict badge that only some of the results carry',
				() =>
					runPage
						.verdictBadges(table, badge.rowIndex)
						.filter({ hasText: badge.text })
						.first()
						.click()
			);
			await then('only the results carrying that verdict are listed', () =>
				runPage.expectResultRowsNarrowedTo(
					table,
					'obtained-result',
					badge.text,
					badge.matchingRows,
					'verdicts'
				)
			);
			await and('the Verdicts filter of the toolbar reports it', () =>
				runPage.expectFacetedFilterReports(table, 'Verdicts', badge.text)
			);
		}
	);

	// eslint-disable-next-line playwright/expect-expect
	test(
		'Clicking a requirement badge narrows the result table to that requirement',
		{ tag: ['@run', '@needs-nok'] },
		async ({ page }) => {
			test.slow();

			const testCase = requirementRun();
			let runPage!: RunPage;
			let table!: Locator;
			let badge!: DiscriminatingResultBadge;

			await given(
				'I open a run whose results carry both requirements and verdicts',
				async () => {
					({ runPage, table } = await openResultTable(page, testCase));
					badge = await runPage.pickDiscriminatingResultBadge(
						table,
						'requirements'
					);
				}
			);
			await when(
				'I click a requirement badge that only some of the results carry',
				() => runPage.clickResultBadge(table, 'requirements', badge.text)
			);
			await then('only the results carrying that requirement are listed', () =>
				runPage.expectResultRowsNarrowedTo(
					table,
					'requirements',
					badge.text,
					badge.matchingRows
				)
			);
		}
	);

	// eslint-disable-next-line playwright/expect-expect
	test(
		'A run comment can be added and then removed',
		{ tag: ['@run', '@comments'] },
		async ({ page }) => {
			const runPage = new RunPage(page);
			const { expectedRun, runId } = scratchRun();
			const comment = 'e2e run comment';

			await given("I open an imported run's page with no comment", async () => {
				await runPage.goto(runId);
				await runPage.expectLoaded(expectedRun.name);
				await runPage.expectNoComment();
			});
			await when('I add a comment to the run', async () => {
				await runPage.openCommentEditor();
				await runPage.submitComment(comment);
			});
			await then('the info card shows that comment', () =>
				runPage.expectComment(comment)
			);
			await when('I remove the run comment', async () => {
				await runPage.openCommentEditor();
				await runPage.submitComment('');
			});
			await then('the info card shows no comment', () =>
				runPage.expectNoComment()
			);
		}
	);

	// eslint-disable-next-line playwright/expect-expect
	test(
		'A note can be added to a test node and then removed',
		{ tag: ['@run', '@comments'] },
		async ({ page }) => {
			const runPage = new RunPage(page);
			const { expectedRun, runId } = scratchRun();
			const note = 'e2e test node note';
			let testRow = page.locator('never');

			await given(
				"I open an imported run's page with the Notes column shown",
				async () => {
					await runPage.goto(runId);
					await runPage.expectLoaded(expectedRun.name);
					await runPage.showColumn('Notes');
					testRow = await runPage.expandUntilTestRow();
				}
			);
			await when('I add a note to a test node', () =>
				runPage.addNote(testRow, note)
			);
			await then('that test node shows the note', () =>
				runPage.expectNote(testRow, note)
			);
			await when('I delete the note', () => runPage.deleteNote(testRow));
			await then('that test node has no note', () =>
				runPage.expectNoNote(testRow)
			);
		}
	);

	// eslint-disable-next-line playwright/expect-expect
	test(
		'Marking a run as compromised marks it on the run, runs and dashboard pages',
		{ tag: ['@run', '@runs', '@dashboard', '@compromised'] },
		async ({ page }) => {
			const runPage = new RunPage(page);
			const runsPage = new RunsPage(page);
			const dashboard = new DashboardPage(page);
			const { bundle, expectedRun, runId } = scratchRun();

			await given('I open a run that is not compromised', async () => {
				await runPage.goto(runId);
				await runPage.expectLoaded(expectedRun.name);
				await runPage.ensureNotCompromised();
			});
			await when('I mark the run as compromised', () =>
				runPage.markCompromised({ comment: 'e2e compromise', bugId: '42' })
			);
			await then('the run page reports the run as compromised', () =>
				runPage.expectCompromised()
			);
			await and("the run's conclusion is compromised", () =>
				runPage.expectDetail('Conclusion', 'compromised')
			);

			await when('I open the runs page filtered to that run', async () => {
				await runsPage.gotoWithTagExpr(`fixture_id=${bundle.e2eRunId}`);
				await runsPage.expectRowVisible(runId);
			});
			await then('the runs row reports the run as compromised', () =>
				runsPage.expectRowConclusion(runId, 'compromised')
			);

			await when("I open the dashboard for that run's date", async () => {
				await dashboard.goto(expectedRun.dashboardDate, { mode: 'rows' });
				await dashboard.expectRunIdVisible(runId);
			});
			await then('the dashboard row reports the run as compromised', () =>
				dashboard.expectRowConclusion(runId, 'compromised')
			);

			await when('I remove the compromised status from the run', async () => {
				await runPage.goto(runId);
				await runPage.expectLoaded(expectedRun.name);
				await runPage.removeCompromised();
			});
			await then('the run page no longer reports the run as compromised', () =>
				runPage.expectNotCompromised()
			);
		}
	);

	test(
		'The compromise form requires a comment',
		{ tag: ['@run', '@compromised'] },
		async ({ page }) => {
			const runPage = new RunPage(page);
			const { expectedRun, runId } = scratchRun();

			await given('I open a run that is not compromised', async () => {
				await runPage.goto(runId);
				await runPage.expectLoaded(expectedRun.name);
				await runPage.ensureNotCompromised();
			});
			await when('I submit the compromise form without a comment', async () => {
				const form = await runPage.openCompromiseForm();
				await form.getByLabel('Bug ID').fill('42');
				await form.getByRole('button', { name: 'Submit' }).click();
			});
			await then('the form reports that a comment is required', () =>
				expect(page.getByText('Comment is required').first()).toBeVisible({
					timeout: 15_000
				})
			);
		}
	);

	test(
		'The History link opens the history for the test path, parameters and important tags',
		{ tag: ['@run', '@history'] },
		async ({ page }) => {
			const runPage = new RunPage(page);
			const { expectedRun, runId } = representativeImportedRun(
				requireManifest()
			);
			let testName = '';

			await given(
				"I open an imported run's page with a result table expanded",
				async () => {
					await runPage.goto(runId);
					await runPage.expectLoaded(expectedRun.name);

					const testRow = await runPage.expandUntilTestRow();
					testName = (await testRow.getAttribute('data-test-name')) ?? '';
					await runPage.firstCountBadge(testRow).click();
					await runPage.expectResultTableVisible();
				}
			);
			await when("I follow the result's History link", async () => {
				await runPage.historyLink(testName).first().click();
				await expect(page).toHaveURL(/\/history/, { timeout: 15_000 });
			});
			await then('the history page opens filtered by that test path', () =>
				expect(historyParams(page.url()).get('testName')).toContain(testName)
			);
			await and(
				"the history query carries the result parameters and the run's important tags",
				() => {
					const params = historyParams(page.url());
					expect(params.get('parameters')).toBeTruthy();
					expect(params.get('runData')).toBeTruthy();
				}
			);
		}
	);

	test.describe('The result history menu filters the history by the chosen variant', () => {
		async function expectVariantParams(
			page: Page,
			variant: string,
			expectation: { present: string[]; absent: string[] }
		): Promise<void> {
			const runPage = new RunPage(page);
			const { expectedRun, runId, testName } = requireCapability(
				nokVerdictCase(),
				'Fixture manifest contains no unexpected failure carrying a verdict.'
			);

			await given(
				'I open a run with unexpected results and a result table expanded',
				async () => {
					await runPage.goto(runId);
					await runPage.expectLoaded(expectedRun.name);
					await runPage.previewNok();

					const testRow = runPage.testNodeRow(testName).first();
					await expect(testRow).toBeVisible({ timeout: 30_000 });
					await runPage.countBadge(testRow, 'FAILED_UNEXPECTED').click();
					await runPage.expectResultTableVisible();
				}
			);
			await when(
				'I choose the given variant from the result history menu',
				async () => {
					await runPage.openResultHistoryMenu(testName);
					await runPage.chooseHistoryLink(variant, 'direct');
					await expect(page).toHaveURL(/\/history/, { timeout: 15_000 });
				}
			);
			await then(
				'the history query carries the parameters of that variant',
				() => {
					const params = historyParams(page.url());

					expect(params.get('testName')).toContain(testName);
					for (const name of expectation.present) {
						expect(params.get(name)).toBeTruthy();
					}
					for (const name of expectation.absent) {
						expect(params.get(name)).toBeFalsy();
					}
				}
			);
		}

		// eslint-disable-next-line playwright/expect-expect
		test('Path only', { tag: ['@run', '@history', '@needs-nok'] }, ({ page }) =>
			expectVariantParams(page, 'Test Path', {
				present: [],
				absent: ['parameters', 'verdict', 'runData']
			})
		);

		// eslint-disable-next-line playwright/expect-expect
		test(
			'Path and verdicts',
			{ tag: ['@run', '@history', '@needs-nok'] },
			({ page }) =>
				expectVariantParams(page, 'Test Path + Verdicts', {
					present: ['verdict'],
					absent: ['parameters']
				})
		);

		// eslint-disable-next-line playwright/expect-expect
		test(
			'Path and parameters',
			{ tag: ['@run', '@history', '@needs-nok'] },
			({ page }) =>
				expectVariantParams(page, 'Test Path + Parameters', {
					present: ['parameters'],
					absent: ['verdict']
				})
		);

		// eslint-disable-next-line playwright/expect-expect
		test(
			'Path, parameters and all tags',
			{ tag: ['@run', '@history', '@needs-nok'] },
			({ page }) =>
				expectVariantParams(page, 'Test Path + Parameters + All Tags', {
					present: ['parameters', 'runData'],
					absent: ['verdict']
				})
		);
	});

	test(
		'A prefilled history link opens the global search form with the query prefilled',
		{ tag: ['@run', '@history'] },
		async ({ page }) => {
			const runPage = new RunPage(page);
			const historyPage = new HistoryPage(page);
			const { expectedRun, runId } = representativeImportedRun(
				requireManifest()
			);
			let testName = '';

			await given(
				"I open an imported run's page with a result table expanded",
				async () => {
					await runPage.goto(runId);
					await runPage.expectLoaded(expectedRun.name);

					const testRow = await runPage.expandUntilTestRow();
					testName = (await testRow.getAttribute('data-test-name')) ?? '';
					await runPage.firstCountBadge(testRow).click();
					await runPage.expectResultTableVisible();
				}
			);
			await when(
				'I choose a prefilled variant from the result history menu',
				async () => {
					await runPage.openResultHistoryMenu(testName);
					await runPage.chooseHistoryLink('Test Path + Verdicts', 'prefilled');
					await expect(page).toHaveURL(/fromRun=true/, { timeout: 15_000 });
				}
			);
			await then(
				'the global search form opens with that test path prefilled',
				async () => {
					await historyPage.globalSearchForm.expectVisible();
					await expect(historyPage.globalSearchForm.testPathInput).toHaveValue(
						new RegExp(testName),
						{ timeout: 15_000 }
					);
				}
			);
		}
	);

	test(
		'The test node history link opens the history scoped to that run',
		{ tag: ['@run', '@history'] },
		async ({ page }) => {
			const runPage = new RunPage(page);
			const { expectedRun, runId } = representativeImportedRun(
				requireManifest()
			);
			let testName = '';
			let testRow = page.locator('never');

			await given(
				"I open an imported run's page and expand the tree down to a test node",
				async () => {
					await runPage.goto(runId);
					await runPage.expectLoaded(expectedRun.name);
					testRow = await runPage.expandUntilTestRow();
					testName = (await testRow.getAttribute('data-test-name')) ?? '';
				}
			);
			await when('I open the history view of that test node', async () => {
				await runPage.openTestNodeHistory(testRow);
				await expect(page).toHaveURL(/\/history/, { timeout: 15_000 });
			});
			await then(
				'the history query is scoped to that run and test path',
				() => {
					const params = historyParams(page.url());

					expect(params.get('runIds')).toBe(String(runId));
					expect(params.get('testName')).toContain(testName);
				}
			);
		}
	);

	test(
		'The reports menu lists the configured report',
		{ tag: ['@needs-report'] },
		async ({ page }) => {
			const runPage = new RunPage(page);
			const manifest = requireManifest();
			const { expectedRun, runId } = reportConfiguredImportedRun(manifest);
			const configName = requireCapability(
				manifest.configs.find((config) => config.type === 'report')?.name,
				'Fixture manifest contains no report config.'
			);

			await given(
				'I open a run whose project has a report config',
				async () => {
					await runPage.goto(runId);
					await runPage.expectLoaded(expectedRun.name);
				}
			);
			const sidebar = new Sidebar(page);
			await when('I open the reports menu', () => sidebar.openRunReports());
			await then('the configured report is offered', () =>
				expect(sidebar.runReportMenuItem(configName)).toBeVisible({
					timeout: 15_000
				})
			);
		}
	);

	test(
		'Picking a report in the sidebar opens that report',
		{ tag: ['@needs-report'] },
		async ({ page }) => {
			const runPage = new RunPage(page);
			const sidebar = new Sidebar(page);
			const manifest = requireManifest();
			const { expectedRun, runId } = reportConfiguredImportedRun(manifest);
			const configName = requireCapability(
				manifest.configs.find((config) => config.type === 'report')?.name,
				'Fixture manifest contains no report config.'
			);

			await given(
				'I open a run whose project has a report config',
				async () => {
					await runPage.goto(runId);
					await runPage.expectLoaded(expectedRun.name);
				}
			);
			await when('I open the reports menu', () => sidebar.openRunReports());
			await and('I pick the configured report', () =>
				sidebar.runReportMenuItem(configName).click()
			);
			await then("that report's page is open", async () => {
				await expect(page).toHaveURL(
					new RegExp(`/runs/${runId}/report\\?.*config=\\d+`),
					{ timeout: 15_000 }
				);
				await new RunReportPage(page).expectLoaded();
			});
		}
	);

	test(
		'Expanding the run tree records the compressed state in the URL',
		{ tag: ['@run', '@url-params'] },
		async ({ page }) => {
			const runPage = new RunPage(page);
			const { expectedRun, runId } = representativeImportedRun(
				requireManifest()
			);
			let expandedBefore: string[] = [];

			await given("I open an imported run's page", async () => {
				await runPage.goto(runId);
				await runPage.expectLoaded(expectedRun.name);
			});
			await when('I expand a collapsed package of the tree', async () => {
				await runPage.toggleTreeNode(
					runPage.packageRows({ expanded: false }).first()
				);
				await runPage.expectExpandedPackage();
				expandedBefore = await runPage.expandedRowNames();
				expect(expandedBefore.length).toBeGreaterThan(0);
			});
			await then('the URL carries the compressed expanded state', () =>
				runPage.expectCompressedParams(['expanded'])
			);
			await when('I reload the page', async () => {
				await page.reload();
				await runPage.expectLoaded(expectedRun.name);
			});
			await then('the same rows are expanded', () =>
				runPage.expectExpandedRowNames(expandedBefore)
			);
		}
	);

	test(
		'A shared run link restores the tree the sender had expanded',
		{ tag: ['@run', '@url-params'] },
		async ({ page, browser }) => {
			const runPage = new RunPage(page);
			const { expectedRun, runId } = representativeImportedRun(
				requireManifest()
			);
			let link = '';
			let expandedBefore: string[] = [];

			await given('I have expanded a package of the run tree', async () => {
				await runPage.goto(runId);
				await runPage.expectLoaded(expectedRun.name);
				await runPage.toggleTreeNode(
					runPage.packageRows({ expanded: false }).first()
				);
				await runPage.expectExpandedPackage();
				await runPage.expectCompressedParams(['expanded']);

				link = runPage.captureLink();
				expandedBefore = await runPage.expandedRowNames();
			});
			await when(
				'I open the link that produced in a clean session',
				async () => {
					const context = await browser.newContext();
					const fresh = await context.newPage();
					const freshRun = new RunPage(fresh);

					await fresh.goto(link);
					await freshRun.expectLoaded(expectedRun.name);
					await freshRun.expectExpandedRowNames(expandedBefore);
					await context.close();
				}
			);
			await then('the same rows are expanded', () =>
				expect(expandedBefore.length).toBeGreaterThan(0)
			);
		}
	);

	test(
		'A plainly encoded run table state in the link is rewritten as compressed',
		{ tag: ['@run', '@url-params'] },
		async ({ page }) => {
			const runPage = new RunPage(page);
			const { expectedRun, runId } = representativeImportedRun(
				requireManifest()
			);
			const plainGlobalFilter = JSON.stringify([]);

			await given(
				'a link whose column order is plain JSON and whose global filter is not',
				() => expect(plainGlobalFilter).toBe('[]')
			);
			await when('I open that link', async () => {
				await runPage.gotoWithParams(runId, {
					globalFilter: plainGlobalFilter
				});
				await runPage.expectLoaded(expectedRun.name);
			});
			await then('the run table is rendered', () =>
				runPage.expectExpandedPackage()
			);
			await and('the global filter is rewritten into the compressed form', () =>
				expect
					.poll(() => runPage.paramValue('globalFilter'), {
						timeout: 15_000,
						message: 'globalFilter after the legacy migration'
					})
					.not.toBe(plainGlobalFilter)
			);
		}
	);

	test(
		"A run link targeting an iteration opens that result's table",
		{ tag: ['@run', '@url-params'] },
		async ({ page, request }) => {
			const runPage = new RunPage(page);
			const runCase = representativeImportedRun(requireManifest());
			const result = requireCapability(
				await firstResultNode(request, runCase),
				'Fixture tree contains no test result node.'
			);

			await given('a link that targets one iteration of an imported run', () =>
				expect(result.node.id).toBeTruthy()
			);
			await when('I open that link', async () => {
				await runPage.gotoWithParams(runCase.runId, {
					targetIterationId: String(result.node.id)
				});
				await runPage.expectLoaded(runCase.expectedRun.name);
			});
			await then("that iteration's result table is shown", () =>
				runPage.expectResultTableVisible()
			);
			await and('the link still carries the targeted iteration', () =>
				runPage.expectParams({ targetIterationId: String(result.node.id) })
			);
		}
	);

	// eslint-disable-next-line playwright/expect-expect
	test(
		'Opening a run from a NOK counter does not record the unexpected filter in the URL',
		{ tag: ['@run', '@url-params', '@needs-nok'] },
		async ({ page }) => {
			const dashboard = new DashboardPage(page);
			const runPage = new RunPage(page);
			const { expectedRun, runId } = nokRun();

			await given(
				'the dashboard lists a run with unexpected results',
				async () => {
					await dashboard.goto(expectedRun.dashboardDate, { mode: 'rows' });
					await dashboard.expectRunIdVisible(runId);
				}
			);
			await when("I click the run's NOK counter", () =>
				dashboard.openUnexpected(runId)
			);
			await then('the run page for that run is open', () =>
				runPage.expectLoaded(expectedRun.name)
			);
			await and('no unexpected filter is recorded in the URL', () =>
				runPage.expectParamsAbsent([
					'openUnexpected',
					'openUnexpectedResults',
					'openUnexpectedIntentId'
				])
			);
		}
	);

	test(
		'Classifying a failing result stamps it in the result table',
		{ tag: ['@run', '@issues', '@issues-write', '@needs-nok'] },
		async ({ page, request }) => {
			const title = issueCleanup.title('stamp');
			let runPage!: RunPage;
			let table!: Locator;
			let run!: ClassifiableRun;
			let issueId = 0;
			let resultId = 0;
			let testName = '';
			const row = () => runPage.resultIndexOf(table, resultId);

			await given(
				'I open the result table of a failing test of the fixture run',
				async () => {
					({ runPage, table, run, testName, resultId } =
						await openClaimedResultTable(page, request, 'run stamp'));
				}
			);
			await when(
				'I classify its first result as an expected known issue',
				async () => {
					const drawer = await runPage.openClassify(table, await row());
					await drawer.fillNewIssue({ title });
					await drawer.setCategory('Known');
					await drawer.setDisposition('Expected');
					await drawer.submit();
				}
			);
			await then(
				'the result carries a stamp for that issue with a Known badge',
				async () => {
					const stamp = runPage.resultStamps(table, await row()).first();
					await expect(stamp).toHaveCount(1, { timeout: 30_000 });
					issueId = Number(await stamp.getAttribute('data-issue-id'));
					issueCleanup.register(
						issueId,
						(await projectIdByName(request, run.bundle.project)) ?? undefined
					);
					await runPage.expectStampFor(table, await row(), issueId);
					await expect(
						runPage.stampCategoryBadge(stamp, 'Known')
					).toBeVisible();
				}
			);
			await when("I click the stamp's Known badge", async () =>
				runPage
					.stampCategoryBadge(
						runPage.resultStamps(table, await row()).first(),
						'Known'
					)
					.click()
			);
			await then('the Category filter reports the known issue category', () =>
				runPage.expectFacetedFilterReports(
					table,
					'Category',
					CATEGORY_BADGE['known-issue']
				)
			);
			await and('the column filters are written to the URL', () =>
				runPage.expectColumnFiltersInUrl()
			);
			await when('I reset the result filters', () =>
				runPage.resetResultFilters(table)
			);
			await and('I pick Suppressed in the Classification filter', async () => {
				await runPage.toggleResultFacetOption(
					table,
					'Classification',
					'Suppressed'
				);
			});
			await then(
				'the Classification filter reports Suppressed and the result is still listed',
				async () => {
					await runPage.expectFacetedFilterReports(
						table,
						'Classification',
						'Suppressed'
					);
					await runPage.expectStampFor(table, await row(), issueId);
				}
			);
			await when(
				'I delete the issue and come back to the result table',
				async () => {
					const issuePage = new IssuePage(page);
					await issuePage.goto(issueId);
					await issuePage.expectLoaded(title);
					await issuePage.deleteIssue(title);
					issueCleanup.forget(issueId);
					// By the result's own link rather than through the tree again:
					// the Columns menu toggles, so a second pass would hide Total.
					await runPage.gotoWithParams(run.runId, {
						targetIterationId: String(resultId)
					});
					await runPage.expectLoaded(run.expectedRun.name);
					table = runPage.resultTable(testName).first();
					await expect(table).toBeVisible({ timeout: 60_000 });
				}
			);
			await then('the stamp is gone from the result', () =>
				runPage.expectNoStampForResult(table, resultId, issueId)
			);
		}
	);

	// eslint-disable-next-line playwright/expect-expect
	test(
		'The Classify drawer defaults to a new issue to investigate for future runs',
		{ tag: ['@run', '@issues', '@needs-nok'] },
		async ({ page }) => {
			let runPage!: RunPage;
			let table!: Locator;

			await given(
				'I open the result table of a failing test of the fixture run',
				async () => {
					({ runPage, table } = await openClassifiableResultTable(page));
				}
			);
			const drawer = await when(
				'I open the Classify drawer of its first result',
				() => runPage.openClassify(table, 0)
			);
			await then(
				'it proposes a new issue to investigate, marked, for this and future runs, matching every dimension',
				() => drawer.expectDefaults()
			);
			await when('I drop every match dimension but the path', async () => {
				await drawer.clearMatch('parameters');
				await drawer.clearMatch('verdicts');
				await drawer.clearMatch('tags');
			});
			await then('no match dimension is on', () =>
				drawer.expectMatch({ parameters: false, verdicts: false, tags: false })
			);
			await when('I turn the Verdicts dimension back on', () =>
				drawer.restoreVerdicts()
			);
			await then('the rule matches on the path and verdicts', () =>
				drawer.expectMatch({ parameters: false, verdicts: true, tags: false })
			);
			await and('I close the drawer', () => drawer.close());
		}
	);

	// eslint-disable-next-line playwright/expect-expect
	test(
		'The Classify drawer needs a title or an existing issue',
		{ tag: ['@run', '@issues', '@needs-nok'] },
		async ({ page }) => {
			const drawer = await given(
				'I open the Classify drawer of a failing result of the fixture run',
				async () => {
					const { runPage, table } = await openClassifiableResultTable(page);

					return runPage.openClassify(table, 0);
				}
			);
			await when('I submit it without a title', () =>
				drawer.submitButton.click()
			);
			await then('I am told a title is required', () =>
				drawer.expectValidation('Title is required')
			);
			await when('I switch to an existing issue and submit again', async () => {
				await drawer.setMode('Existing issue');
				await drawer.submitButton.click();
			});
			await then('I am told to select an issue', () =>
				drawer.expectValidation('Select an issue')
			);
			await and('I close the drawer', () => drawer.close());
		}
	);

	// eslint-disable-next-line playwright/expect-expect
	test(
		'A one-off classification stamps just this result',
		{ tag: ['@run', '@issues', '@issues-write', '@needs-nok'] },
		async ({ page, request }) => {
			const { run } = classifiable();
			const title = issueCleanup.title('oneoff');
			let resultId = 0;
			const issuesPage = new IssuesPage(page);
			let runPage!: RunPage;
			let table!: Locator;
			let projectId = 0;
			let issueId = 0;

			await given('I record an issue for the fixture project', async () => {
				projectId = requireCapability(
					await projectIdByName(request, run.bundle.project),
					`Project "${run.bundle.project}" is not registered.`
				);
				await issuesPage.goto({ project: String(projectId) });
				await issuesPage.expectLoaded();
				issueId = await issuesPage.createIssue({ title });
				issueCleanup.register(issueId, projectId);
			});
			await and(
				'I open the result table of a failing test of the fixture run',
				async () => {
					({ runPage, table, resultId } = await openClaimedResultTable(
						page,
						request,
						'run oneoff'
					));
				}
			);
			await when(
				'I classify its first result against that issue for this result only',
				async () => {
					const drawer = await runPage.openClassify(
						table,
						await runPage.resultIndexOf(table, resultId)
					);
					await drawer.setMode('Existing issue');
					await drawer.pickIssue(title);
					await drawer.setCategory('Known');
					await drawer.setScope('Just this result');
					await drawer.submit();
				}
			);
			await then('the result carries a stamp for that issue', async () =>
				runPage.expectStampFor(
					table,
					await runPage.resultIndexOf(table, resultId),
					issueId
				)
			);
			await and(
				'the issues page counts one result under the issue',
				async () => {
					await issuesPage.goto({ project: String(projectId) });
					await issuesPage.expectLoaded();
					await issuesPage.table.search(title);
					await issuesPage.expectResultCount(title, 1);
				}
			);
			await and('I delete the issue', async () => {
				await issuesPage.deleteIssue(title);
				issueCleanup.forget(issueId);
			});
		}
	);
});

test.describe('Run Details Page (signed out)', () => {
	test.use({ storageState: { cookies: [], origins: [] } });

	test(
		'Marking a run as compromised while signed out asks me to sign in',
		{ tag: ['@run', '@compromised', '@auth'] },
		async ({ page }) => {
			const runPage = new RunPage(page);
			const { expectedRun, runId } = scratchRun();
			const dialog = page.getByTestId('login-dialog');
			const sessionChecked = page.waitForResponse(
				(response) =>
					response.url().includes('/auth/profile/info/') &&
					response.status() === 403
			);
			const loginRequiredAction = runPage.loginRequiredAction(
				'Log in to mark the run as compromised'
			);

			await given(
				'I am signed out and open a run that is not compromised',
				async () => {
					await runPage.goto(runId);
					await sessionChecked;
					await runPage.expectLoaded(expectedRun.name);
					await expect(loginRequiredAction).toHaveText(/Mark as compromised/, {
						timeout: 30_000
					});
				}
			);
			await when('I click the mark as compromised action', () =>
				loginRequiredAction.click()
			);
			await then(
				'the sign-in dialog explains why sign-in is needed',
				async () => {
					await expect(
						dialog.getByText('Log in to mark the run as compromised.')
					).toBeVisible({ timeout: 15_000 });
					await expect(
						dialog.getByRole('button', { name: 'Sign in' })
					).toBeVisible();
				}
			);
			await when('I click outside the sign-in dialog', () =>
				page.mouse.click(5, 5)
			);
			await then('the sign-in dialog closes', () =>
				expect(dialog).toHaveCount(0, { timeout: 15_000 })
			);
			await and('I am still on the run page', () =>
				expect(page).toHaveURL(new RegExp(`/runs/${runId}`))
			);
		}
	);

	test(
		'Notes cannot be added while signed out and point to signing in',
		{ tag: ['@run', '@comments', '@auth'] },
		async ({ page }) => {
			const runPage = new RunPage(page);
			const { expectedRun, runId } = scratchRun();
			const dialog = page.getByTestId('login-dialog');
			const sessionChecked = page.waitForResponse(
				(response) =>
					response.url().includes('/auth/profile/info/') &&
					response.status() === 403
			);
			// Any row without a note offers the add trigger; rows other tests
			// have annotated show the edit trigger instead.
			const addNote = () =>
				page
					.getByTestId('run-note-cell')
					.getByRole('button', { name: 'Log in to add notes', exact: true })
					.first();

			await given(
				"I am signed out and open an imported run's page with the Notes column shown",
				async () => {
					await runPage.goto(runId);
					await sessionChecked;
					await runPage.expectLoaded(expectedRun.name);
					await runPage.showColumn('Notes');
				}
			);
			await then(
				'adding a note is disabled with a hint to log in',
				async () => {
					await expect(addNote()).toHaveText(/Add Note/, { timeout: 30_000 });
					await addNote().hover();
					await expect(
						page.getByRole('tooltip', { name: 'Log in to add notes' })
					).toBeVisible();
				}
			);
			await when('I click it anyway', () => addNote().click());
			await then('I am asked to sign in to add notes', () =>
				expect(
					page.getByTestId('login-dialog').getByText('Log in to add notes.')
				).toBeVisible()
			);
			await when('I close the sign-in dialog', () =>
				dialog.getByRole('button', { name: 'Close' }).click()
			);
			await then('the sign-in dialog is closed', () =>
				expect(dialog).toHaveCount(0, { timeout: 15_000 })
			);
			await and('I am still on the run page', () =>
				expect(page).toHaveURL(new RegExp(`/runs/${runId}`))
			);
		}
	);

	test(
		'Classifying while signed out asks me to sign in',
		{ tag: ['@run', '@issues', '@auth', '@needs-nok'] },
		async ({ page }) => {
			const { run } = classifiable();
			const dialog = page.getByTestId('login-dialog');
			const sessionChecked = page.waitForResponse(
				(response) =>
					response.url().includes('/auth/profile/info/') &&
					response.status() === 403
			);
			let runPage!: RunPage;
			let table!: Locator;

			await given(
				'I am signed out and open the result table of a failing test of the fixture run',
				async () => {
					({ runPage, table } = await openClassifiableResultTable(page));
					await sessionChecked;
				}
			);
			await when('I pick its first result', () =>
				runPage.selectResultCell(runPage.selectableResultCells(table).first())
			);
			// The selection popover's, not the hovered row's own Classify.
			const classify = page
				.getByRole('button', {
					name: 'Log in to classify results',
					exact: true
				})
				.filter({ has: page.getByTestId('bulk-classify-trigger') });
			await then('the Classify action is disabled with a hint to log in', () =>
				expect(classify).toHaveText(/Classify/, { timeout: 30_000 })
			);
			await and(
				'the Apply Rules action in the header is disabled with a hint to log in',
				() =>
					expect(
						page.getByRole('banner').getByRole('button', {
							name: 'Log in to apply rules',
							exact: true
						})
					).toHaveText(/Apply Rules/, { timeout: 30_000 })
			);
			await when('I click the Classify action anyway', () => classify.click());
			await then('I am asked to sign in to classify results', () =>
				expect(dialog.getByText('Log in to classify results.')).toBeVisible({
					timeout: 15_000
				})
			);
			await when('I close the sign-in dialog', () =>
				dialog.getByRole('button', { name: 'Close' }).click()
			);
			await then('the sign-in dialog is closed', () =>
				expect(dialog).toHaveCount(0, { timeout: 15_000 })
			);
			await and('I am still on the run page', () =>
				expect(page).toHaveURL(new RegExp(`/runs/${run.runId}`))
			);
		}
	);
});
