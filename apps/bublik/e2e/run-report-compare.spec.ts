/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: 2026 OKTET LTD */
import { expect, test } from './support/test';
import type { Page } from '@playwright/test';

import { RunReportComparePage } from './pages/run-report-compare-page';
import { RunReportPage } from './pages/run-report-page';
import { requireCapability } from './support/capabilities';
import { requireManifest } from './support/manifest';
import { reportCompareFixture, runImportantTags } from './support/e2e-data';
import { compareTags } from './support/report-compare';
import type { CompareTags } from './support/report-compare';
import type {
	ReportCompareFixture,
	ReportCompareRecord
} from './support/e2e-data';
import { and, given, then, when } from './support/gherkin';

const DEFAULT_THRESHOLD = 5;
/** The URL param with the records picked for the stacked chart. */
const SELECTED = 'selected-records';

/** Whether the record has a point that changed by the threshold or more. */
function isChanged(record: ReportCompareRecord, threshold: number): boolean {
	if (record.presence !== 'both') return false;

	return record.data.some((series) =>
		series.points.some((point) => {
			if (!point.base || !point.target) return false;
			if (point.delta_percent !== null) {
				return Math.abs(point.delta_percent) >= threshold;
			}

			return point.delta !== null && point.delta !== 0;
		})
	);
}

/** Whether the record is the same in both runs, as far as the threshold goes. */
function isSame(record: ReportCompareRecord, threshold: number): boolean {
	if (record.presence !== 'both' || isChanged(record, threshold)) return false;

	return record.data.every((series) =>
		series.points.every((point) => point.base && point.target)
	);
}

async function openComparison(page: Page): Promise<{
	comparePage: RunReportComparePage;
	fixture: ReportCompareFixture;
}> {
	const comparePage = new RunReportComparePage(page);
	const fixture = await reportCompareFixture(page, requireManifest());

	await comparePage.goto(fixture.runId, fixture.configId, fixture.baseRunId);
	await comparePage.expectLoaded();

	return { comparePage, fixture };
}

test.describe('Run Report Comparison', () => {
	// The server builds two reports on every request, which takes seconds alone
	// and can take a minute with the rest of the suite running.
	test.beforeEach(() => {
		test.slow();
	});

	// eslint-disable-next-line playwright/expect-expect
	test(
		'A report opened with a base run compares the two runs',
		{ tag: ['@report', '@needs-report'] },
		async ({ page }) => {
			const comparePage = new RunReportComparePage(page);
			const fixture = await reportCompareFixture(page, requireManifest());

			await given(
				'two runs of a project have results for the same report config',
				() => expect(fixture.baseRunId).not.toBe(fixture.runId)
			);
			await when(
				"I open the later run's report with the earlier run as its base",
				async () => {
					await comparePage.goto(
						fixture.runId,
						fixture.configId,
						fixture.baseRunId
					);
					await comparePage.expectLoaded();
				}
			);
			await then('the comparison names both runs', async () => {
				await comparePage.expectRun('base', fixture.baseRunId);
				await comparePage.expectRun('target', fixture.runId);
			});
			await and(
				'every test block of the comparison is on the page',
				async () => {
					for (const id of fixture.testBlockIds) {
						await expect(comparePage.testBlock(id)).toBeVisible();
					}
				}
			);
		}
	);

	test(
		'The comparison tells which tags differ between the two runs',
		{ tag: ['@report', '@needs-report'] },
		async ({ page }) => {
			let comparePage!: RunReportComparePage;
			let fixture!: ReportCompareFixture;
			let tags!: CompareTags;
			let hasTags = false;

			await given('the tags of the two compared runs are known', async () => {
				fixture = await reportCompareFixture(page, requireManifest());
				const base = await runImportantTags(page, fixture.baseRunId);
				const target = await runImportantTags(page, fixture.runId);

				tags = compareTags(base, target);
				hasTags = base.length + target.length > 0;
			});
			await when('I open the comparison', async () => {
				comparePage = new RunReportComparePage(page);
				await comparePage.goto(
					fixture.runId,
					fixture.configId,
					fixture.baseRunId
				);
				await comparePage.expectLoaded();
			});
			await then(
				'every tag with another value in each run is shown once',
				async () => {
					// Runs without tags have no line to compare them on
					await expect(comparePage.tags).toHaveCount(hasTags ? 1 : 0);
					await expect
						.poll(() => comparePage.tagChangeKeys())
						.toEqual(tags.changed);
				}
			);
			await and(
				'the tags only one run has are marked with that run',
				async () => {
					await expect
						.poll(() => comparePage.tagsOnlyIn('base'))
						.toEqual(tags.onlyBase);
					await expect
						.poll(() => comparePage.tagsOnlyIn('target'))
						.toEqual(tags.onlyTarget);
				}
			);
			await and(
				'the tags that are the same in both runs can be listed',
				async () => {
					await expect(comparePage.sameTagsToggle).toHaveCount(
						tags.shared.length ? 1 : 0
					);
					if (!tags.shared.length) return;

					await comparePage.sameTagsToggle.click();
					for (const tag of tags.shared) {
						await expect(
							comparePage.tags.getByText(tag, { exact: true })
						).toBeVisible();
					}
				}
			);
		}
	);

	test(
		'The comparison marks the records that changed by the threshold or more',
		{ tag: ['@report', '@needs-report'] },
		async ({ page }) => {
			let comparePage!: RunReportComparePage;
			let fixture!: ReportCompareFixture;

			await given(
				'the comparison payload tells how much every record changed',
				async () => {
					fixture = await reportCompareFixture(page, requireManifest());
					expect(fixture.records.length).toBeGreaterThan(0);
				}
			);
			await when('I open the comparison', async () => {
				comparePage = new RunReportComparePage(page);
				await comparePage.goto(
					fixture.runId,
					fixture.configId,
					fixture.baseRunId
				);
				await comparePage.expectLoaded();
			});
			await then('the change map has a cell for every record', () =>
				expect(comparePage.mapCells).toHaveCount(fixture.records.length)
			);
			await and(
				'the cells of the records that changed are the marked ones',
				() =>
					expect(comparePage.changedMapCells).toHaveCount(
						fixture.records.filter((record) =>
							isChanged(record, DEFAULT_THRESHOLD)
						).length
					)
			);
		}
	);

	// eslint-disable-next-line playwright/expect-expect
	test(
		'The change threshold is recorded in the URL and survives a reload',
		{ tag: ['@report', '@needs-report', '@url-params'] },
		async ({ page }) => {
			let comparePage!: RunReportComparePage;

			await given('I open the comparison', async () => {
				({ comparePage } = await openComparison(page));
			});
			await when('I raise the threshold to ten percent', () =>
				comparePage.setThreshold(10)
			);
			await then('the URL records the threshold', () =>
				comparePage.url.expect({ threshold: '10' })
			);
			await when('I reload the page', async () => {
				await page.reload();
				await comparePage.expectLoaded();
			});
			await then('the threshold is still ten percent', () =>
				comparePage.expectThreshold(10)
			);
		}
	);

	test(
		'Showing differences only hides the records that are the same in both runs',
		{ tag: ['@report', '@needs-report', '@url-params'] },
		async ({ page }) => {
			let comparePage!: RunReportComparePage;
			let fixture!: ReportCompareFixture;

			await given(
				'the comparison payload tells which records differ',
				async () => {
					({ comparePage, fixture } = await openComparison(page));
					await expect(comparePage.records).toHaveCount(fixture.records.length);
				}
			);
			await when('I ask for the differences only', () =>
				comparePage.toggleDifferencesOnly()
			);
			await then('the URL records the filter', () =>
				comparePage.url.expect({ changed: '1' })
			);
			await and('only the records that differ are listed', () =>
				expect(comparePage.records).toHaveCount(
					fixture.records.filter((record) => !isSame(record, DEFAULT_THRESHOLD))
						.length
				)
			);
		}
	);

	// eslint-disable-next-line playwright/expect-expect
	test(
		'Swapping the compared runs counts the changes the other way round',
		{ tag: ['@report', '@needs-report', '@url-params'] },
		async ({ page }) => {
			let comparePage!: RunReportComparePage;
			let fixture!: ReportCompareFixture;

			await given('I open the comparison', async () => {
				({ comparePage, fixture } = await openComparison(page));
			});
			await and('I raise the threshold to ten percent', async () => {
				await comparePage.setThreshold(10);
				await comparePage.url.expect({ threshold: '10' });
			});
			await when('I swap the runs', () => comparePage.swap());
			await then(
				'the report of the earlier run is compared with the later one',
				async () => {
					await expect(page).toHaveURL(
						new RegExp(`/runs/${fixture.baseRunId}/report`)
					);
					await comparePage.url.expect({ base: String(fixture.runId) });
					await comparePage.expectLoaded();
					await comparePage.expectRun('base', fixture.runId);
					await comparePage.expectRun('target', fixture.baseRunId);
				}
			);
			await and('the threshold is still ten percent', async () => {
				await comparePage.url.expect({ threshold: '10' });
				await comparePage.expectThreshold(10);
			});
		}
	);

	// eslint-disable-next-line playwright/expect-expect
	test(
		'Stopping the comparison returns to the report of the run',
		{ tag: ['@report', '@needs-report', '@url-params'] },
		async ({ page }) => {
			let comparePage!: RunReportComparePage;
			let fixture!: ReportCompareFixture;

			await given('I open the comparison', async () => {
				({ comparePage, fixture } = await openComparison(page));
			});
			await when('I stop comparing', () => comparePage.stopComparing());
			await then('the report of the later run is shown alone', async () => {
				await expect(page).toHaveURL(
					new RegExp(`/runs/${fixture.runId}/report`)
				);
				await comparePage.url.expect({
					base: null,
					config: String(fixture.configId)
				});
				await new RunReportPage(page).expectLoaded();
			});
		}
	);

	// eslint-disable-next-line playwright/expect-expect
	test(
		'The Compare button of a report opens its comparison with the chosen run',
		{ tag: ['@report', '@needs-report', '@url-params'] },
		async ({ page }) => {
			const comparePage = new RunReportComparePage(page);
			const reportPage = new RunReportPage(page);
			const fixture = await reportCompareFixture(page, requireManifest());

			await given('I open the report of the later run', async () => {
				await reportPage.goto(fixture.runId, fixture.configId);
				await reportPage.expectLoaded();
			});
			await when('I choose the earlier run in the Compare popover', () =>
				comparePage.compareWith(fixture.baseRunId)
			);
			await then('the comparison of the two runs is open', async () => {
				await comparePage.url.expect({
					base: String(fixture.baseRunId),
					config: String(fixture.configId)
				});
				await comparePage.expectLoaded();
				await comparePage.expectRun('base', fixture.baseRunId);
			});
		}
	);

	// eslint-disable-next-line playwright/expect-expect
	test(
		'A report link pasted into the Compare popover is compared with',
		{ tag: ['@report', '@needs-report', '@url-params'] },
		async ({ page }) => {
			const comparePage = new RunReportComparePage(page);
			const reportPage = new RunReportPage(page);
			const fixture = await reportCompareFixture(page, requireManifest());
			// A link as copied from the address bar, whatever the host is.
			const link = `https://bublik.example/v2/runs/${fixture.baseRunId}/report/?config=${fixture.configId}`;

			await given('I open the report of the later run', async () => {
				await reportPage.goto(fixture.runId, fixture.configId);
				await reportPage.expectLoaded();
			});
			await when(
				'I paste the link to the report of the earlier run into the Compare popover',
				() => comparePage.searchPicker(link)
			);
			await and('I choose the run it leads to', () =>
				comparePage.compareWith(fixture.baseRunId, link)
			);
			await then('the comparison of the two runs is open', async () => {
				await comparePage.url.expect({
					base: String(fixture.baseRunId),
					config: String(fixture.configId)
				});
				await comparePage.expectLoaded();
				await comparePage.expectRun('base', fixture.baseRunId);
			});
		}
	);

	test(
		'The Compare popover says when a pasted link cannot be compared with',
		{ tag: ['@report', '@needs-report'] },
		async ({ page }) => {
			const comparePage = new RunReportComparePage(page);
			const reportPage = new RunReportPage(page);
			const fixture = await reportCompareFixture(page, requireManifest());

			await given('I open the report of the later run', async () => {
				await reportPage.goto(fixture.runId, fixture.configId);
				await reportPage.expectLoaded();
			});
			await when(
				'I paste a link that leads to no run into the Compare popover',
				() => comparePage.searchPicker('https://bublik.example/v2/dashboard')
			);
			await then('the popover says no run was found in the link', () =>
				expect(comparePage.pickerNote('no-run')).toBeVisible()
			);
			await when('I paste the link to the open report itself', () =>
				comparePage.searchPicker(
					`https://bublik.example/v2/runs/${fixture.runId}/report/?config=${fixture.configId}`
				)
			);
			await then('the popover says that is the report I have open', () =>
				expect(comparePage.pickerNote('current')).toBeVisible()
			);
		}
	);

	// eslint-disable-next-line playwright/expect-expect
	test(
		'Charts of a comparison are stacked into one chart',
		{ tag: ['@report', '@needs-report', '@url-params'] },
		async ({ page }) => {
			let comparePage!: RunReportComparePage;
			let fixture!: ReportCompareFixture;

			await given('I open the comparison', async () => {
				({ comparePage, fixture } = await openComparison(page));
			});

			const [first, second] = fixture.chartRecords;
			requireCapability(
				second,
				'Comparison payload has fewer than two records with charts.'
			);

			await when('I add two records to the stacked selection', async () => {
				await comparePage.addRecordToStacked(first.id);
				await comparePage.addRecordToStacked(second.id);
			});
			await then('the URL lists both records as selected', () =>
				expect
					.poll(() => new URL(page.url()).searchParams.getAll(SELECTED), {
						timeout: 15_000
					})
					.toEqual([first.id, second.id])
			);
			await and('the page reports two charts selected', () =>
				comparePage.expectSelectedChartCount(2)
			);
			await when('I open the stacked drawer', () =>
				comparePage.openStackedDrawer()
			);
			await then(
				'the stacked chart is shown and the URL records the open drawer',
				() => comparePage.url.expect({ 'stacked-drawer': '1' })
			);
			await when('I reload the page', async () => {
				await page.reload();
				await comparePage.expectLoaded();
			});
			await then(
				'the stacked chart is shown again with the same selection',
				async () => {
					await comparePage.expectStackedDrawerOpen();
					expect(new URL(page.url()).searchParams.getAll(SELECTED)).toEqual([
						first.id,
						second.id
					]);
				}
			);
			await and(
				'the stacked chart can show the change instead of the values',
				async () => {
					await comparePage.stackedMode('Change, %').click();
					await expect(comparePage.stackedMode('Change, %')).toHaveAttribute(
						'aria-checked',
						'true'
					);
					await comparePage.expectStackedDrawerOpen();
				}
			);
		}
	);

	// eslint-disable-next-line playwright/expect-expect
	test(
		'The chart and the table of a compared record point at the same value',
		{ tag: ['@report', '@needs-report'] },
		async ({ page }) => {
			let comparePage!: RunReportComparePage;
			let fixture!: ReportCompareFixture;

			await given('I open the comparison', async () => {
				({ comparePage, fixture } = await openComparison(page));
			});

			const record = requireCapability(
				fixture.chartAndTableRecords[0],
				'Comparison payload has no record shown as a chart with a table.'
			);
			const hover = comparePage.recordHover(record.id);

			await when('I point at a value in the table of a record', async () => {
				await hover.expectRendered();
				await hover.pointAtTableValue();
			});
			await then(
				'the chart of the record shows the tooltip of that value',
				() => hover.expectChartTooltip()
			);
			await when('I point at the chart of the record', () =>
				hover.pointAtChart()
			);
			await then('the table marks the row the chart points at', () =>
				hover.expectTableRowMarked()
			);
		}
	);
});
