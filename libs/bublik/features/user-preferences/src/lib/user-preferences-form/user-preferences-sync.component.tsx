/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: 2026 OKTET LTD */
import { useCallback, useEffect, useRef, useState } from 'react';
import { useDispatch } from 'react-redux';
import type { AnyAction } from '@reduxjs/toolkit';

import {
	bublikAPI,
	isNotAuthenticatedError,
	useGetUserPreferencesQuery,
	useMeQuery,
	useUpdateUserPreferencesMutation
} from '@/services/bublik-api';
import { useLocalStorage } from '@/shared/hooks';
import type { SavedUserPreferences } from '@/shared/types';
import { toast } from '@/shared/tailwind-ui';

import {
	USER_PREFERENCES_DEFAULTS,
	UserPreferencesSchema
} from './user-preference.types';
import {
	applyPreferencesPatch,
	composePreferencesPatches,
	diffPreferences,
	isEmptyPatch,
	SavedPreferences,
	subtractPreferencesPatch
} from './user-preferences.patch';
import {
	NOTHING_STORED,
	onUserPreferencesChange,
	readStoredValue,
	readUnsentPreferences,
	USER_PREFERENCES_KEY,
	USER_PREFERENCES_OWNER_KEY,
	writeUnsentPreferences
} from './user-preferences.storage';

const TOAST_ID = 'user-preferences-sync';

function isSame(a: unknown, b: unknown): boolean {
	return JSON.stringify(a) === JSON.stringify(b);
}

/**
 * Whether the server will not take the change however often it is sent, as
 * opposed to not having been reached or having failed this once.
 */
function isRejection(error: unknown): boolean {
	const status = (error as { status?: unknown } | null)?.status;

	return typeof status === 'number' && status >= 400 && status < 500;
}

/**
 * The preferences the browser holds that differ from the defaults. It is
 * what goes to a server that has nothing saved: preferences stored before
 * they were synced had every default written out next to the user's own
 * choices.
 */
function chosenPreferences(stored: unknown): SavedPreferences {
	return diffPreferences(
		USER_PREFERENCES_DEFAULTS,
		UserPreferencesSchema.parse(stored)
	);
}

/**
 * Keeps the preferences of a signed-in user on the server, so that they
 * follow the user to another browser. Mount it once, inside the store.
 *
 * The app goes on reading the preferences from the browser
 * (`useUserPreferences`), which holds the server's copy with the changes the
 * server has not saved yet on top:
 *
 * - Every change made here is added to the unsent ones, whoever is or is not
 *   signed in and whether or not the server can be reached.
 * - When the saved copy of the signed-in user is read, the browser takes it,
 *   puts the unsent changes back over it and sends them. A server with
 *   nothing saved is sent all the browser holds instead. What another user
 *   left in the browser is dropped.
 * - The unsent changes go one request at a time, so the server applies them
 *   in the order they were made, and a change is forgotten only once the
 *   server has it or refuses it.
 */
function UserPreferencesSync() {
	const dispatch = useDispatch();
	const me = useMeQuery();
	const email = me.data?.email;
	const query = useGetUserPreferencesQuery(email ?? '', { skip: !email });
	// `null` from a server that keeps no preferences: nothing to sync with
	const saved = email ? query.currentData : undefined;
	const [updatePreferences] = useUpdateUserPreferencesMutation();
	const [, setStored] = useLocalStorage<unknown>(
		USER_PREFERENCES_KEY,
		NOTHING_STORED
	);
	const [, setOwner] = useLocalStorage<string | null>(
		USER_PREFERENCES_OWNER_KEY,
		null
	);
	/** Bumped to take the server's copy again when it is read anew, unchanged. */
	const [reread, setReread] = useState(0);
	const isSending = useRef(false);
	/** The answer of the server the browser took last. */
	const taken = useRef<{
		email: string;
		saved: SavedUserPreferences;
		reread: number;
	} | null>(null);
	/** What the callbacks below go by when they run, not when they were made. */
	const now = useRef({ email, saved, query });

	useEffect(() => {
		now.current = { email, saved, query };
	});

	const send = useCallback(
		async function sendUnsent(): Promise<void> {
			const { email: sender, saved: known } = now.current;

			if (isSending.current || !sender || !known) return;
			// Until the saved copy is in the browser, the unsent changes may be
			// what another user left there
			if (readStoredValue(USER_PREFERENCES_OWNER_KEY) !== sender) return;

			const patch = readUnsentPreferences();

			if (isEmptyPatch(patch)) return;

			isSending.current = true;

			try {
				const answer = await updatePreferences({ ui: patch }).unwrap();

				if (now.current.email !== sender) return;

				writeUnsentPreferences(
					subtractPreferencesPatch(readUnsentPreferences(), patch)
				);
				await dispatch(
					bublikAPI.util.upsertQueryData(
						'getUserPreferences',
						sender,
						answer
					) as unknown as AnyAction
				);
			} catch (error) {
				// Signed out meanwhile: the changes wait for the next sign-in
				if (isNotAuthenticatedError(error)) return;

				if (!isRejection(error)) {
					toast.error(
						'Failed to save your preferences. They are kept in this browser and will be saved later.',
						{ id: TOAST_ID }
					);

					return;
				}

				writeUnsentPreferences(
					subtractPreferencesPatch(readUnsentPreferences(), patch)
				);
				toast.error('Failed to save your preferences', { id: TOAST_ID });

				if (now.current.email !== sender) return;

				// Shown as the server has them now, not as this tab last saw them.
				// If they cannot be read either, the next load shows them.
				const read = await Promise.resolve(now.current.query.refetch()).catch(
					() => null
				);

				if (read?.isSuccess) setReread((count) => count + 1);

				return;
			} finally {
				isSending.current = false;
			}

			// What was changed while the request was on its way
			await sendUnsent();
		},
		[dispatch, updatePreferences]
	);

	useEffect(
		() =>
			onUserPreferencesChange((patch) => {
				writeUnsentPreferences(
					composePreferencesPatches(readUnsentPreferences(), patch)
				);

				// A saved copy that could not be read is asked for again now that
				// there is something to save
				if (now.current.email && now.current.query.isError) {
					void now.current.query.refetch();
				}

				void send();
			}),
		[send]
	);

	useEffect(() => {
		if (!email || !saved) return;

		// Once for each answer of the server. Taken again later, a copy this tab
		// read a while ago would undo what another tab has saved since.
		const { current: last } = taken;

		taken.current = { email, saved, reread };

		if (
			last?.email === email &&
			last.saved === saved &&
			last.reread === reread
		) {
			return;
		}

		const owner = readStoredValue(USER_PREFERENCES_OWNER_KEY);
		const isMine = owner === null || owner === email;
		let unsent = isMine ? readUnsentPreferences() : {};
		let next: SavedPreferences;

		if (saved.updated_at === null) {
			next = isMine
				? chosenPreferences(readStoredValue(USER_PREFERENCES_KEY))
				: {};
			unsent = next;
		} else {
			next = applyPreferencesPatch(saved.ui, unsent);
		}

		writeUnsentPreferences(unsent);
		if (!isSame(readStoredValue(USER_PREFERENCES_KEY), next)) setStored(next);
		if (owner !== email) setOwner(email);

		void send();
	}, [email, saved, reread, send, setStored, setOwner]);

	return null;
}

export { UserPreferencesSync };
