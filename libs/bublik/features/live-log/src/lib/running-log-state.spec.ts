/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: 2026 OKTET LTD */
import { describe, expect, test } from 'vitest';

import {
	getLogTarget,
	getRunningLogView,
	getTreeStatus,
	needsLogPage,
	PAGE_RETRY_MAX_FAILURES,
	pageRetryDelaySeconds
} from './running-log-state';

const noPage = { isLoading: false, hasData: false, error: null };
const tree = 'ready' as const;

describe('the log target', () => {
	test('is the run without a result', () => {
		expect(getLogTarget(null, undefined, new Set())).toBe('run');
	});

	test('is running while the test is, until the tail says it ended', () => {
		const test = { entity: 'test', running: true };

		expect(getLogTarget(3, test, new Set())).toBe('running');
		expect(getLogTarget(3, test, new Set([3]))).toBe('ended');
		expect(getLogTarget(3, { ...test, running: false }, new Set())).toBe(
			'ended'
		);
	});

	test('is unknown until the tree shows the result', () => {
		expect(getLogTarget(3, undefined, new Set())).toBe('unknown');
	});

	test('is a package for packages and sessions, running or not', () => {
		expect(getLogTarget(3, { entity: 'pkg', running: true }, new Set())).toBe(
			'package'
		);
		expect(
			getLogTarget(3, { entity: 'session', running: false }, new Set())
		).toBe('package');
	});
});

describe('the log view of a running run', () => {
	test('waits for the tree before asking for the page of a result it does not show yet', () => {
		const input = {
			isRunning: true,
			hasLiveLogs: true,
			target: 'unknown' as const,
			tree: 'loading' as const,
			page: noPage
		};

		expect(needsLogPage(input, 'unknown')).toBe(false);
		expect(getRunningLogView(input)).toBe('loading');
		expect(needsLogPage({ ...input, isRunning: false }, 'unknown')).toBe(true);
	});

	test('has no log yet of a result the tree read does not show, instead of loading for ever', () => {
		const input = {
			isRunning: true,
			hasLiveLogs: true,
			target: 'unknown' as const,
			page: noPage
		};

		expect(getRunningLogView({ ...input, tree: 'ready' })).toBe('not-yet');
		expect(getRunningLogView({ ...input, tree: 'failed' })).toBe('not-yet');
	});

	test('with live logs, shows the running test live', () => {
		expect(
			getRunningLogView({
				isRunning: true,
				hasLiveLogs: true,
				target: 'running',
				tree,
				page: noPage
			})
		).toBe('live');
	});

	test('with live logs, opens the run and its packages as pages, never following the run', () => {
		for (const target of ['run', 'package'] as const) {
			expect(
				getRunningLogView({
					isRunning: true,
					hasLiveLogs: true,
					target,
					tree,
					page: { ...noPage, hasData: true }
				})
			).toBe('page');
			expect(
				getRunningLogView({
					isRunning: true,
					hasLiveLogs: true,
					target,
					tree,
					page: { ...noPage, error: { status: 503 } }
				})
			).toBe('building');
		}
	});

	test('with live logs, opens a finished test page', () => {
		expect(
			getRunningLogView({
				isRunning: true,
				hasLiveLogs: true,
				target: 'ended',
				tree,
				page: { ...noPage, hasData: true }
			})
		).toBe('page');
	});

	test('with live logs, shows the rows while the page is built', () => {
		expect(
			getRunningLogView({
				isRunning: true,
				hasLiveLogs: true,
				target: 'ended',
				tree,
				page: { ...noPage, error: { status: 503 } }
			})
		).toBe('building');
	});

	test('without live logs, has no log yet unless the page loads', () => {
		expect(
			getRunningLogView({
				isRunning: true,
				hasLiveLogs: false,
				target: 'running',
				tree,
				page: { ...noPage, error: { status: 404 } }
			})
		).toBe('not-yet');
		expect(
			getRunningLogView({
				isRunning: true,
				hasLiveLogs: false,
				target: 'ended',
				tree,
				page: { ...noPage, error: { status: 503 } }
			})
		).toBe('not-yet');
		expect(
			getRunningLogView({
				isRunning: true,
				hasLiveLogs: false,
				target: 'ended',
				tree,
				page: { ...noPage, hasData: true }
			})
		).toBe('page');
	});

	test('of an interrupted run with live logs, opens pages, never live', () => {
		expect(
			getRunningLogView({
				isRunning: false,
				hasLiveLogs: true,
				target: 'run',
				tree,
				page: { ...noPage, hasData: true }
			})
		).toBe('page');
		expect(
			getRunningLogView({
				isRunning: false,
				hasLiveLogs: true,
				target: 'ended',
				tree,
				page: { ...noPage, error: { status: 503 } }
			})
		).toBe('building');
	});

	test('waits for the page while it loads', () => {
		expect(
			getRunningLogView({
				isRunning: true,
				hasLiveLogs: true,
				target: 'ended',
				tree,
				page: { ...noPage, isLoading: true }
			})
		).toBe('loading');
	});
});

describe('the tree status', () => {
	test('is ready once the tree has come, failed when it did not', () => {
		const query = { hasData: false, isError: false, isSuccess: false };

		expect(getTreeStatus(query)).toBe('loading');
		expect(getTreeStatus({ ...query, hasData: true, isSuccess: true })).toBe(
			'ready'
		);
		expect(getTreeStatus({ ...query, isError: true })).toBe('failed');
		// An empty tree.
		expect(getTreeStatus({ ...query, isSuccess: true })).toBe('failed');
	});
});

describe('a page answering 503', () => {
	test('is asked for again when the server says, however often', () => {
		expect(pageRetryDelaySeconds({ status: 503, retryAfter: 2 }, 0)).toBe(2);
		expect(pageRetryDelaySeconds({ status: 503, retryAfter: 2 }, 99)).toBe(2);
	});

	test('whose build failed is asked for less and less often, then left to the reader', () => {
		const failed = { status: 503 };
		const delays = Array.from({ length: PAGE_RETRY_MAX_FAILURES }, (_, i) =>
			pageRetryDelaySeconds(failed, i + 1)
		);

		expect(delays.slice(0, -1)).toEqual([5, 10, 20]);
		expect(delays.at(-1)).toBeNull();
	});
});
