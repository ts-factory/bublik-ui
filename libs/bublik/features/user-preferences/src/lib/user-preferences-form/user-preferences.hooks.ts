/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: 2024-2026 OKTET LTD */
import { useCallback, useMemo } from 'react';

import { useLocalStorage } from '@/shared/hooks';
import { LogPageMode } from '@/shared/types';

import {
	UserPreferencesSchema,
	UserPreferences
} from './user-preference.types';
import {
	applyPreferencesPatch,
	diffPreferences,
	isEmptyPatch,
	PreferencesPatch
} from './user-preferences.patch';
import {
	NOTHING_STORED,
	notifyUserPreferencesChange,
	USER_PREFERENCES_KEY
} from './user-preferences.storage';

/**
 * The preferences of Settings › Preferences, with the defaults filled in.
 *
 * They are read from the browser, where only the values the user has set are
 * stored, so that a default can still change under the rest. A change is
 * stored as the difference it makes; `UserPreferencesSync` sends the same
 * difference to the server for a signed-in user and brings the server's copy
 * back.
 */
export function useUserPreferences() {
	const [stored, setStored] = useLocalStorage<unknown>(
		USER_PREFERENCES_KEY,
		NOTHING_STORED
	);
	const userPreferences = useMemo(
		() => UserPreferencesSchema.parse(stored),
		[stored]
	);

	const setUserPreferences = useCallback(
		(value: UserPreferences | ((val: UserPreferences) => UserPreferences)) => {
			let patch: PreferencesPatch = {};

			setStored((current: unknown) => {
				const before = UserPreferencesSchema.parse(current);
				const after = UserPreferencesSchema.parse(
					typeof value === 'function' ? value(before) : value
				);

				patch = diffPreferences(before, after);

				return applyPreferencesPatch(current, patch);
			});

			if (!isEmptyPatch(patch)) notifyUserPreferencesChange(patch);
		},
		[setStored]
	);

	return { userPreferences, setUserPreferences };
}

/** The pages whose log links have a layout of their own in the preferences. */
export type LogLinkSource = 'runs' | 'history';

/**
 * The layout an in-app log link is built with, from Settings › Preferences:
 * the one chosen for `source` when the link is on the Runs or History page,
 * the default one anywhere else. Pass it as `mode` to `routes.log`. It is
 * applied when a link is built, never when a log URL is read, so a shared URL
 * keeps its own `mode` and a bare one stays log-only.
 */
export function useDefaultLogMode(source?: LogLinkSource): LogPageMode {
	const { userPreferences } = useUserPreferences();

	if (source === 'runs') return userPreferences.log.runsMode;
	if (source === 'history') return userPreferences.log.historyMode;

	return userPreferences.log.defaultMode;
}
