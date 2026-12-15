/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: 2024-2026 OKTET LTD */
/* eslint-disable playwright/expect-expect */
import { expect, test } from './support/test';

import type { Page } from '@playwright/test';

import { LiveRunPage } from './pages/live-run-page';
import { and, given, then, when } from './support/gherkin';
import {
	liveBundle,
	LiveRunUpload,
	liveUploadsEnabled
} from './support/live-run';

/**
 * Each scenario uploads a run of its own (see support/live-run.ts), so they
 * share nothing and may run in parallel, once per browser and on retries.
 */

function startLiveRun(page: Page): Promise<LiveRunUpload> {
	return LiveRunUpload.start(page.request, liveBundle());
}

/** The first test after `index` whose name differs from test `index`'s. */
function nextOtherTest(upload: LiveRunUpload, index: number): number {
	const name = upload.test(index).path.join('/');
	const next = upload.tests.findIndex(
		(test, i) => i > index && test.path.join('/') !== name
	);
	if (next < 0) {
		throw new Error(
			`Required E2E capability is missing: the +live fixture ${upload.bundle.id} ` +
				'needs two tests of different names'
		);
	}

	return next;
}

/**
 * A test two packages below the run's root, with a test after it: the log
 * tree shows it only while those packages are open.
 */
function testInsidePackages(upload: LiveRunUpload): number {
	const index = upload.tests.findIndex(
		(test, i) => test.path.length >= 3 && i + 1 < upload.tests.length
	);
	if (index < 0) {
		throw new Error(
			`Required E2E capability is missing: the +live fixture ${upload.bundle.id} ` +
				'needs a test inside a package of a package, followed by another test'
		);
	}

	return index;
}

/**
 * The finished run, published to the log server, takes the live run over: the
 * run page open while it ran switches to it without a reload.
 */
async function finalPublishReplacesTheLiveRun(
	page: Page,
	steps: { given: string; when: string }
): Promise<void> {
	test.setTimeout(240_000);
	const live = new LiveRunPage(page);
	const upload = await startLiveRun(page);
	const { index, row } = await upload.testWithUniqueRow();
	let runId = 0;

	await given(steps.given, async () => {
		await upload.startTest(index);
		runId = await upload.runId();
	});
	await and('I have its run page open', async () => {
		await live.run.goto(runId);
		await live.expectRunShownAsRunning();
		await live.markNotReloaded();
	});
	await when(steps.when, async () => {
		await upload.finishRun();
		await upload.publishFinal();
	});
	await then('the same run page shows the run as finished', async () => {
		await LiveRunPage.expectHandedOver(
			page.request,
			runId,
			await upload.resultIdOf(index)
		);
		await live.expectRunShownAsFinished();
		await live.expectNotReloaded();
	});
	await and('the log of a test opens from the final storage', async () => {
		await live.openTestLog(runId, await upload.resultIdOf(index));
		await live.expectLogPage(row.text);
	});
	await and('the run no longer answers live log requests', async () => {
		const tail = await page.request.get(
			`/api/v2/logs/live/tail?${new URLSearchParams({ run: String(runId) })}`
		);
		expect(tail.status()).toBe(404);
	});
}

test.describe('Live run', () => {
	test.beforeEach(async ({ page }) => {
		const enabled = await liveUploadsEnabled(page.request);
		// The feature is off on an instance without LIVE_LOGS: nothing to test.
		// eslint-disable-next-line playwright/no-skipped-test
		test.skip(!enabled, 'Live uploads are turned off on this instance');
	});

	test(
		'A live run appears as running after its first upload',
		{ tag: ['@live', '@run'] },
		async ({ page }) => {
			const live = new LiveRunPage(page);
			const upload = await startLiveRun(page);

			await given('a live run whose first test has started', () =>
				upload.startTest(0)
			);
			await when('I open the run page', async () =>
				live.run.goto(await upload.runId())
			);
			await then('the run is shown as running', () =>
				live.expectRunShownAsRunning()
			);
		}
	);

	test(
		'Results appear on the run page as tests finish',
		{ tag: ['@live', '@run'] },
		async ({ page }) => {
			const live = new LiveRunPage(page);
			const upload = await startLiveRun(page);
			const next = nextOtherTest(upload, 0);

			await given('a live run whose first test has finished', () =>
				upload.finishTest(0)
			);
			await when('I open the run page', async () =>
				live.run.goto(await upload.runId())
			);
			await then('the first test is on the run table', () =>
				live.expectRunTableRow(upload.test(0).path)
			);
			await when('the next test of another name finishes', () =>
				upload.finishTest(next)
			);
			await then('that test appears on the run table without a reload', () =>
				live.expectRunTableRow(upload.test(next).path)
			);
		}
	);

	test(
		'The running test is marked on the run page',
		{ tag: ['@live', '@run'] },
		async ({ page }) => {
			const live = new LiveRunPage(page);
			const upload = await startLiveRun(page);

			await given('a live run with a test running', () => upload.startTest(0));
			await when('I open the run page', async () =>
				live.run.goto(await upload.runId())
			);
			await then('its row on the run table is marked as running', () =>
				live.expectRunTableRowRunning(upload.test(0).path)
			);
		}
	);

	test(
		'What a live run has yet to run is on the run page',
		{ tag: ['@live', '@run'] },
		async ({ page }) => {
			const live = new LiveRunPage(page);
			const upload = await startLiveRun(page);
			const next = nextOtherTest(upload, 0);

			await given('a live run whose first test has started', () =>
				upload.startTest(0)
			);
			await when('I open the run page', async () =>
				live.run.goto(await upload.runId())
			);
			await then(
				'a test it has yet to run is on the run table, greyed out',
				() => live.expectPlannedRunTableRow(upload.test(next).path)
			);
			await when('that test starts', () => upload.startTest(next));
			await then('its row is that of a test that is running', () =>
				live.expectRunTableRowRunning(upload.test(next).path)
			);
		}
	);

	test(
		'What a live run has yet to run is in the log tree',
		{ tag: ['@live', '@log'] },
		async ({ page }) => {
			const live = new LiveRunPage(page);
			const upload = await startLiveRun(page);

			await given('a live run whose first test has started', () =>
				upload.startTest(0)
			);
			await when('I open the run log', async () =>
				live.openRunLog(await upload.runId())
			);
			await then(
				'the tree lists what the run has yet to run, greyed out',
				async () => live.expectPlannedTreeItem(await upload.plannedUnderMain())
			);
		}
	);

	test(
		'The running test is marked in the log tree',
		{ tag: ['@live', '@log'] },
		async ({ page }) => {
			const live = new LiveRunPage(page);
			const upload = await startLiveRun(page);

			await given('a live run with a test running', () => upload.startTest(0));
			await when('I open the run log', async () =>
				live.openRunLog(await upload.runId())
			);
			await then('the tree marks the run as running', () =>
				live.expectTreeRootRunning()
			);
			await when('I turn on "Running" in the tree header', () =>
				live.followRunningTest()
			);
			await then('the tree focuses that test', async () =>
				live.log.expectFocusedTreeItem(await upload.resultIdOf(0))
			);
			await and('marks it as running', async () =>
				live.expectTreeItemRunning(await upload.resultIdOf(0))
			);
		}
	);

	test(
		'The log follows the running test from one test to the next',
		{ tag: ['@live', '@log'] },
		async ({ page }) => {
			const live = new LiveRunPage(page);
			const upload = await startLiveRun(page);
			const index = upload.testWithRows(1);
			const next = upload.testWithRows(1, index + 1);
			const first = await upload.uniqueRow(index);
			const nextRow = await upload.uniqueRow(next);

			await given('a live run with a test running that has written a row', () =>
				upload.uploadRows(index, first.count)
			);
			await when('I open the run log', async () =>
				live.openRunLog(await upload.runId())
			);
			await and('I turn on "Running" in the tree header', () =>
				live.followRunningTest()
			);
			await then('the tree focuses that test', async () =>
				live.log.expectFocusedTreeItem(await upload.resultIdOf(index))
			);
			await and('the live view shows that row', async () => {
				await live.expectLiveView();
				await live.expectLiveRow(first.text);
			});
			await when('that test ends and the next one writes a row', () =>
				upload.uploadRows(next, nextRow.count)
			);
			await then('the tree focuses the next test', async () =>
				live.log.expectFocusedTreeItem(await upload.resultIdOf(next))
			);
			await and('the live view shows the row of the next test', async () => {
				await live.expectLiveRow(nextRow.text);
				await live.expectFollowing(true);
			});
		}
	);

	test(
		'Opening another log stops following the running test',
		{ tag: ['@live', '@log'] },
		async ({ page }) => {
			const live = new LiveRunPage(page);
			const upload = await startLiveRun(page);
			const next = nextOtherTest(upload, 0);

			await given(
				'a live run whose first test has finished and the next one is running',
				() => upload.startTest(next)
			);
			await and('I follow the running test from the tree header', async () => {
				await live.openRunLog(await upload.runId());
				await live.followRunningTest();
				await live.log.expectFocusedTreeItem(await upload.resultIdOf(next));
			});
			// The log of the run: its button is there whichever packages the
			// tree has open.
			await when('I open the log of the run from the tree header', () =>
				live.log.showRunLog()
			);
			await then('"Running" in the tree header is off', () =>
				live.expectFollowing(false)
			);
			await when('the running test ends and the next one starts', () =>
				upload.startTest(nextOtherTest(upload, next))
			);
			await then('the log still shows the log of the run', async () => {
				await live.afterNextAnswerOf('tree');
				await live.log.expectParams({ focusId: null, follow: null });
				await live.expectFollowing(false);
			});
		}
	);

	test(
		"The header of a running test's log is there from its start",
		{ tag: ['@live', '@log'] },
		async ({ page }) => {
			const live = new LiveRunPage(page);
			const upload = await startLiveRun(page);
			const index = upload.testWithRows(1);
			const first = await upload.uniqueRow(index);

			await given('a live run with a test running that has written a row', () =>
				upload.uploadRows(index, first.count)
			);
			await when('I open the log of that test', async () =>
				live.openTestLog(await upload.runId(), await upload.resultIdOf(index))
			);
			await then(
				'the live view shows the header of the test above its rows',
				async () => {
					await live.expectLiveView();
					await live.expectLiveHeader(upload.test(index).name);
					await live.expectLiveRow(first.text);
				}
			);
		}
	);

	test(
		'The marker moves to the next test when one ends',
		{ tag: ['@live', '@run'] },
		async ({ page }) => {
			const live = new LiveRunPage(page);
			const upload = await startLiveRun(page);
			const next = nextOtherTest(upload, 0);

			await given('a live run with a test running', () => upload.startTest(0));
			await and('the run page shows it as running', async () => {
				await live.run.goto(await upload.runId());
				await live.expectRunTableRowRunning(upload.test(0).path);
			});
			await when('that test ends and the next one starts', () =>
				upload.startTest(next)
			);
			await then('the next test is shown as running', () =>
				live.expectRunTableRowRunning(upload.test(next).path)
			);
			await and('the test that ended is no longer shown as running', () =>
				live.expectRunTableRowNotRunning(upload.test(0).path)
			);
		}
	);

	test(
		"A finished test's log opens while the run is still going",
		{ tag: ['@live', '@log'] },
		async ({ page }) => {
			const live = new LiveRunPage(page);
			const upload = await startLiveRun(page);
			const row = await upload.uniqueRow(0);

			await given(
				'a live run whose first test has finished and the next one is running',
				() => upload.startTest(1)
			);
			await when('I open the log of the finished test', async () =>
				live.openTestLog(await upload.runId(), await upload.resultIdOf(0))
			);
			await then('its log page is shown with its rows', () =>
				live.expectLogPage(row.text)
			);
		}
	);

	test(
		'The quick rows are replaced by the proper page once it is built',
		{ tag: ['@live', '@log'] },
		async ({ page }) => {
			const live = new LiveRunPage(page);
			const upload = await startLiveRun(page);
			const row = await upload.uniqueRow(0);
			let release: () => Promise<void> = async () => undefined;

			await given(
				'a live run whose first test has finished and the next one is running',
				() => upload.startTest(1)
			);
			await and(
				"the server is still building the finished test's log page",
				async () => {
					release = await live.holdLivePages();
				}
			);
			await when('I open the log of the finished test', async () =>
				live.openTestLog(await upload.runId(), await upload.resultIdOf(0))
			);
			await then('its rows are shown from the live log meanwhile', () =>
				live.expectQuickRows(row.text)
			);
			await when('the page is ready', () => release());
			await then('the quick rows give way to its log page', () =>
				live.expectLogPage(row.text)
			);
		}
	);

	test(
		'The live view appends rows as they are uploaded',
		{ tag: ['@live', '@log'] },
		async ({ page }) => {
			const live = new LiveRunPage(page);
			const upload = await startLiveRun(page);
			const index = upload.testWithRows(2);
			const first = await upload.uniqueRow(index);
			const later = await upload.uniqueRow(index, first.count + 1);

			await given('a live run with a test running that has written a row', () =>
				upload.uploadRows(index, first.count)
			);
			await when('I open the log of that test', async () =>
				live.openTestLog(await upload.runId(), await upload.resultIdOf(index))
			);
			await then('the live view shows that row', async () => {
				await live.expectLiveView();
				await live.expectLiveRow(first.text);
			});
			await when('the test writes more rows', () =>
				upload.uploadRows(index, later.count)
			);
			await then('they appear in the live view without a reload', () =>
				live.expectLiveRow(later.text)
			);
		}
	);

	test(
		'The log stays on the test I opened when the next one starts',
		{ tag: ['@live', '@log'] },
		async ({ page }) => {
			const live = new LiveRunPage(page);
			const upload = await startLiveRun(page);
			const index = upload.testWithRows(1);
			const next = upload.testWithRows(1, index + 1);
			const first = await upload.uniqueRow(index);
			const nextRow = await upload.uniqueRow(next);
			let resultId = 0;

			await given('a live run with a test running that has written a row', () =>
				upload.uploadRows(index, first.count)
			);
			await and('I watch that test in the live view', async () => {
				resultId = await upload.resultIdOf(index);
				await live.openTestLog(await upload.runId(), resultId);
				await live.expectLiveView();
				await live.expectLiveRow(first.text);
			});
			await when('that test ends and the next one writes a row', () =>
				upload.uploadRows(next, nextRow.count)
			);
			await then('the log still shows the test I opened', async () => {
				await live.expectLiveViewGone();
				await live.log.expectParams({ focusId: String(resultId) });
				await live.expectLogRow(first.text);
			});
			await and('not the row of the next test', async () => {
				await live.afterNextAnswerOf('tree');
				await live.expectNoLogRow(nextRow.text);
			});
		}
	);

	test(
		'The run log does not switch to the running test',
		{ tag: ['@live', '@log'] },
		async ({ page }) => {
			const live = new LiveRunPage(page);
			const upload = await startLiveRun(page);
			const index = upload.testWithRows(1);
			const row = await upload.uniqueRow(index);

			await given('a live run with a test running that has written a row', () =>
				upload.uploadRows(index, row.count)
			);
			await when('I open the run log', async () =>
				live.openRunLog(await upload.runId())
			);
			await then(
				'the log shows the run, not the running test live',
				async () => {
					await live.expectRunLogShown();
					await live.afterNextAnswerOf('tree');
					await expect(live.liveView).toHaveCount(0);
					await live.expectNoLogRow(row.text);
				}
			);
		}
	);

	test(
		'The log tree keeps the packages I opened as the run goes on',
		{ tag: ['@live', '@log'] },
		async ({ page }) => {
			const live = new LiveRunPage(page);
			const upload = await startLiveRun(page);
			const index = testInsidePackages(upload);
			let resultId = 0;

			await given('a live run with a test running', () =>
				upload.startTest(index)
			);
			await and('I have that test open in the log tree', async () => {
				resultId = await upload.resultIdOf(index);
				await live.openTestLogWithTree(await upload.runId(), resultId);
				await live.log.expectFocusedTreeItem(resultId);
			});
			await when('that test ends and the next one starts', () =>
				upload.startTest(index + 1)
			);
			await then('the tree still shows that test, no longer running', () =>
				live.expectTreeItemNotRunning(resultId)
			);
		}
	);

	test(
		'A record split across two uploads shows up once, whole',
		{ tag: ['@live', '@log'] },
		async ({ page }) => {
			const live = new LiveRunPage(page);
			const upload = await startLiveRun(page);
			const index = upload.testWithRows(2);
			const first = await upload.uniqueRow(index);
			const split = await upload.uniqueRow(index, first.count + 1);
			const end = upload.test(index).rows[split.count - 1] ?? 0;

			await given('a live run with a test running that has written a row', () =>
				upload.uploadRows(index, split.count - 1)
			);
			await and('I watch that test in the live view', async () => {
				await live.openTestLog(
					await upload.runId(),
					await upload.resultIdOf(index)
				);
				await live.expectLiveRow(first.text);
			});
			await when('the first part of the next row arrives', () =>
				upload.uploadTo(end - 3)
			);
			await then('the live view does not show that row yet', async () => {
				await live.afterNextAnswerOf('tail');
				await live.expectNoLiveRow(split.text);
			});
			await when('the rest of it arrives', () => upload.uploadTo(end));
			await then('the live view shows that row exactly once', () =>
				live.expectLiveRowOnce(split.text)
			);
		}
	);

	test(
		'The final publish through the log server replaces the live run',
		{ tag: ['@live', '@run', '@log'] },
		async ({ page }) =>
			finalPublishReplacesTheLiveRun(page, {
				given:
					'a live run of a project read from the log server, with a test running',
				when: 'the run is uploaded to the end, published to the log server and imported from there'
			})
	);

	test(
		'An interrupted run keeps its logs readable',
		{ tag: ['@live', '@log'] },
		async ({ page }) => {
			const live = new LiveRunPage(page);
			const upload = await startLiveRun(page);
			const cut = upload.testWithRows(1, 1);
			const finishedRow = await upload.uniqueRow(0);
			const cutRow = await upload.uniqueRow(cut);

			await given(
				'a live run whose first test has finished and the next one has written a row',
				() => upload.uploadRows(cut, cutRow.count)
			);
			await when('the uploader says the run will not go on', () =>
				upload.abort()
			);
			await then('the run is marked as interrupted', async () =>
				LiveRunPage.expectInterrupted(page.request, await upload.runId())
			);
			await and('the log of the finished test still opens', async () => {
				await live.openTestLog(
					await upload.runId(),
					await upload.resultIdOf(0)
				);
				await live.expectLogPage(finishedRow.text);
			});
			await and(
				'the log of the test that was cut short shows its rows',
				async () => {
					await live.openTestLog(
						await upload.runId(),
						await upload.resultIdOf(cut)
					);
					await live.expectLogPage(cutRow.text);
				}
			);
		}
	);
});
