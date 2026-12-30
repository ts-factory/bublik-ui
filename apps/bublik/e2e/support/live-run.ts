/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: 2024-2026 OKTET LTD */
import { randomInt } from 'node:crypto';
import { cp, readFile, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';

import { expect } from '@playwright/test';
import type { APIRequestContext } from '@playwright/test';

import { requireCapability } from './capabilities';
import { liveBundles } from './manifest';
import type { LiveBundle } from './manifest';

/**
 * The uploader of the `@live` scenarios: it plays the part of TE's live
 * listener, sending a fixture run's raw log to `importruns/live/` in byte
 * ranges the scenario chooses, so each step of a scenario is one upload and
 * nothing waits on a clock.
 *
 * Every scenario makes a run of its own from the fixture (section 3 of the
 * live-logs contract, "Fresh runs per scenario"): it posts the fixture's
 * metas with a `START_TIMESTAMP` of its own and, for the final publish, puts
 * the same timestamp into the finished bundle.
 */

/** One node of the steps file: byte offsets in the raw log, each just after a record. */
type StepNode = {
	name: string;
	nodeId: number;
	parentId: number;
	type: 'pkg' | 'session' | 'test';
	path: string[];
	start: number;
	rows: number[];
	end: number;
};

type Steps = {
	version: number;
	size: number;
	preamble: number;
	nodes: StepNode[];
	tests: StepNode[];
};

type Metas = { version: number; metas: { name: string; value: string }[] };

type TreeNode = {
	id: number;
	name: string | null;
	entity: string | null;
	running?: boolean;
	/** Yet to run: in the run's plan, not started (its id is below zero). */
	planned?: boolean;
	start: string | null;
	children?: number[];
};

type RunSummary = { id: number; start: string };

/**
 * The day of the runs made here: their `CAMPAIGN_DATE` and the date of their
 * `START_TIMESTAMP`. No seeded run has it, so the runs these scenarios leave
 * behind (some still running) stay out of the dashboard's latest day and of
 * the date ranges the runs and history scenarios read.
 */
const LIVE_CAMPAIGN_DATE = '2001-01-01';

const API = '/api/v2';

async function liveUploadsEnabled(
	request: APIRequestContext
): Promise<boolean> {
	const response = await request.get(`${API}/importruns/live/`);
	if (!response.ok()) return false;

	return ((await response.json()) as { enabled?: boolean }).enabled === true;
}

/** The fixture run to feed: one handed over by a source import. */
function liveBundle(): LiveBundle {
	return requireCapability(
		liveBundles().find((bundle) => bundle.live.finalPath === 'source'),
		'the fixture plan must contain a +live run published through the log ' +
			'server (bublik-docker e2e/plan.yaml, a day item ending in +live)'
	);
}

/**
 * A `START_TIMESTAMP` of the fixture's format (any fraction length) and
 * offset, on `LIVE_CAMPAIGN_DATE`, at a random time, its fraction of a second
 * random too: scenarios running at once must not pick the same run.
 */
function freshStartTimestamp(fixture: string): string {
	const time = [randomInt(24), randomInt(60), randomInt(60)]
		.map((part) => String(part).padStart(2, '0'))
		.join(':');
	const rest = fixture
		.slice(19)
		.replace(
			/^\.(\d+)/,
			(_, digits: string) =>
				`.${Array.from(digits, () => randomInt(10)).join('')}`
		);
	const fresh = `${LIVE_CAMPAIGN_DATE}${fixture.slice(10, 11)}${time}${rest}`;
	if (fresh.length !== fixture.length) {
		throw new Error(`Unexpected START_TIMESTAMP format: ${fixture}`);
	}

	return fresh;
}

/**
 * Puts this run's metas into a copy of the fixture's text: its own
 * `START_TIMESTAMP` and `CAMPAIGN_DATE`. Both keep their length, so a tar
 * stays valid (tar has no checksum over file contents).
 */
function withRunMetas(
	text: string,
	fixtureTimestamp: string,
	startTimestamp: string
): string {
	return text
		.split(fixtureTimestamp)
		.join(startTimestamp)
		.replace(
			/("name"\s*:\s*"CAMPAIGN_DATE"\s*,\s*"value"\s*:\s*")\d{4}-\d{2}-\d{2}/g,
			`$1${LIVE_CAMPAIGN_DATE}`
		);
}

/** The text of each row of a page, in page order, children after their parent. */
function pageRowTexts(page: unknown): string[] {
	const texts: string[] = [];

	const rowText = (row: Record<string, unknown>): string =>
		(Array.isArray(row['log_content']) ? row['log_content'] : [])
			.flatMap((block: Record<string, unknown>) =>
				typeof block['content'] === 'string' ? [block['content']] : []
			)
			.join('\n')
			.split('\n')
			.map((line) => line.trim())
			.find(Boolean) ?? '';

	const visitRows = (rows: unknown[]): void => {
		for (const row of rows as Record<string, unknown>[]) {
			texts.push(rowText(row));
			if (Array.isArray(row['children'])) visitRows(row['children']);
		}
	};

	const visit = (value: unknown): void => {
		if (Array.isArray(value)) {
			value.forEach(visit);
		} else if (value && typeof value === 'object') {
			const block = value as Record<string, unknown>;
			if (block['type'] === 'te-log-table' && Array.isArray(block['data'])) {
				visitRows(block['data']);
				return;
			}
			Object.values(block).forEach(visit);
		}
	};

	visit(page);
	return texts;
}

class LiveRunUpload {
	/** Bytes of the raw log the server holds. */
	offset = 0;

	private cachedRunId: number | undefined;

	private constructor(
		private readonly request: APIRequestContext,
		readonly bundle: LiveBundle,
		readonly steps: Steps,
		private readonly rawLog: Buffer,
		readonly startTimestamp: string,
		readonly key: string,
		readonly runPath: string
	) {}

	/**
	 * Starts a run of its own from the fixture: posts its metas with a fresh
	 * `START_TIMESTAMP`. A time an earlier run took (the server holds bytes
	 * for it already) is given up for another.
	 */
	static async start(
		request: APIRequestContext,
		bundle: LiveBundle
	): Promise<LiveRunUpload> {
		const live = bundle.live;
		const [steps, rawLog, metaText] = await Promise.all([
			readFile(live.steps, 'utf8').then((text) => JSON.parse(text) as Steps),
			readFile(live.rawLog),
			readFile(live.metaData, 'utf8')
		]);
		expect(rawLog, 'raw log size against the steps file').toHaveLength(
			steps.size
		);

		for (let attempt = 0; attempt < 5; attempt += 1) {
			const startTimestamp = freshStartTimestamp(live.startTimestamp);
			const metaData = JSON.parse(
				withRunMetas(metaText, live.startTimestamp, startTimestamp)
			) as Metas;
			const campaignDate = metaData.metas.find(
				(meta) => meta.name === 'CAMPAIGN_DATE'
			);
			expect(campaignDate?.value ?? LIVE_CAMPAIGN_DATE, 'CAMPAIGN_DATE').toBe(
				LIVE_CAMPAIGN_DATE
			);
			const response = await request.post(`${API}/importruns/live/`, {
				data: { meta_data: metaData, project: live.project }
			});
			expect(response.status(), await response.text()).toBe(200);
			const answer = (await response.json()) as {
				key: string;
				offset: number;
				run_path: string;
			};
			if (answer.offset !== 0) continue;

			return new LiveRunUpload(
				request,
				bundle,
				steps,
				rawLog,
				startTimestamp,
				answer.key,
				answer.run_path
			);
		}

		throw new Error('Five fresh START_TIMESTAMPs in a row were taken');
	}

	/** The fixture's leaf tests, in start order. */
	get tests(): StepNode[] {
		return this.steps.tests;
	}

	test(index: number): StepNode {
		return requireCapability(
			this.steps.tests[index],
			`the +live fixture ${this.bundle.id} must have a test #${index}`
		);
	}

	/** Uploads the raw log up to byte `target`, following the server's offset on a 409. */
	async uploadTo(target: number): Promise<void> {
		for (let attempt = 0; attempt < 3 && this.offset < target; attempt += 1) {
			const response = await this.request.put(
				`${API}/importruns/live/${this.key}/?offset=${this.offset}`,
				{
					data: this.rawLog.subarray(this.offset, target),
					headers: { 'Content-Type': 'application/octet-stream' }
				}
			);
			const status = response.status();
			expect([200, 409], await response.text()).toContain(status);
			this.offset = ((await response.json()) as { offset: number }).offset;
		}

		expect(this.offset, `uploaded up to byte ${target}`).toBe(target);
	}

	/** The run-level preamble and the start of every node before the first test. */
	async startRun(): Promise<void> {
		await this.uploadTo(this.test(0).start);
	}

	/** Everything up to just after test `index` started. */
	async startTest(index: number): Promise<void> {
		await this.uploadTo(this.test(index).start);
	}

	/** Everything up to just after the first `count` rows of test `index`. */
	async uploadRows(index: number, count: number): Promise<void> {
		const test = this.test(index);
		const offset = requireCapability(
			test.rows[count - 1],
			`test #${index} of ${this.bundle.id} must have ${count} rows`
		);
		await this.uploadTo(offset);
	}

	/** Everything up to just after test `index` ended. */
	async finishTest(index: number): Promise<void> {
		await this.uploadTo(this.test(index).end);
	}

	/** The rest of the raw log. */
	async finishRun(): Promise<void> {
		await this.uploadTo(this.steps.size);
	}

	/** The uploader says the run will not go on. */
	async abort(): Promise<void> {
		const response = await this.request.post(
			`${API}/importruns/live/${this.key}/abort/`
		);
		expect(response.status(), await response.text()).toBe(200);
	}

	/**
	 * The final publish of the finished run: puts the bundle in the log
	 * server's directory with `.done` and imports it from there. Resolves once
	 * the import is scheduled.
	 */
	async publishFinal(): Promise<void> {
		const live = this.bundle.live;
		const target = path.join(live.publishDir, this.name);
		await rm(target, { recursive: true, force: true });
		await cp(live.bundleDir, target, { recursive: true });
		const metaPath = path.join(target, 'meta_data.json');
		await writeFile(
			metaPath,
			withRunMetas(
				await readFile(metaPath, 'utf8'),
				live.startTimestamp,
				this.startTimestamp
			)
		);
		await writeFile(path.join(target, '.done'), '');
		const response = await this.request.get(
			`${API}/importruns/source/?${new URLSearchParams({
				url: `${live.sourceBase}${this.name}`
			})}`
		);
		expect(response.status(), await response.text()).toBe(200);
	}

	/**
	 * A name of this run's own, for the copies the final publish makes: from
	 * its time of day, fraction of a second included.
	 */
	get name(): string {
		const time = /^[\d:.]+/.exec(this.startTimestamp.slice(11))?.[0] ?? '';

		return `${path.basename(this.bundle.live.bundleDir)}-live-${time.replace(
			/\D/g,
			''
		)}`;
	}

	/**
	 * The id of this run. The upload API does not give it, so it is looked up
	 * among the runs started on its day by its exact start, oldest
	 * last on the runs list.
	 */
	async runId(): Promise<number> {
		if (this.cachedRunId) return this.cachedRunId;
		const start = Date.parse(this.startTimestamp);
		const day = 24 * 60 * 60 * 1000;
		const from = new Date(start - day).toISOString().slice(0, 10);

		let found: number | undefined;
		await expect
			.poll(
				async () => {
					found = await this.findRun(from, start, start + 2 * day);
					return found;
				},
				{ message: `run started at ${this.startTimestamp}`, timeout: 30_000 }
			)
			.toBeTruthy();

		this.cachedRunId = found;
		return found as number;
	}

	private async findRun(
		from: string,
		start: number,
		until: number
	): Promise<number | undefined> {
		const pageSize = 100;
		const runsPage = async (page: number) => {
			const response = await this.request.get(
				`${API}/runs/?${new URLSearchParams({
					start_date: from,
					page: String(page),
					page_size: String(pageSize)
				})}`
			);
			expect(response.status(), await response.text()).toBe(200);
			return (await response.json()) as {
				pagination: { count: number };
				results: RunSummary[];
			};
		};

		const { pagination } = await runsPage(1);
		for (
			let page = Math.ceil(pagination.count / pageSize);
			page >= 1;
			page -= 1
		) {
			const { results } = await runsPage(page);
			const match = results.find((run) => Date.parse(run.start) === start);
			if (match) return match.id;
			// Newest first: a page that begins after the day is past this run.
			const oldest = results.at(-1);
			if (oldest && Date.parse(oldest.start) > until) return undefined;
		}

		return undefined;
	}

	/** The run's tree, as the log page reads it. */
	async tree(): Promise<{ tree: Record<string, TreeNode>; main: number }> {
		const response = await this.request.get(
			`${API}/tree/${await this.runId()}`
		);
		expect(response.status(), await response.text()).toBe(200);
		const body = (await response.json()) as {
			tree: Record<string, TreeNode>;
			main_package: number | null;
		};

		return {
			tree: body.tree,
			main: requireCapability(body.main_package, 'the run has a main package')
		};
	}

	/**
	 * The name of something the run has yet to run right under its main
	 * package, as the log tree lists it without opening any package.
	 */
	async plannedUnderMain(): Promise<string> {
		const { tree, main } = await this.tree();
		const planned = (tree[String(main)]?.children ?? [])
			.map((id) => tree[String(id)])
			.find((node) => node?.planned);

		return requireCapability(
			planned?.name ?? undefined,
			`the +live fixture ${this.bundle.id} has more under its main package ` +
				'than its first test'
		);
	}

	/**
	 * The result id of test `index` once the run has it: the tree's tests in
	 * start order, matched on their path (sessions left out, as in the steps
	 * file) and on how many tests of that path came before.
	 */
	async resultIdOf(index: number): Promise<number> {
		const wanted = this.test(index);
		const key = wanted.path.join('/');
		const occurrence = this.steps.tests
			.slice(0, index)
			.filter((test) => test.path.join('/') === key).length;

		let found: number | undefined;
		await expect
			.poll(
				async () => {
					const { tree, main } = await this.tree();
					const tests: { id: number; key: string }[] = [];
					const visit = (id: number, trail: string[]): void => {
						const node = tree[String(id)];
						// What is yet to run has no result to find.
						if (!node || node.planned) return;
						const here =
							node.entity === 'session' ? trail : [...trail, node.name ?? ''];
						if (node.entity === 'test') tests.push({ id, key: here.join('/') });
						const children = [...(node.children ?? [])].sort(
							(a, b) =>
								Date.parse(tree[String(a)]?.start ?? '') -
									Date.parse(tree[String(b)]?.start ?? '') || a - b
						);
						for (const child of children) visit(child, here);
					};
					visit(main, []);
					found = tests.filter((test) => test.key === key)[occurrence]?.id;
					return found;
				},
				{ message: `result of test #${index} (${key})`, timeout: 30_000 }
			)
			.toBeTruthy();

		return found as number;
	}

	/**
	 * The first line of text of each row of test `index`'s finished page, in
	 * the order of `steps.tests[index].rows`.
	 */
	async rowTexts(index: number): Promise<string[]> {
		const { nodeId } = this.test(index);
		const dir = path.join(this.bundle.live.bundleDir, 'json');
		const page = await readFile(
			path.join(dir, `node_id${nodeId}_all.json`),
			'utf8'
		).catch(() => readFile(path.join(dir, `node_id${nodeId}.json`), 'utf8'));

		return pageRowTexts(JSON.parse(page));
	}

	/**
	 * A row of test `index` whose text no other row of the run's tests has, at
	 * or after row `from` (1-based count of rows, as `uploadRows` takes it): a
	 * row that shows on a page tells which test's page it is.
	 */
	async uniqueRow(
		index: number,
		from = 1
	): Promise<{ count: number; text: string }> {
		const texts = await this.rowTexts(index);
		const others = (
			await Promise.all(
				this.steps.tests.map((_, i) =>
					i === index ? Promise.resolve([]) : this.rowTexts(i)
				)
			)
		).flat();
		const rows = this.test(index).rows.length;
		for (let count = from; count <= Math.min(rows, texts.length); count += 1) {
			const text = texts[count - 1] ?? '';
			if (
				text.length >= 4 &&
				texts.filter((t) => t.includes(text)).length === 1 &&
				!others.some((t) => t.includes(text))
			) {
				return { count, text };
			}
		}

		throw new Error(
			`Required E2E capability is missing: test #${index} of ` +
				`${this.bundle.id} has no row of its own text from row ${from}`
		);
	}

	/**
	 * The first test with a row of its own text (see `uniqueRow`), and that
	 * row: a fixture's first test may have none.
	 */
	async testWithUniqueRow(): Promise<{
		index: number;
		row: { count: number; text: string };
	}> {
		for (let index = 0; index < this.steps.tests.length; index += 1) {
			const row = await this.uniqueRow(index).catch(() => null);
			if (row) return { index, row };
		}

		return requireCapability(
			null,
			`the +live fixture ${this.bundle.id} must have a test with a row of its own text`
		);
	}

	/** The first test, from `from` on, with at least `rows` rows. */
	testWithRows(rows: number, from = 0): number {
		const index = this.steps.tests.findIndex(
			(test, i) => i >= from && test.rows.length >= rows
		);

		return requireCapability(
			index >= 0 ? index : null,
			`the +live fixture ${this.bundle.id} must have a test with ${rows} rows`
		);
	}
}

export { LIVE_CAMPAIGN_DATE, LiveRunUpload, liveBundle, liveUploadsEnabled };
export type { StepNode, Steps };
