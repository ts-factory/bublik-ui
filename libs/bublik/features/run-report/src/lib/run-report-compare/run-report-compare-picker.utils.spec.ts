/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: 2026 OKTET LTD */
import { describe, expect, it } from 'vitest';

import { RUN_STATUS, type RunsData } from '@/shared/types';

import {
	formatRunDuration,
	getCardColumns,
	getPickerWidth,
	getStartedRelative,
	getSuggestedRun,
	getTypedRun,
	getTypedRunStatus,
	isPickerLink,
	isShortLink,
	matchesPickerQuery,
	PickerCurrentRun,
	toPickerRun
} from './run-report-compare-picker.utils';

function makeRun(id: number, start: string, tags: string[]): RunsData {
	return {
		id,
		start,
		finish: start,
		important_tags: tags,
		relevant_tags: [],
		metadata: [],
		stats: {
			tests_total: 0,
			tests_total_nok: 0,
			tests_total_nok_percent: 0,
			tests_total_ok: 0,
			tests_total_ok_percent: 0,
			tests_total_plan_percent: 0
		},
		status: '',
		status_by_nok: '',
		conclusion: RUN_STATUS.Ok
	};
}

const current: PickerCurrentRun = {
	id: 30,
	start: '2026-04-24T12:00:00Z',
	tags: ['nic=e810', 'kernel=6.8', 'mode=perf']
};

describe('toPickerRun', () => {
	it('keeps the tags the open run does not have', () => {
		const run = makeRun(20, '2026-04-23T12:00:00Z', [
			'nic=e810',
			'kernel=6.6',
			'mode=perf'
		]);

		expect(toPickerRun(run, current)).toMatchObject({
			differingTags: ['kernel=6.6'],
			sharedTagCount: 2,
			startedRelative: '1 day before'
		});
	});
});

describe('getCardColumns', () => {
	it('takes the widest number of the listed runs', () => {
		const short = makeRun(280, '2026-04-23T12:00:00Z', []);
		const long = makeRun(12247, '2026-04-24T12:00:00Z', []);
		long.stats = {
			...long.stats,
			tests_total: 5491,
			tests_total_ok: 987,
			tests_total_nok: 4504
		};

		expect(
			getCardColumns([short, long].map((run) => toPickerRun(run, current)))
		).toEqual({ idDigits: 5, totalDigits: 4, okDigits: 3, nokDigits: 4 });
		expect(getCardColumns([])).toEqual({
			idDigits: 1,
			totalDigits: 1,
			okDigits: 1,
			nokDigits: 1
		});
	});
});

describe('getPickerWidth', () => {
	const columns = { idDigits: 5, totalDigits: 4, okDigits: 4, nokDigits: 4 };

	it('keeps the usual width for the counts that fit a card', () => {
		expect(getPickerWidth(columns)).toBe('26rem');
		expect(getPickerWidth({ ...columns, totalDigits: 6 })).toBe('26rem');
	});

	it('grows by the digits the counts of a large suite add', () => {
		expect(
			getPickerWidth({ ...columns, totalDigits: 6, okDigits: 6, nokDigits: 6 })
		).toBe('27.8rem');
	});
});

describe('getStartedRelative', () => {
	it('says whether the run started before or after the open one', () => {
		expect(getStartedRelative('2026-04-24T11:58:00Z', current.start)).toBe(
			'2 minutes before'
		);
		expect(getStartedRelative('2026-04-24T15:00:00Z', current.start)).toBe(
			'3 hours after'
		);
		expect(getStartedRelative(current.start, current.start)).toBe(
			'at the same time'
		);
		expect(getStartedRelative('not a date', current.start)).toBe('');
	});
});

describe('formatRunDuration', () => {
	it('is as short as the runs progress view', () => {
		expect(
			formatRunDuration('2026-04-24T12:00:00Z', '2026-04-24T13:05:09Z')
		).toBe('1h 05m');
		expect(
			formatRunDuration('2026-04-24T12:00:00Z', '2026-04-24T12:03:07Z')
		).toBe('3m 07s');
		expect(
			formatRunDuration('2026-04-24T12:00:00Z', '2026-04-24T12:00:42Z')
		).toBe('42s');
		expect(formatRunDuration('2026-04-24T12:00:00Z', '')).toBe('');
	});
});

describe('getSuggestedRun', () => {
	it('picks the latest earlier run sharing the most tags', () => {
		const runs = [
			makeRun(29, '2026-04-24T11:00:00Z', ['nic=x710', 'mode=perf']),
			makeRun(28, '2026-04-24T10:00:00Z', ['nic=e810', 'kernel=6.8']),
			makeRun(27, '2026-04-24T09:00:00Z', ['nic=e810', 'kernel=6.8']),
			// Shares every tag but ran after the open run.
			makeRun(31, '2026-04-24T13:00:00Z', current.tags)
		].map((run) => toPickerRun(run, current));

		expect(getSuggestedRun(runs, current)?.run.id).toBe(28);
	});

	it('suggests nothing when no run started before the open one', () => {
		const runs = [makeRun(31, '2026-04-24T13:00:00Z', current.tags)].map(
			(run) => toPickerRun(run, current)
		);

		expect(getSuggestedRun(runs, current)).toBeUndefined();
	});
});

describe('matchesPickerQuery', () => {
	const item = toPickerRun(
		makeRun(2800, '2026-04-23T09:03:58Z', ['nic=e810', 'mix=healthy']),
		current
	);

	it('matches the ID, a tag or the date, every word of the search', () => {
		expect(matchesPickerQuery(item, '')).toBe(true);
		expect(matchesPickerQuery(item, '280')).toBe(true);
		expect(matchesPickerQuery(item, 'HEALTHY')).toBe(true);
		expect(matchesPickerQuery(item, '2026-04-23 e810')).toBe(true);
		expect(matchesPickerQuery(item, 'e810 x710')).toBe(false);
	});
});

describe('getTypedRun', () => {
	it('reads a typed run ID', () => {
		expect(getTypedRun(' 2800 ')).toEqual({ runId: 2800, isLink: false });
		expect(getTypedRun('#2800')).toEqual({ runId: 2800, isLink: false });
		expect(getTypedRun('0')).toBeUndefined();
		expect(getTypedRun('28a')).toBeUndefined();
		expect(getTypedRun('mix=healthy')).toBeUndefined();
	});

	it('reads the run of a pasted run, report or log link', () => {
		const linked = { runId: 12247, isLink: true };

		expect(
			getTypedRun('https://bublik.example/v2/runs/12247/report/?config=11')
		).toEqual(linked);
		expect(
			getTypedRun(
				' http://localhost:4317/v2/runs/12247/report?config=11&base=2800 '
			)
		).toEqual(linked);
		expect(getTypedRun('/v2/runs/12247')).toEqual(linked);
		expect(getTypedRun('runs/12247#details')).toEqual(linked);
		expect(
			getTypedRun('https://bublik.example/v2/log/12247?mode=tree')
		).toEqual(linked);
	});

	it('reads no run from a link that has none', () => {
		expect(getTypedRun('https://bublik.example/v2/runs')).toBeUndefined();
		expect(
			getTypedRun('https://bublik.example/v2/history?runs=12')
		).toBeUndefined();
		expect(
			getTypedRun('https://bublik.example/short/runs/aGVsbG8')
		).toBeUndefined();
	});
});

describe('isPickerLink', () => {
	it('tells a pasted link from a search', () => {
		expect(isPickerLink('https://bublik.example/v2/dashboard')).toBe(true);
		expect(isPickerLink('/v2/runs/12247')).toBe(true);
		expect(isPickerLink('2800')).toBe(false);
		expect(isPickerLink('mix=healthy e810')).toBe(false);
	});
});

describe('isShortLink', () => {
	it('knows the links of "Copy short URL"', () => {
		expect(isShortLink('https://bublik.example/short/runs/aGVsbG8')).toBe(true);
		expect(
			isShortLink('https://bublik.example/my-project/short/runs/aGVsbG8')
		).toBe(true);
		expect(isShortLink('https://bublik.example/v2/runs/12247/report/')).toBe(
			false
		);
		expect(isShortLink('2800')).toBe(false);
	});
});

describe('getTypedRunStatus', () => {
	const check = {
		runId: 2800,
		currentRunId: current.id,
		configId: 11,
		isChecking: false,
		isMissing: false
	};

	it('is comparable when the run has the open report', () => {
		expect(getTypedRunStatus({ ...check, runConfigIds: [7, 11] })).toBe(
			'comparable'
		);
	});

	it('is not comparable when the run has other reports or none', () => {
		expect(getTypedRunStatus({ ...check, runConfigIds: [7] })).toBe(
			'no-report'
		);
		expect(getTypedRunStatus({ ...check, runConfigIds: [] })).toBe('no-report');
	});

	it('says when the run is the open one, still checked or not there', () => {
		expect(
			getTypedRunStatus({ ...check, runId: current.id, runConfigIds: [11] })
		).toBe('current');
		expect(getTypedRunStatus({ ...check, isChecking: true })).toBe('checking');
		expect(getTypedRunStatus({ ...check, isMissing: true })).toBe('missing');
	});

	it('leaves it to the comparison when the check itself failed', () => {
		expect(getTypedRunStatus(check)).toBe('comparable');
	});
});
