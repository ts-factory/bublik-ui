/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: 2026 OKTET LTD */
import {
	asSavedPreferences,
	isEmptyPatch,
	PreferencesPatch
} from './user-preferences.patch';

/**
 * Where the browser keeps the preferences. The app always reads them from
 * here; for a signed-in user it is a copy of what the server keeps.
 */
export const USER_PREFERENCES_KEY = 'user-preferences';

/**
 * The email of the user whose preferences the browser holds a copy of.
 * Nothing while they were only ever set signed out.
 */
export const USER_PREFERENCES_OWNER_KEY = 'user-preferences-owner';

/**
 * The changes made in this browser that the server has not saved yet, as one
 * patch. They are part of the preferences the browser holds; kept apart as
 * well, they survive a reload and are put back over the server's copy when it
 * is read, instead of being lost to it.
 */
export const USER_PREFERENCES_UNSENT_KEY = 'user-preferences-unsent';

/** The stable "nothing stored" value: every preference at its default. */
export const NOTHING_STORED: Readonly<Record<string, unknown>> = Object.freeze(
	{}
);

type ChangeListener = (patch: PreferencesPatch) => void;

const changeListeners = new Set<ChangeListener>();

/**
 * Hears each change the user makes to the preferences in this tab, as the
 * patch that was applied to the stored ones. Returns the unsubscribe.
 */
export function onUserPreferencesChange(listener: ChangeListener): () => void {
	changeListeners.add(listener);

	return () => {
		changeListeners.delete(listener);
	};
}

export function notifyUserPreferencesChange(patch: PreferencesPatch): void {
	changeListeners.forEach((listener) => listener(patch));
}

/** What the browser holds under `key` right now, `null` if nothing readable. */
export function readStoredValue(key: string): unknown {
	try {
		const raw = window.localStorage.getItem(key);

		return raw === null ? null : JSON.parse(raw);
	} catch {
		return null;
	}
}

export function readUnsentPreferences(): PreferencesPatch {
	return asSavedPreferences(readStoredValue(USER_PREFERENCES_UNSENT_KEY));
}

export function writeUnsentPreferences(patch: PreferencesPatch): void {
	try {
		if (isEmptyPatch(patch)) {
			window.localStorage.removeItem(USER_PREFERENCES_UNSENT_KEY);
		} else {
			window.localStorage.setItem(
				USER_PREFERENCES_UNSENT_KEY,
				JSON.stringify(patch)
			);
		}
	} catch {
		// Where nothing can be stored the preferences are not kept either
	}
}
