/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: 2026 OKTET LTD */
import { describe, expect, it } from 'vitest';

import {
	arePageRunsSelected,
	withRunsDeselected,
	withRunsSelected
} from './select-all-runs.utils';

describe('arePageRunsSelected', () => {
	it('is true when every run on the page is selected', () => {
		expect(arePageRunsSelected(['1', '2'], ['3', '2', '1'])).toBe(true);
	});

	it('is false when only some runs on the page are selected', () => {
		expect(arePageRunsSelected(['1', '2'], ['1', '9'])).toBe(false);
	});

	it('is false for an empty page', () => {
		expect(arePageRunsSelected([], ['1'])).toBe(false);
	});
});

describe('withRunsSelected', () => {
	it('adds the runs after the earlier picks, without repeating any', () => {
		expect(withRunsSelected(['5', '2'], ['1', '2', '3'])).toEqual([
			'5',
			'2',
			'1',
			'3'
		]);
	});
});

describe('withRunsDeselected', () => {
	it('drops the runs and keeps the other picks in order', () => {
		expect(withRunsDeselected(['5', '1', '2', '7'], ['1', '2', '3'])).toEqual([
			'5',
			'7'
		]);
	});
});
