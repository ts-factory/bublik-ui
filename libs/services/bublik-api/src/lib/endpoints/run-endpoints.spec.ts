/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: 2024-2026 OKTET LTD */
import { describe, expect, it } from 'vitest';

import { RESULT_TYPE, RunData } from '@/shared/types';

import { mergeRuns, toResultsFilterParam } from './run-endpoints';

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
});
