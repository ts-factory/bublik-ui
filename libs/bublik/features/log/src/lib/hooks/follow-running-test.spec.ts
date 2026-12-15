/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: 2026 OKTET LTD */
import { describe, expect, test } from 'vitest';

import { getFollowMove } from './follow-running-test';

describe('getFollowMove', () => {
	test('stays where it is when not following', () => {
		expect(
			getFollowMove({ isFollowing: false, focusId: 5, runningId: '7' })
		).toBeNull();
	});

	test('opens the log of the test running now', () => {
		expect(
			getFollowMove({ isFollowing: true, focusId: 5, runningId: '7' })
		).toBe('7');
	});

	test('opens it from the log of the run, too', () => {
		expect(
			getFollowMove({ isFollowing: true, focusId: null, runningId: '7' })
		).toBe('7');
	});

	test('stays on the running test once its log is shown', () => {
		expect(
			getFollowMove({ isFollowing: true, focusId: 7, runningId: '7' })
		).toBeNull();
	});

	test('keeps the last test between two tests and once the run is over', () => {
		expect(
			getFollowMove({ isFollowing: true, focusId: 7, runningId: undefined })
		).toBeNull();
		expect(
			getFollowMove({ isFollowing: true, focusId: 7, runningId: null })
		).toBeNull();
	});
});
