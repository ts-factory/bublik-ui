/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: 2026 OKTET LTD */
import { describe, expect, it } from 'vitest';

import {
	applyPreferencesPatch,
	asSavedPreferences,
	composePreferencesPatches,
	diffPreferences,
	subtractPreferencesPatch
} from './user-preferences.patch';

describe('diffPreferences', () => {
	it('names only the settings that changed', () => {
		const before = {
			log: { runsMode: 'treeAndlog', preferLegacyLog: false },
			dashboard: { redNok: false }
		};
		const after = {
			log: { runsMode: 'log', preferLegacyLog: false },
			dashboard: { redNok: false }
		};

		expect(diffPreferences(before, after)).toEqual({
			log: { runsMode: 'log' }
		});
	});

	it('is empty when nothing changed', () => {
		const preferences = { log: { runsMode: 'log' }, list: [1, 2] };

		expect(diffPreferences(preferences, structuredClone(preferences))).toEqual(
			{}
		);
	});

	it('names a setting that was not there before', () => {
		expect(diffPreferences({}, { dashboard: { redNok: false } })).toEqual({
			dashboard: { redNok: false }
		});
	});

	it('leaves alone what the new preferences do not have', () => {
		expect(diffPreferences({ a: 1, b: { c: 2 } }, { b: {} })).toEqual({});
	});

	it('takes a list as one value', () => {
		expect(diffPreferences({ order: [1, 2] }, { order: [2, 1] })).toEqual({
			order: [2, 1]
		});
	});

	it('reads anything but an object as no preferences', () => {
		expect(diffPreferences('junk', { a: 1 })).toEqual({ a: 1 });
		expect(diffPreferences({ a: 1 }, null)).toEqual({});
	});
});

describe('applyPreferencesPatch', () => {
	it('merges the patch into what is saved', () => {
		const saved = { log: { runsMode: 'log', preferLegacyLog: true } };

		expect(
			applyPreferencesPatch(saved, {
				log: { runsMode: 'treeAndlog' },
				dashboard: { redNok: true }
			})
		).toEqual({
			log: { runsMode: 'treeAndlog', preferLegacyLog: true },
			dashboard: { redNok: true }
		});
		expect(saved).toEqual({ log: { runsMode: 'log', preferLegacyLog: true } });
	});

	it('removes a value on null', () => {
		expect(
			applyPreferencesPatch(
				{ a: 1, b: { c: 2, d: 3 } },
				{ a: null, b: { c: null } }
			)
		).toEqual({ b: { d: 3 } });
	});

	it('replaces a value that is not an object with one', () => {
		expect(applyPreferencesPatch({ a: 1 }, { a: { b: 2 } })).toEqual({
			a: { b: 2 }
		});
	});

	it('applies a difference so that it is gone', () => {
		const before = { log: { runsMode: 'log' }, runs: { auto: true } };
		const after = { log: { runsMode: 'treeAndlog' }, runs: { auto: false } };
		const patched = applyPreferencesPatch(
			before,
			diffPreferences(before, after)
		);

		expect(patched).toEqual(after);
		expect(diffPreferences(patched, after)).toEqual({});
	});
});

describe('asSavedPreferences', () => {
	it('reads anything but an object as nothing saved', () => {
		for (const value of [null, undefined, 'x', 1, [1]]) {
			expect(asSavedPreferences(value)).toEqual({});
		}
	});
});

describe('composePreferencesPatches', () => {
	it('does what the two patches do one after the other', () => {
		const saved = { log: { runsMode: 'log', preferLegacyLog: false } };
		const first = {
			log: { runsMode: 'treeAndlog' },
			dashboard: { redNok: true }
		};
		const second = { log: { runsMode: 'infoAndlog', preferLegacyLog: true } };

		expect(
			applyPreferencesPatch(saved, composePreferencesPatches(first, second))
		).toEqual(
			applyPreferencesPatch(applyPreferencesPatch(saved, first), second)
		);
	});

	it('lets the later patch win', () => {
		expect(
			composePreferencesPatches(
				{ log: { runsMode: 'log' }, a: 1 },
				{ log: { runsMode: 'treeAndlog' }, a: null }
			)
		).toEqual({ log: { runsMode: 'treeAndlog' }, a: null });
	});

	it('leaves both patches untouched', () => {
		const first = { log: { runsMode: 'log' } };
		const second = { log: { preferLegacyLog: true } };

		composePreferencesPatches(first, second);

		expect(first).toEqual({ log: { runsMode: 'log' } });
		expect(second).toEqual({ log: { preferLegacyLog: true } });
	});
});

describe('subtractPreferencesPatch', () => {
	it('leaves nothing of a patch that was sent whole', () => {
		const patch = { log: { runsMode: 'log' }, dashboard: { redNok: true } };

		expect(subtractPreferencesPatch(patch, structuredClone(patch))).toEqual({});
	});

	it('leaves what was not sent and what was changed again', () => {
		expect(
			subtractPreferencesPatch(
				{
					log: { runsMode: 'treeAndlog', preferLegacyLog: true },
					dashboard: { redNok: true },
					runs: { autoApplyBadgeFilters: false }
				},
				{
					log: { runsMode: 'log', preferLegacyLog: true },
					dashboard: { redNok: true }
				}
			)
		).toEqual({
			log: { runsMode: 'treeAndlog' },
			runs: { autoApplyBadgeFilters: false }
		});
	});
});
