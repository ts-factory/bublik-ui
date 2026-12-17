/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: 2026 OKTET LTD */

/**
 * Every experimental feature a user can switch on from Settings → Beta.
 *
 * A flag is off until the user turns it on. Adding an entry here is all it
 * takes to get a switch in the Beta tab; gate the feature with
 * `useFeatureFlag(id)` or `<FeatureGate flag={id}>`. Remove the entry once
 * the feature ships for everyone; a stale stored value is ignored.
 */
export const FEATURE_FLAGS = [
	{
		id: 'dashboard-notes-button',
		name: 'Dashboard Notes as Buttons',
		isNew: true,
		description:
			"Show the dashboard's Notes column as a button that opens the run comment in a popover, instead of the comment's first line."
	},
	{
		id: 'runs-important-tags-in-tags',
		name: 'Runs: Important Tags Inside Tags',
		isNew: true,
		description:
			'Drop the Important Tags column from the runs list and show those tags first in the Tags column, highlighted, leaving more room for the rest.'
	}
] as const satisfies readonly FeatureFlagDefinition[];

export interface FeatureFlagDefinition {
	id: string;
	name: string;
	description: string;
	/**
	 * Added recently: the account menu's Beta flyout tags it NEW until the
	 * user has seen it there, or switched it.
	 */
	isNew?: boolean;
}

export type FeatureFlagId = (typeof FEATURE_FLAGS)[number]['id'];

export type FeatureFlagsState = Partial<Record<FeatureFlagId, boolean>>;

export const FEATURE_FLAGS_STORAGE_KEY = 'feature-flags';

/** The flags whose NEW tag the user has already seen. */
export const FEATURE_FLAGS_SEEN_STORAGE_KEY = 'feature-flags-seen';

export const isFeatureFlagId = (value: unknown): value is FeatureFlagId =>
	FEATURE_FLAGS.some((flag) => flag.id === value);
