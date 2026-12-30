/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: 2026 OKTET Labs Ltd. */
import { EndpointBuilder } from '@reduxjs/toolkit/query';

import { BublikBaseQueryFn, withApiV2 } from '../config';
import { BUBLIK_TAG } from '../types';
import { API_REDUCER_PATH } from '../constants';

import type { SavedUserPreferences } from '@/shared/types';

const NOT_FOUND = 404;

const isNotFoundError = (error: unknown): boolean =>
	typeof error === 'object' &&
	error !== null &&
	(error as { status?: unknown }).status === NOT_FOUND;

export const userPreferencesUrl = withApiV2('/auth/profile/preferences');

export const userPreferencesEndpoints = {
	endpoints: (
		build: EndpointBuilder<BublikBaseQueryFn, BUBLIK_TAG, API_REDUCER_PATH>
	) => ({
		/**
		 * The preferences the signed-in user keeps on the server, the ones
		 * applied in every project. `null` from a backend that has no such
		 * endpoint yet: the preferences then live in the browser alone.
		 *
		 * The argument is the user's email. The request does not carry it; it
		 * keeps the answer for one user from being shown for the next one, who
		 * may sign in without the cache being reset.
		 */
		getUserPreferences: build.query<SavedUserPreferences | null, string>({
			async queryFn(_arg, _api, _extraOptions, baseQuery) {
				const result = await baseQuery({
					url: userPreferencesUrl,
					cache: 'no-store'
				});

				if (result.error) {
					return isNotFoundError(result.error)
						? { data: null }
						: { error: result.error };
				}

				return { data: result.data as SavedUserPreferences };
			},
			// Asked again for whoever signs in next
			providesTags: [BUBLIK_TAG.User]
		}),
		/**
		 * Changes the saved preferences by a JSON Merge Patch: the server keeps
		 * what `ui` does not name, and a `null` in it removes the value.
		 */
		updateUserPreferences: build.mutation<
			SavedUserPreferences,
			{ ui: Record<string, unknown> }
		>({
			query: (body) => ({ url: userPreferencesUrl, method: 'PATCH', body })
		})
	})
};
