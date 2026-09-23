/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: 2021-2023 OKTET Labs Ltd. */
import type { BaseQueryApi } from '@reduxjs/toolkit/query';
import { afterEach, describe, expect, vi } from 'vitest';

import type { GetLogJsonInputs, RootBlock } from '@/shared/types';

import {
	addResultDetails,
	constructJsonUrl,
	fetchJson,
	fixPagesCountForAllView,
	getLogFetchCredentials,
	normalizeLogJsonInput
} from './log-endpoints';

const createResponse = (body: string, status = 200): Response =>
	new Response(body, {
		status,
		statusText: status === 200 ? 'OK' : 'Request failed',
		headers: { 'Content-Type': 'application/json' }
	});

afterEach(() => {
	vi.useRealTimers();
	vi.unstubAllGlobals();
});

describe('fetchJson', () => {
	test('retries truncated JSON and returns the completed response', async () => {
		vi.useFakeTimers();
		const fetchMock = vi
			.fn()
			.mockResolvedValueOnce(createResponse('{"root":'))
			.mockResolvedValueOnce(createResponse('{"root":[]}'));
		vi.stubGlobal('fetch', fetchMock);

		const result = fetchJson<{ root: unknown[] }>('/logs/node.json');
		const expectation = expect(result).resolves.toEqual({ root: [] });

		await vi.runAllTimersAsync();
		await expectation;
		expect(fetchMock).toHaveBeenCalledTimes(2);
	});

	test('retries a transient 404 response', async () => {
		vi.useFakeTimers();
		const fetchMock = vi
			.fn()
			.mockResolvedValueOnce(createResponse('Not Found', 404))
			.mockResolvedValueOnce(createResponse('{"root":[]}'));
		vi.stubGlobal('fetch', fetchMock);

		const result = fetchJson<{ root: unknown[] }>('/logs/node.json');
		const expectation = expect(result).resolves.toEqual({ root: [] });

		await vi.runAllTimersAsync();
		await expectation;
		expect(fetchMock).toHaveBeenCalledTimes(2);
	});

	test('retries a transient fetch failure', async () => {
		vi.useFakeTimers();
		const fetchMock = vi
			.fn()
			.mockRejectedValueOnce(new TypeError('Failed to fetch'))
			.mockResolvedValueOnce(createResponse('{"root":[]}'));
		vi.stubGlobal('fetch', fetchMock);

		const result = fetchJson<{ root: unknown[] }>('/logs/node.json');
		const expectation = expect(result).resolves.toEqual({ root: [] });

		await vi.runAllTimersAsync();
		await expectation;
		expect(fetchMock).toHaveBeenCalledTimes(2);
	});

	test('retries a transient response stream failure', async () => {
		vi.useFakeTimers();
		const failedResponse = createResponse('{"root":[]}');
		vi.spyOn(failedResponse, 'json').mockRejectedValueOnce(
			new TypeError('NetworkError when attempting to fetch resource')
		);
		const fetchMock = vi
			.fn()
			.mockResolvedValueOnce(failedResponse)
			.mockResolvedValueOnce(createResponse('{"root":[]}'));
		vi.stubGlobal('fetch', fetchMock);

		const result = fetchJson<{ root: unknown[] }>('/logs/node.json');
		const expectation = expect(result).resolves.toEqual({ root: [] });

		await vi.runAllTimersAsync();
		await expectation;
		expect(fetchMock).toHaveBeenCalledTimes(2);
	});

	test('returns a useful error after parse retries are exhausted', async () => {
		vi.useFakeTimers();
		const fetchMock = vi
			.fn()
			.mockImplementation(() => Promise.resolve(createResponse('{"root":')));
		vi.stubGlobal('fetch', fetchMock);

		const result = fetchJson('/logs/node.json').catch((error) => error);

		await vi.runAllTimersAsync();
		expect(await result).toEqual({
			status: 503,
			title: 'Log is not ready',
			description: 'Log generation did not complete. Please retry in a moment.'
		});
		expect(fetchMock).toHaveBeenCalledTimes(3);
	});

	test('does not retry a non-transient client error', async () => {
		const fetchMock = vi
			.fn()
			.mockResolvedValue(createResponse('Bad Request', 400));
		vi.stubGlobal('fetch', fetchMock);

		await expect(fetchJson('/logs/node.json')).rejects.toEqual({
			status: 400,
			data: 'Request failed'
		});
		expect(fetchMock).toHaveBeenCalledTimes(1);
	});

	test('stops retrying when the request is aborted', async () => {
		const fetchMock = vi
			.fn()
			.mockResolvedValue(createResponse('Not Found', 404));
		vi.stubGlobal('fetch', fetchMock);
		const controller = new AbortController();

		const result = fetchJson('/logs/node.json', controller.signal);
		await Promise.resolve();
		controller.abort();

		await expect(result).rejects.toMatchObject({ name: 'AbortError' });
		expect(fetchMock).toHaveBeenCalledTimes(1);
	});

	test('does not retry a transport failure after the request is aborted', async () => {
		const controller = new AbortController();
		const fetchMock = vi.fn().mockImplementation(() => {
			controller.abort();
			return Promise.reject(new TypeError('Failed to fetch'));
		});
		vi.stubGlobal('fetch', fetchMock);

		await expect(
			fetchJson('/logs/node.json', controller.signal)
		).rejects.toMatchObject({ name: 'AbortError' });
		expect(fetchMock).toHaveBeenCalledTimes(1);
	});
});

const createLogBlocks = (curPage: number, pagesCount: number): RootBlock => ({
	version: 'v1',
	root: [
		{
			type: 'te-log',
			pagination: { cur_page: curPage, pages_count: pagesCount },
			content: []
		}
	]
});

const createApi = (
	queries: Record<string, { originalArgs?: GetLogJsonInputs; data?: RootBlock }>
): BaseQueryApi =>
	({
		getState: () => ({ bublikApi: { queries } })
	} as unknown as BaseQueryApi);

const createLogWithMeta = (meta: Record<string, unknown>): RootBlock =>
	({
		version: 'v1',
		root: [
			{
				type: 'te-log',
				pagination: { cur_page: 1, pages_count: 1 },
				content: [{ type: 'te-log-meta', meta }]
			}
		]
	} as unknown as RootBlock);

const getLogMeta = (log: RootBlock): Record<string, unknown> => {
	const teLog = log.root.find((b) => b.type === 'te-log');
	const logMeta = teLog?.content.find((b) => b.type === 'te-log-meta');

	return (logMeta as { meta: Record<string, unknown> }).meta;
};

describe('addResultDetails', () => {
	test('takes the objective of the result over the one of the log', () => {
		const log = createLogWithMeta({
			objective: 'Ping the peer.Every reply must come back.'
		});
		const objective = 'Ping the peer.\n\nEvery reply must come back.';

		const patched = addResultDetails(log, { objective });

		expect(getLogMeta(patched).objective).toBe(objective);
	});

	test.each([{}, { objective: '' }])(
		'keeps the objective of the log when the result gives %j',
		(result) => {
			const log = createLogWithMeta({ objective: 'Ping the peer.' });

			const patched = addResultDetails(log, result);

			expect(getLogMeta(patched).objective).toBe('Ping the peer.');
		}
	);

	test('takes the verdicts and the artifacts of the result', () => {
		const log = createLogWithMeta({
			verdicts: [{ level: 'ERROR', verdict: 'From the log' }]
		});

		const patched = addResultDetails(log, {
			obtained_result: { result_type: 'FAILED', verdicts: ['No reply'] },
			artifacts: ['ttl=64']
		});

		expect(getLogMeta(patched).verdicts).toEqual([
			{ level: 'RING', verdict: 'No reply' }
		]);
		expect(getLogMeta(patched).artifacts).toEqual([
			{ level: 'RING', artifact: 'ttl=64' }
		]);
	});

	test('keeps the verdicts of the log when the result has none', () => {
		const verdicts = [{ level: 'ERROR', verdict: 'From the log' }];
		const log = createLogWithMeta({ verdicts });

		const patched = addResultDetails(log, {
			obtained_result: { result_type: 'FAILED', verdicts: [] },
			artifacts: []
		});

		expect(getLogMeta(patched).verdicts).toEqual(verdicts);
		expect(getLogMeta(patched).artifacts).toBeUndefined();
	});
});

describe('getLogFetchCredentials', () => {
	test('sends credentials to log servers and Bublik', () => {
		expect(getLogFetchCredentials('/logs/node.json')).toBe('include');
		expect(
			getLogFetchCredentials('https://logs.example/logs/run/json/node_1_0.json')
		).toBe('include');
		expect(
			getLogFetchCredentials(
				'https://bublik.example/api/v2/logs/s3/bucket/run/json/node_1_0.json'
			)
		).toBe('include');
	});

	test('omits credentials for presigned object storage URLs', () => {
		expect(
			getLogFetchCredentials(
				'https://s3.example.com/bucket/run/json/node_1_0.json?X-Amz-Algorithm=AWS4-HMAC-SHA256&X-Amz-Signature=abc'
			)
		).toBe('omit');
		expect(
			getLogFetchCredentials(
				'https://s3.example.com/bucket/node.json?AWSAccessKeyId=a&Signature=b&Expires=1'
			)
		).toBe('omit');
	});

	test('fetchJson uses the matching credentials mode', async () => {
		const fetchMock = vi
			.fn()
			.mockImplementation(async () => createResponse('{"root":[]}'));
		vi.stubGlobal('fetch', fetchMock);

		await fetchJson('https://s3.example.com/b/node.json?X-Amz-Signature=abc');
		await fetchJson('/logs/node.json');

		expect(
			fetchMock.mock.calls.map(([, options]) => options.credentials)
		).toEqual(['omit', 'include']);
	});
});

describe('constructJsonUrl', () => {
	test('it constructs the correct URL without page', () => {
		const inputWithoutPage = { id: '1' };
		const result = constructJsonUrl(inputWithoutPage);
		const expectedUrl = '/api/v2/logs/1/json/';
		expect(result).toBe(expectedUrl);
	});
	test('it constructs the correct URL with page', () => {
		const inputWithPage = { id: '1', page: 2 };
		const result = constructJsonUrl(inputWithPage);
		const expectedUrl = '/api/v2/logs/1/json/?page=2';
		expect(result).toBe(expectedUrl);
	});

	test('it constructs the same URL for null and omitted page', () => {
		const resultWithNullPage = constructJsonUrl({ id: '1', page: null });
		const resultWithoutPage = constructJsonUrl({ id: '1' });

		expect(resultWithNullPage).toBe(resultWithoutPage);
	});

	test('it constructs the all-pages URL for numeric page zero', () => {
		expect(constructJsonUrl({ id: '1', page: 0 })).toBe(
			'/api/v2/logs/1/json/?page=0'
		);
	});
});

describe('normalizeLogJsonInput', () => {
	test('it removes null page from log json query args', () => {
		expect(normalizeLogJsonInput({ id: '1', page: null })).toEqual({ id: '1' });
	});

	test('it preserves actual page values', () => {
		expect(normalizeLogJsonInput({ id: '1', page: 2 })).toEqual({
			id: '1',
			page: 2
		});
	});
});

describe('fixPagesCountForAllView', () => {
	const noFetch = () => Promise.reject(new Error('should not be fetched'));

	test('uses the cached canonical first page count', async () => {
		const allPages = createLogBlocks(0, 0);
		const api = createApi({
			'getLogJson({"id":"1"})': {
				originalArgs: { id: '1' },
				data: createLogBlocks(1, 12)
			}
		});

		const result = await fixPagesCountForAllView(allPages, 1, api, noFetch);

		expect(result.root[0].pagination?.pages_count).toBe(12);
		expect(allPages.root[0].pagination?.pages_count).toBe(0);
	});

	test('fetches the count when no numbered page has landed yet', async () => {
		const allPages = createLogBlocks(0, 0);

		const result = await fixPagesCountForAllView(
			allPages,
			1,
			createApi({}),
			() => Promise.resolve(12)
		);

		expect(result.root[0].pagination?.pages_count).toBe(12);
	});

	test('leaves the blocks alone when the count cannot be told', async () => {
		const allPages = createLogBlocks(0, 0);

		const result = await fixPagesCountForAllView(
			allPages,
			1,
			createApi({}),
			() => Promise.resolve(undefined)
		);

		expect(result.root[0].pagination?.pages_count).toBe(0);
	});

	test('leaves a numbered page alone', async () => {
		const firstPage = createLogBlocks(1, 12);

		const result = await fixPagesCountForAllView(
			firstPage,
			1,
			createApi({}),
			noFetch
		);

		expect(result.root[0].pagination?.pages_count).toBe(12);
	});

	test('does not use another all-pages cache entry', async () => {
		const allPages = createLogBlocks(0, 0);
		const api = createApi({
			'getLogJson({"id":"1","page":"0"})': {
				originalArgs: { id: '1', page: '0' },
				data: createLogBlocks(0, 12)
			}
		});

		const result = await fixPagesCountForAllView(allPages, 1, api, () =>
			Promise.resolve(undefined)
		);

		expect(result.root[0].pagination?.pages_count).toBe(0);
	});
});
