/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: 2026 OKTET LTD */
import { afterEach, describe, expect, test, vi } from 'vitest';

import { NodeData, NodeEntity, RESULT_TYPE, RunData } from '@/shared/types';

import {
	isLiveLogDenied,
	isNoLiveLogError,
	isPageBeingBuilt,
	isRunningResult,
	LIVE_TAIL_LIMIT,
	LiveTailResponseSchema,
	liveTailParams,
	markRunningTreeNodes,
	prepareResultRows,
	readLiveLogs,
	retryAfterSeconds,
	withoutPlannedRunNodes,
	withRetryAfter
} from './live-log-endpoints';
import { fetchJson } from './log-endpoints';

afterEach(() => {
	vi.useRealTimers();
	vi.unstubAllGlobals();
});

describe('a live run', () => {
	test('is told by the run details', () => {
		expect(readLiveLogs({ live_logs: true })).toBe(true);
		expect(readLiveLogs({ live_logs: false })).toBe(false);
		// An older backend does not say: no live logs.
		expect(readLiveLogs({ conclusion: 'run-running' })).toBe(false);
		expect(readLiveLogs(undefined)).toBe(false);
	});
});

describe('a running result', () => {
	test('is a tree node or results row flagged running', () => {
		expect(isRunningResult({ running: true })).toBe(true);
		expect(isRunningResult({ running: false })).toBe(false);
		expect(isRunningResult({ start: '2026-12-08T12:00:00Z' })).toBe(false);
	});

	test('keeps its results row, flagged, with a placeholder result', () => {
		const [running, done] = prepareResultRows([
			{
				result_id: 1,
				running: true,
				obtained_result: { result_type: null, verdicts: [] }
			},
			{
				result_id: 2,
				obtained_result: { result_type: RESULT_TYPE.Failed, verdicts: ['x'] }
			}
		]) as Array<Record<string, unknown>>;

		expect(running).toMatchObject({
			result_id: 1,
			running: true,
			obtained_result: { result_type: RESULT_TYPE.Incomplete, verdicts: [] }
		});
		expect(done).not.toHaveProperty('running');
	});

	test('is marked on every node of a tree', () => {
		const node = (id: string, extra: Partial<NodeData>): NodeData => ({
			id,
			name: id,
			entity: NodeEntity.Test,
			has_error: false,
			children: [],
			parentId: null,
			...extra
		});
		const data = markRunningTreeNodes({
			main_package: '1',
			tree: {
				'1': node('1', { entity: NodeEntity.Package, running: true }),
				'2': node('2', { running: true }),
				'3': node('3', {})
			}
		});

		expect(data?.tree['1'].running).toBe(true);
		expect(data?.tree['2'].running).toBe(true);
		expect(data?.tree['3'].running).toBe(false);
	});

	test('marks a suite of a big package running while one of its tests is', () => {
		const node = (id: string, extra: Partial<NodeData>): NodeData => ({
			id,
			name: id,
			entity: NodeEntity.Test,
			has_error: false,
			children: [],
			parentId: null,
			...extra
		});
		const data = markRunningTreeNodes({
			main_package: '1',
			tree: {
				suite_a: node('suite_a', {
					entity: NodeEntity.Suite,
					children: ['2', '3']
				}),
				suite_b: node('suite_b', { entity: NodeEntity.Suite, children: ['4'] }),
				'1': node('1', { entity: NodeEntity.Package, running: true }),
				'2': node('2', {}),
				'3': node('3', { running: true }),
				'4': node('4', {})
			}
		});

		expect(data?.tree['suite_a'].running).toBe(true);
		expect(data?.tree['suite_b'].running).toBe(false);
	});
});

describe('what a run has yet to run', () => {
	const node = (id: string, extra: Partial<NodeData>): NodeData => ({
		id,
		name: id,
		entity: NodeEntity.Test,
		has_error: false,
		children: [],
		parentId: null,
		...extra
	});

	test('is marked on the tree, and nothing is from an older backend', () => {
		const data = markRunningTreeNodes({
			main_package: '1',
			tree: {
				'1': node('1', { entity: NodeEntity.Package, children: ['2', '-3'] }),
				'2': node('2', {}),
				'-3': node('-3', { planned: true, iterations: 3, start: null })
			}
		});

		expect(data?.tree['2'].planned).toBe(false);
		expect(data?.tree['-3'].planned).toBe(true);
		expect(data?.tree['-3'].iterations).toBe(3);
	});

	test('makes a suite planned when all its tests are', () => {
		const data = markRunningTreeNodes({
			main_package: '1',
			tree: {
				suite_a: node('suite_a', {
					entity: NodeEntity.Suite,
					children: ['2', '-3']
				}),
				suite_b: node('suite_b', {
					entity: NodeEntity.Suite,
					children: ['-4', '-5']
				}),
				'1': node('1', { entity: NodeEntity.Package }),
				'2': node('2', {}),
				'-3': node('-3', { planned: true }),
				'-4': node('-4', { planned: true }),
				'-5': node('-5', { planned: true })
			}
		});

		expect(data?.tree['suite_a'].planned).toBe(false);
		expect(data?.tree['suite_b'].planned).toBe(true);
	});

	test('is left out of the stats of runs compared', () => {
		const stats = (extra: Partial<RunData>): RunData => ({
			result_id: 1,
			test_id: 1,
			exec_seqno: 1,
			parent_id: null,
			type: NodeEntity.Package,
			test_name: 'root',
			period: '',
			path: [],
			stats: {
				passed: 1,
				failed: 0,
				passed_unexpected: 0,
				failed_unexpected: 0,
				skipped: 0,
				skipped_unexpected: 0,
				abnormal: 0
			},
			children: [],
			...extra
		});
		const root = stats({
			planned_tests: 4,
			children: [
				stats({ result_id: 2, type: NodeEntity.Test, planned_tests: 1 }),
				stats({ result_id: -3, planned: true, planned_tests: 3 })
			]
		});

		const compared = withoutPlannedRunNodes(root);

		expect(compared.children.map((child) => child.result_id)).toEqual([2]);
		expect(compared.planned_tests).toBe(0);
		expect(compared.children[0].planned_tests).toBe(0);
		expect(compared.stats).toEqual(root.stats);
		// The stats as fetched are left as they were, for the run table.
		expect(root.children).toHaveLength(2);
	});
});

describe('the tail', () => {
	test('sends no cursor on the first call and the result only when given', () => {
		expect(liveTailParams({ runId: 7 })).toEqual({
			run: 7,
			result: undefined,
			after: undefined,
			limit: LIVE_TAIL_LIMIT
		});
		expect(
			liveTailParams({ runId: 7, resultId: 9, after: 'c1', limit: 10 })
		).toEqual({ run: 7, result: 9, after: 'c1', limit: 10 });
	});

	test('reads an answer, filling what an older backend leaves out', () => {
		const answer = LiveTailResponseSchema.parse({
			rows: [
				{
					line_number: 1,
					level: 'INFO',
					entity_name: 'Tester',
					user_name: 'Run',
					timestamp: { timestamp: 1, formatted: '00:00:01' },
					log_content: [{ type: 'te-log-table-content-text', content: 'hello' }]
				}
			]
		});

		expect(answer).toMatchObject({
			cursor: null,
			result: null,
			complete: false,
			more: false,
			running_result: null,
			header: null
		});
		expect(answer.rows).toHaveLength(1);
	});

	test('reads the header of the log sent with the first answer', () => {
		const header = {
			type: 'te-log-meta',
			entity_model: {
				id: '36',
				name: 'compare_bufs',
				entity: 'Test',
				result: 'INCOMPLETE',
				extended_properties: { tin: '27', hash: 'abc' }
			},
			meta: {
				start: '21:48:51.084',
				end: '',
				duration: '',
				parameters: [{ name: 'len', value: '1' }],
				scenario: [{ depth: 1, text: 'Compare the buffers' }]
			}
		};
		const answer = LiveTailResponseSchema.parse({ rows: [], header });

		expect(answer.header).toEqual(header);
	});

	test('drops a header it cannot read and keeps the rows', () => {
		const answer = LiveTailResponseSchema.parse({
			rows: [
				{
					line_number: 1,
					level: 'INFO',
					entity_name: 'Tester',
					user_name: 'Run',
					timestamp: 1,
					log_content: []
				}
			],
			cursor: 'c1',
			header: { type: 'te-log-meta', meta: 'not a header' }
		});

		expect(answer.header).toBeNull();
		expect(answer.rows).toHaveLength(1);
		expect(answer.cursor).toBe('c1');
	});

	test('keeps its cursor when a row is not one the UI knows', () => {
		const answer = LiveTailResponseSchema.parse({
			rows: [
				{
					line_number: 1,
					level: 'INFO',
					entity_name: 'Tester',
					user_name: 'Run',
					timestamp: 1,
					log_content: [{ type: 'te-log-table-content-new', content: 'x' }]
				},
				{ level: 'INFO' },
				null
			],
			cursor: 'c2'
		});

		expect(answer.cursor).toBe('c2');
		expect(answer.rows.map((row) => row.line_number)).toEqual([1]);
	});

	test('is refused when signed out or without access', () => {
		expect(isLiveLogDenied({ status: 401 })).toBe(true);
		expect(isLiveLogDenied({ status: 403 })).toBe(true);
		expect(isLiveLogDenied({ status: 503 })).toBe(false);
	});

	test('keeps Retry-After on its errors', () => {
		const meta = {
			request: new Request('http://localhost/'),
			response: new Response('', {
				status: 503,
				headers: { 'Retry-After': '4' }
			})
		};

		expect(withRetryAfter({ status: 503 }, meta)).toEqual({
			status: 503,
			retryAfter: 4
		});
		expect(
			withRetryAfter({ status: 503 }, { response: new Response('') })
		).toEqual({ status: 503 });
		expect(withRetryAfter({ status: 'FETCH_ERROR' }, undefined)).toEqual({
			status: 'FETCH_ERROR'
		});
	});

	test('answers 404 when the run has no live log', () => {
		expect(isNoLiveLogError({ status: 404 })).toBe(true);
		expect(isNoLiveLogError({ status: 500 })).toBe(false);
	});
});

describe('a page being built', () => {
	test('is a 503, with Retry-After while the pages are busy', () => {
		expect(isPageBeingBuilt({ status: 503, retryAfter: 2 })).toBe(true);
		expect(retryAfterSeconds({ status: 503, retryAfter: 2 })).toBe(2);
		// Building failed: the server does not say when to ask again.
		expect(isPageBeingBuilt({ status: 503 })).toBe(true);
		expect(retryAfterSeconds({ status: 503 })).toBeNull();
	});

	test('keeps Retry-After on the error fetchJson throws', async () => {
		vi.useFakeTimers();
		vi.stubGlobal(
			'fetch',
			vi.fn().mockResolvedValue(
				new Response('', {
					status: 503,
					statusText: 'Service Unavailable',
					headers: { 'Retry-After': '3' }
				})
			)
		);

		const request = fetchJson('/api/v2/logs/live/run/json/node_id1.json');
		const settled = request.catch((error: unknown) => error);
		await vi.runAllTimersAsync();

		expect(await settled).toEqual({
			status: 503,
			data: 'Service Unavailable',
			retryAfter: 3
		});
	});
});
