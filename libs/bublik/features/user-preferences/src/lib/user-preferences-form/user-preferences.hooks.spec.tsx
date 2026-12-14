/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: 2026 OKTET LTD */
import { act, cleanup, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { USER_PREFERENCES_DEFAULTS } from './user-preference.types';
import { useUserPreferences } from './user-preferences.hooks';
import { onUserPreferencesChange } from './user-preferences.storage';

function stored(): unknown {
	return JSON.parse(window.localStorage.getItem('user-preferences') ?? 'null');
}

function store(value: unknown) {
	window.localStorage.setItem('user-preferences', JSON.stringify(value));
}

beforeEach(() => window.localStorage.clear());
afterEach(cleanup);

describe('useUserPreferences', () => {
	it('gives the defaults while nothing is stored', () => {
		const { result } = renderHook(() => useUserPreferences());

		expect(result.current.userPreferences).toEqual(USER_PREFERENCES_DEFAULTS);
		expect(stored()).toBeNull();
	});

	it('fills the defaults in around what is stored', () => {
		store({ log: { runsMode: 'log' } });
		const { result } = renderHook(() => useUserPreferences());

		expect(result.current.userPreferences).toEqual({
			...USER_PREFERENCES_DEFAULTS,
			log: { ...USER_PREFERENCES_DEFAULTS.log, runsMode: 'log' }
		});
	});

	it('stores only what a change sets, not the defaults around it', () => {
		const { result } = renderHook(() => useUserPreferences());

		act(() =>
			result.current.setUserPreferences({
				...result.current.userPreferences,
				dashboard: { redNok: true }
			})
		);

		expect(stored()).toEqual({ dashboard: { redNok: true } });
		expect(result.current.userPreferences.dashboard.redNok).toBe(true);
	});

	it('keeps what was stored next to a change', () => {
		// Preferences stored before they were synced had every default in them
		store({
			...USER_PREFERENCES_DEFAULTS,
			runs: { autoApplyBadgeFilters: false }
		});
		const { result } = renderHook(() => useUserPreferences());

		act(() =>
			result.current.setUserPreferences((preferences) => ({
				...preferences,
				history: { defaultMode: 'aggregation' }
			}))
		);

		expect(stored()).toEqual({
			...USER_PREFERENCES_DEFAULTS,
			runs: { autoApplyBadgeFilters: false },
			history: { defaultMode: 'aggregation' }
		});
	});

	it('tells of each change as the difference it makes', () => {
		const heard = vi.fn();
		const unsubscribe = onUserPreferencesChange(heard);
		const { result } = renderHook(() => useUserPreferences());

		act(() =>
			result.current.setUserPreferences({
				...result.current.userPreferences,
				log: { ...result.current.userPreferences.log, preferLegacyLog: true }
			})
		);
		// Setting what is already there is not a change
		act(() =>
			result.current.setUserPreferences(result.current.userPreferences)
		);
		unsubscribe();

		expect(heard.mock.calls).toEqual([[{ log: { preferLegacyLog: true } }]]);
	});

	it('starts from the defaults when what is stored is not preferences', () => {
		store('junk');
		const { result } = renderHook(() => useUserPreferences());

		act(() =>
			result.current.setUserPreferences({
				...result.current.userPreferences,
				dashboard: { redNok: true }
			})
		);

		expect(stored()).toEqual({ dashboard: { redNok: true } });
	});
});
