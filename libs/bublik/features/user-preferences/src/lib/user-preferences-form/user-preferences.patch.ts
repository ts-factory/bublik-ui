/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: 2026 OKTET LTD */

/**
 * A change to the saved preferences, as a JSON Merge Patch (RFC 7386): it
 * names only what changes, its objects are merged into the saved ones and a
 * `null` removes a value.
 */
export type PreferencesPatch = { [key: string]: unknown };

/** What is saved: only the values that were set, so defaults show through. */
export type SavedPreferences = { [key: string]: unknown };

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isSameValue(a: unknown, b: unknown): boolean {
	return a === b || JSON.stringify(a) === JSON.stringify(b);
}

/** Whatever was stored, as preferences: anything but an object is none. */
export function asSavedPreferences(value: unknown): SavedPreferences {
	return isRecord(value) ? value : {};
}

export function isEmptyPatch(patch: PreferencesPatch): boolean {
	return Object.keys(patch).length === 0;
}

/**
 * The patch that turns `before` into `after`: the values of `after` that
 * differ, down to single settings. A value missing from `after` is left
 * alone, not removed.
 */
export function diffPreferences(
	before: unknown,
	after: unknown
): PreferencesPatch {
	if (!isRecord(after)) return {};

	const base = asSavedPreferences(before);
	const patch: PreferencesPatch = {};

	for (const [key, value] of Object.entries(after)) {
		if (isRecord(value)) {
			const nested = diffPreferences(base[key], value);

			if (!isEmptyPatch(nested)) patch[key] = nested;
		} else if (value !== undefined && !isSameValue(base[key], value)) {
			patch[key] = value;
		}
	}

	return patch;
}

/** Applies a patch as the server does, leaving `target` untouched. */
export function applyPreferencesPatch(
	target: unknown,
	patch: PreferencesPatch
): SavedPreferences {
	const merged: SavedPreferences = { ...asSavedPreferences(target) };

	for (const [key, value] of Object.entries(patch)) {
		if (value === null) {
			delete merged[key];
		} else if (isRecord(value)) {
			merged[key] = applyPreferencesPatch(merged[key], value);
		} else {
			merged[key] = value;
		}
	}

	return merged;
}

/**
 * One patch that does what `first` and then `second` do. The app's own
 * changes only set values; a removal followed by a change under the same key
 * is not told apart from the change alone.
 */
export function composePreferencesPatches(
	first: PreferencesPatch,
	second: PreferencesPatch
): PreferencesPatch {
	const composed: PreferencesPatch = { ...first };

	for (const [key, value] of Object.entries(second)) {
		const earlier = composed[key];

		composed[key] =
			isRecord(value) && isRecord(earlier)
				? composePreferencesPatches(earlier, value)
				: value;
	}

	return composed;
}

/**
 * What is left of `patch` once `sent` has been saved: the changes `sent` did
 * not carry, and the ones that were changed again since.
 */
export function subtractPreferencesPatch(
	patch: PreferencesPatch,
	sent: PreferencesPatch
): PreferencesPatch {
	const left: PreferencesPatch = {};

	for (const [key, value] of Object.entries(patch)) {
		const sentValue = sent[key];

		if (!(key in sent)) {
			left[key] = value;
		} else if (isRecord(value) && isRecord(sentValue)) {
			const nested = subtractPreferencesPatch(value, sentValue);

			if (!isEmptyPatch(nested)) left[key] = nested;
		} else if (!isSameValue(value, sentValue)) {
			left[key] = value;
		}
	}

	return left;
}
