/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: 2024-2026 OKTET LTD */
import { describe, expect, it } from 'vitest';

import { RESULT_TYPE, RunData } from '@/shared/types';

import {
	buildResultsTableParams,
	mergeRuns,
	toResultsFilterParam
} from './run-endpoints';

const EVERY_FILTERABLE_STATUS = [
	RESULT_TYPE.Passed,
	RESULT_TYPE.Failed,
	RESULT_TYPE.Killed,
	RESULT_TYPE.Cored,
	RESULT_TYPE.Incomplete,
	RESULT_TYPE.Skipped,
	RESULT_TYPE.Faked,
	RESULT_TYPE.Empty
];

describe('toResultsFilterParam', () => {
	it('keeps a narrow status filter as it is', () => {
		expect(
			toResultsFilterParam([
				RESULT_TYPE.Failed,
				RESULT_TYPE.Killed,
				RESULT_TYPE.Cored
			])
		).toBe('FAILED;KILLED;CORED');
	});

	it('drops UNSPEC, which the endpoint rejects by name', () => {
		expect(
			toResultsFilterParam([RESULT_TYPE.Skipped, RESULT_TYPE.Unspec])
		).toBe('SKIPPED');
	});

	it('sends no filter when every nameable status is asked for', () => {
		expect(toResultsFilterParam(EVERY_FILTERABLE_STATUS)).toBe('');
	});

	// The totals ask for UNSPEC too, and so do the run URLs shared before this
	// was fixed; an unfiltered request is what brings those results back.
	it('sends no filter when UNSPEC is asked for alongside them', () => {
		expect(
			toResultsFilterParam([...EVERY_FILTERABLE_STATUS, RESULT_TYPE.Unspec])
		).toBe('');
	});

	it('sends no filter when nothing is asked for', () => {
		expect(toResultsFilterParam([])).toBe('');
	});
});

describe('buildResultsTableParams', () => {
	const request = {
		selector: { parentId: 7, startExecSeqno: 3 },
		testName: 'ping',
		results: '',
		resultProperties: ''
	};

	it('asks for the untriaged results only when told to', () => {
		expect(buildResultsTableParams(request)).not.toHaveProperty('untriaged');
		expect(buildResultsTableParams({ ...request, untriaged: true })).toEqual({
			parent_id: 7,
			test_name: 'ping',
			start_exec_seqno: 3,
			untriaged: 'true'
		});
	});
});

describe('mergeRuns', () => {
	function root(duration: RunData['duration']): RunData {
		return {
			result_id: 1,
			test_id: 1,
			exec_seqno: 0,
			parent_id: null,
			duration,
			children: [],
			stats: {
				abnormal: 0,
				failed: 0,
				passed: 0,
				skipped: 0,
				failed_unexpected: 0,
				passed_unexpected: 0,
				skipped_unexpected: 0
			}
		} as unknown as RunData;
	}

	it('sums the durations of the merged nodes', () => {
		const [merged] = mergeRuns([
			[1, root('10.5')],
			[2, root(4)]
		]);

		expect(merged.duration).toBe(14.5);
	});

	it('has no duration while a merged node is unfinished', () => {
		const [merged] = mergeRuns([
			[1, root('10.5')],
			[2, root(null)]
		]);

		expect(merged.duration).toBeNull();
	});

	it('leaves the duration out when the server does not send it', () => {
		const [merged] = mergeRuns([
			[1, root(undefined)],
			[2, root(undefined)]
		]);

		expect(merged.duration).toBeUndefined();
	});

	function withUntriaged(untriaged: number | undefined): RunData {
		const tree = root(undefined);

		return { ...tree, stats: { ...tree.stats, untriaged } };
	}

	it('sums the untriaged results of the merged nodes', () => {
		const [merged] = mergeRuns([
			[1, withUntriaged(2)],
			[2, withUntriaged(3)]
		]);

		expect(merged.stats.untriaged).toBe(5);
	});

	it('leaves the untriaged count out when a server does not send it', () => {
		const [merged] = mergeRuns([
			[1, withUntriaged(2)],
			[2, withUntriaged(undefined)]
		]);

		expect(merged.stats.untriaged).toBeUndefined();
	});

	const TEST_IDS: Record<string, number> = {
		prologue: 2,
		basic: 3,
		perf: 4,
		epilogue: 5,
		reset: 6
	};
	let nextResultId = 100;

	/** A run: its root with these children, numbered in the order they ran. */
	function run(...children: Array<[name: string, tests: number]>): RunData {
		const tree = root(undefined);
		let execSeqno = 1;

		tree.result_id = nextResultId++;
		tree.children = children.map(([name, tests]) => {
			const child = {
				...root(undefined),
				result_id: nextResultId++,
				test_id: TEST_IDS[name],
				test_name: name,
				exec_seqno: execSeqno,
				parent_id: tree.result_id,
				stats: { ...tree.stats, passed: tests }
			} as RunData;

			// What ran in a package takes numbers too.
			execSeqno += tests;

			return child;
		});

		return tree;
	}

	function rows(merged: { children: Array<unknown> }): Array<[string, number]> {
		return (merged.children as Array<RunData>).map((child) => [
			child.test_name,
			child.stats.passed
		]);
	}

	// Runs of the same tests have the same execution numbers, which the
	// nodes were merged by before: for them nothing changes.
	it('merges runs of the same tests as their execution numbers do', () => {
		const shape: Array<[string, number]> = [
			['prologue', 1],
			['basic', 4],
			['reset', 1],
			['perf', 2],
			['reset', 1],
			['epilogue', 1]
		];
		const first = run(...shape);
		const second = run(...shape);
		const [merged] = mergeRuns([
			[1, first],
			[2, second]
		]);

		expect(
			merged.children.map((child) => [
				child.test_name,
				child.exec_seqno,
				child.result_ids,
				child.result_selectors
			])
		).toEqual(
			first.children.map((child, index) => [
				child.test_name,
				child.exec_seqno,
				[child.result_id, second.children[index].result_id],
				[first, second].map((tree) => ({
					parentId: tree.result_id,
					startExecSeqno: child.exec_seqno
				}))
			])
		);
	});

	it('merges a test the runs ran at different places of their order', () => {
		const [merged] = mergeRuns([
			[1, run(['prologue', 1], ['basic', 4], ['epilogue', 1])],
			[2, run(['prologue', 1], ['basic', 18], ['epilogue', 1])],
			[3, run(['prologue', 1], ['perf', 4], ['epilogue', 1])]
		]);

		expect(rows(merged)).toEqual([
			['prologue', 3],
			['basic', 22],
			['perf', 4],
			['epilogue', 3]
		]);
	});

	it('asks for the results of each merged node by its own place', () => {
		const first = run(['prologue', 1], ['basic', 4], ['epilogue', 1]);
		const second = run(['prologue', 1], ['basic', 18], ['epilogue', 1]);
		const [merged] = mergeRuns([
			[1, first],
			[2, second]
		]);

		expect(merged.children[2].result_selectors).toEqual([
			{ parentId: first.result_id, startExecSeqno: 6 },
			{ parentId: second.result_id, startExecSeqno: 20 }
		]);
		expect(merged.children[2].result_ids).toEqual([
			first.children[2].result_id,
			second.children[2].result_id
		]);
	});

	it('merges the nodes of one test under a parent each with its own', () => {
		const [merged] = mergeRuns([
			[1, run(['reset', 1], ['basic', 4], ['reset', 1], ['perf', 2])],
			[2, run(['reset', 1], ['basic', 9], ['reset', 1], ['perf', 2])]
		]);

		expect(rows(merged)).toEqual([
			['reset', 2],
			['basic', 13],
			['reset', 2],
			['perf', 4]
		]);
	});

	it('puts what only a later run has before what that run ran next', () => {
		const [merged] = mergeRuns([
			[1, run(['prologue', 1], ['epilogue', 1])],
			[2, run(['prologue', 1], ['basic', 4], ['perf', 2], ['epilogue', 1])],
			[3, run(['epilogue', 1], ['reset', 1])]
		]);

		expect(rows(merged)).toEqual([
			['prologue', 2],
			['basic', 4],
			['perf', 2],
			['epilogue', 3],
			['reset', 1]
		]);
	});

	// The row IDs of the run table are made of them.
	it('numbers the nodes of one test under a parent differently', () => {
		const [merged] = mergeRuns([
			[1, run(['basic', 4], ['reset', 1])],
			[2, run(['reset', 1], ['basic', 3], ['reset', 1])]
		]);

		expect(rows(merged)).toEqual([
			['basic', 7],
			['reset', 2],
			['reset', 1]
		]);
		expect(merged.children.map((child) => child.exec_seqno)).toEqual([1, 1, 5]);
	});

	// The server orders the children by start time, which two can share.
	it('counts the nodes of one test by their execution numbers', () => {
		const first = run(['reset', 1], ['basic', 4], ['reset', 2]);
		const second = run(['reset', 1], ['basic', 4], ['reset', 2]);

		second.children.reverse();

		const [merged] = mergeRuns([
			[1, first],
			[2, second]
		]);

		expect(rows(merged)).toEqual([
			['reset', 2],
			['basic', 8],
			['reset', 4]
		]);
		expect(merged.children.map((child) => child.exec_seqno)).toEqual([1, 2, 6]);
	});
});
