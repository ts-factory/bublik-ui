/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: 2026 OKTET LTD */
import { act, cleanup, render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { SavedUserPreferences } from '@/shared/types';

import { USER_PREFERENCES_DEFAULTS } from './user-preference.types';
import { useUserPreferences } from './user-preferences.hooks';
import { UserPreferencesSync } from './user-preferences-sync.component';

type Patch = Record<string, unknown>;

/**
 * The server and the API hooks in front of it.
 *
 * - `accounts` is what the server has saved, by the user's email.
 * - `caches` is what the preferences query shows for each user: nothing
 *   while it is still asking, `null` from a server without the endpoint.
 * - `user` is what the `me` query shows (`undefined`: still asking).
 */
const backend = vi.hoisted(() => {
	const listeners = new Set<() => void>();
	const merge = (target: Patch, patch: Patch): Patch => {
		const merged = { ...target };

		for (const [key, value] of Object.entries(patch)) {
			if (value === null) delete merged[key];
			else if (typeof value === 'object' && !Array.isArray(value))
				merged[key] = merge((merged[key] ?? {}) as Patch, value as Patch);
			else merged[key] = value;
		}

		return merged;
	};
	const neverSaved = (): SavedUserPreferences => ({
		project: null,
		ui: {},
		updated_at: null
	});

	const state = {
		version: 0,
		user: undefined as { email: string } | null | undefined,
		accounts: {} as Record<string, SavedUserPreferences>,
		caches: {} as Record<string, SavedUserPreferences | null>,
		/** The preferences cannot be read. */
		queryFailed: false,
		/** Each update is refused with this status. */
		refusing: null as number | string | null,
		/** Set to answer the updates by hand. */
		manual: null as Array<() => void> | null,
		patches: [] as Patch[],
		refetches: 0,
		saves: 0
	};

	const changed = () => {
		state.version += 1;
		listeners.forEach((listener) => listener());
	};

	const read = (email: string) => {
		const account = state.accounts[email] ?? neverSaved();

		// As RTK Query does, an unchanged answer keeps the object it was
		if (JSON.stringify(state.caches[email]) !== JSON.stringify(account)) {
			state.caches[email] = structuredClone(account);
			changed();
		}
	};

	return {
		state,
		read,
		subscribe(listener: () => void) {
			listeners.add(listener);

			return () => listeners.delete(listener);
		},
		set(next: Partial<typeof state>) {
			Object.assign(state, next);
			changed();
		},
		setCache(email: string, cache: SavedUserPreferences) {
			state.caches[email] = cache;
			changed();
		},
		refetch(email: string) {
			state.refetches += 1;

			if (state.queryFailed) return Promise.resolve({ isSuccess: false });

			read(email);

			return Promise.resolve({ isSuccess: true });
		},
		update({ ui }: { ui: Patch }) {
			const email = state.user?.email ?? '';

			state.patches.push(ui);

			/** `null` when the server refuses the update. */
			const answer = (): SavedUserPreferences | null => {
				if (state.refusing !== null) return null;

				state.saves += 1;
				state.accounts[email] = {
					project: null,
					ui: merge((state.accounts[email] ?? neverSaved()).ui, ui),
					updated_at: new Date(
						Date.UTC(2026, 0, 1, 0, 0, state.saves)
					).toISOString()
				};

				return structuredClone(state.accounts[email]);
			};

			const promise = new Promise<SavedUserPreferences>((resolve, reject) => {
				const settle = () => {
					const saved = answer();

					// As RTK Query rejects: with the status of the response
					if (saved) resolve(saved);
					else reject({ status: state.refusing });
				};

				if (state.manual) state.manual.push(settle);
				else settle();
			});

			return { unwrap: () => promise };
		}
	};
});

const toastError = vi.hoisted(() => vi.fn());

vi.mock('@/shared/tailwind-ui', () => ({ toast: { error: toastError } }));

vi.mock('react-redux', () => ({
	useDispatch: () => (action: () => unknown) => action()
}));

vi.mock('@/services/bublik-api', async () => {
	const { useSyncExternalStore } = await import('react');
	const useBackend = () => {
		useSyncExternalStore(backend.subscribe, () => backend.state.version);

		return backend.state;
	};

	return {
		bublikAPI: {
			util: {
				upsertQueryData:
					(_endpoint: string, email: string, data: SavedUserPreferences) =>
					() => {
						backend.setCache(email, data);

						return Promise.resolve();
					}
			}
		},
		isNotAuthenticatedError: (error: { status?: unknown }) =>
			error?.status === 403,
		useMeQuery: () => {
			const state = useBackend();

			return { data: state.user, isLoading: state.user === undefined };
		},
		useGetUserPreferencesQuery: (
			email: string,
			{ skip }: { skip: boolean }
		) => {
			const state = useBackend();

			return {
				currentData: skip ? undefined : state.caches[email],
				isError: !skip && state.queryFailed,
				refetch: () => backend.refetch(email)
			};
		},
		useUpdateUserPreferencesMutation: () => [backend.update]
	};
});

const ALICE = { email: 'alice@example.com' };
const BOB = { email: 'bob@example.com' };

function fromStorage(key: string): unknown {
	return JSON.parse(window.localStorage.getItem(key) ?? 'null');
}

const stored = () => fromStorage('user-preferences');
const owner = () => fromStorage('user-preferences-owner');
const unsent = () => fromStorage('user-preferences-unsent');

function store(value: unknown, by?: string) {
	window.localStorage.setItem('user-preferences', JSON.stringify(value));
	if (by) {
		window.localStorage.setItem('user-preferences-owner', JSON.stringify(by));
	}
}

/** Another tab saved `ui`: the server and the browser have it, this tab was told. */
function saveFromAnotherTab(ui: Patch) {
	act(() => {
		backend.state.accounts[ALICE.email].ui = ui;
		store(ui);
		window.dispatchEvent(
			new StorageEvent('storage', { key: 'user-preferences' })
		);
	});
}

function savedOnServer(ui: Patch): SavedUserPreferences {
	return { project: null, ui, updated_at: '2025-06-01T00:00:00Z' };
}

function onServer(email = ALICE.email): Patch {
	return backend.state.accounts[email]?.ui ?? {};
}

/** The server answers the preferences query of the signed-in user. */
function answerQuery() {
	act(() => backend.read(backend.state.user?.email ?? ''));
}

let preferences: ReturnType<typeof useUserPreferences>;

function Probe() {
	preferences = useUserPreferences();

	return null;
}

function renderSync() {
	return render(
		<>
			<UserPreferencesSync />
			<Probe />
		</>
	);
}

function setRedNok(redNok: boolean) {
	act(() =>
		preferences.setUserPreferences({
			...preferences.userPreferences,
			dashboard: { redNok }
		})
	);
}

function setLegacyLog(preferLegacyLog: boolean) {
	act(() =>
		preferences.setUserPreferences({
			...preferences.userPreferences,
			log: { ...preferences.userPreferences.log, preferLegacyLog }
		})
	);
}

/** Lets the answers to the updates, and what follows them, settle. */
async function settle() {
	for (let turn = 0; turn < 5; turn += 1) {
		await act(async () => {
			await new Promise((resolve) => setTimeout(resolve, 0));
		});
	}
}

/** Answers the update that is on its way; there is only ever one. */
async function answerUpdate() {
	const pending = backend.state.manual ?? [];

	expect(pending).toHaveLength(1);
	await act(async () => pending.splice(0)[0]());
	await settle();
}

beforeEach(() => {
	window.localStorage.clear();
	toastError.mockClear();
	backend.set({
		user: undefined,
		accounts: {},
		caches: {},
		queryFailed: false,
		refusing: null,
		manual: null,
		patches: [],
		refetches: 0,
		saves: 0
	});
});

afterEach(cleanup);

describe('UserPreferencesSync', () => {
	it('leaves the preferences in the browser while signed out', async () => {
		backend.set({ user: null });
		renderSync();

		setRedNok(true);
		await settle();

		expect(stored()).toEqual({ dashboard: { redNok: true } });
		expect(backend.state.patches).toEqual([]);
		expect(owner()).toBeNull();
	});

	it('brings what the server has into the browser', async () => {
		// Stored before the preferences were synced: nothing says it was chosen
		store({
			dashboard: { redNok: true },
			runs: { autoApplyBadgeFilters: false }
		});
		backend.set({
			user: ALICE,
			accounts: { [ALICE.email]: savedOnServer({ log: { runsMode: 'log' } }) }
		});
		renderSync();
		answerQuery();
		await settle();

		expect(stored()).toEqual({ log: { runsMode: 'log' } });
		expect(preferences.userPreferences.log.runsMode).toBe('log');
		expect(preferences.userPreferences.dashboard.redNok).toBe(false);
		expect(owner()).toBe(ALICE.email);
		expect(backend.state.patches).toEqual([]);
	});

	it('takes the preferences of the browser to a server that has none', async () => {
		// As stored before the preferences were synced: every default written out
		store({
			...USER_PREFERENCES_DEFAULTS,
			log: { ...USER_PREFERENCES_DEFAULTS.log, runsMode: 'log' }
		});
		backend.set({ user: ALICE });
		renderSync();
		answerQuery();
		await settle();

		// Only what differs from the defaults is the user's own choice
		expect(backend.state.patches).toEqual([{ log: { runsMode: 'log' } }]);
		expect(onServer()).toEqual({ log: { runsMode: 'log' } });
		expect(stored()).toEqual({ log: { runsMode: 'log' } });
		expect(owner()).toBe(ALICE.email);
		expect(unsent()).toBeNull();
	});

	it('sends nothing when the browser holds only defaults', async () => {
		store(USER_PREFERENCES_DEFAULTS);
		backend.set({ user: ALICE });
		renderSync();
		answerQuery();
		await settle();

		expect(backend.state.patches).toEqual([]);
		expect(stored()).toEqual({});
	});

	it('does not hand the preferences another user left to the next one', async () => {
		store({ dashboard: { redNok: true } }, BOB.email);
		window.localStorage.setItem(
			'user-preferences-unsent',
			JSON.stringify({ dashboard: { redNok: true } })
		);
		backend.set({ user: ALICE });
		renderSync();
		answerQuery();
		await settle();

		expect(backend.state.patches).toEqual([]);
		expect(stored()).toEqual({});
		expect(unsent()).toBeNull();
		expect(owner()).toBe(ALICE.email);
		expect(preferences.userPreferences.dashboard.redNok).toBe(false);
	});

	it('does not take one user for another who signs in over them', async () => {
		backend.set({
			user: ALICE,
			accounts: {
				[ALICE.email]: savedOnServer({ dashboard: { redNok: true } })
			}
		});
		renderSync();
		answerQuery();
		await settle();

		// As the login dialog does: the user changes, the cache is not reset
		act(() => backend.set({ user: BOB }));
		await settle();

		// Bob's preferences are not read yet: Alice's stay hers
		expect(owner()).toBe(ALICE.email);
		expect(backend.state.patches).toEqual([]);

		answerQuery();
		await settle();

		expect(backend.state.patches).toEqual([]);
		expect(onServer(BOB.email)).toEqual({});
		expect(stored()).toEqual({});
		expect(owner()).toBe(BOB.email);
	});

	it('sends a change as the difference it makes', async () => {
		backend.set({
			user: ALICE,
			accounts: { [ALICE.email]: savedOnServer({ log: { runsMode: 'log' } }) }
		});
		renderSync();
		answerQuery();

		setRedNok(true);
		await settle();

		expect(backend.state.patches).toEqual([{ dashboard: { redNok: true } }]);
		expect(stored()).toEqual({
			log: { runsMode: 'log' },
			dashboard: { redNok: true }
		});
		expect(unsent()).toBeNull();
		expect(toastError).not.toHaveBeenCalled();
	});

	it('sends changes one request at a time, in the order they were made', async () => {
		backend.set({
			user: ALICE,
			accounts: { [ALICE.email]: savedOnServer({}) },
			manual: []
		});
		renderSync();
		answerQuery();

		// Faster than the server answers
		setRedNok(true);
		setRedNok(false);
		setLegacyLog(true);

		expect(backend.state.patches).toEqual([{ dashboard: { redNok: true } }]);
		expect(preferences.userPreferences.dashboard.redNok).toBe(false);

		await answerUpdate();

		// What was changed meanwhile goes next, as one request
		expect(backend.state.patches[1]).toEqual({
			dashboard: { redNok: false },
			log: { preferLegacyLog: true }
		});
		// The first answer knows nothing of it, and does not undo it
		expect(preferences.userPreferences.dashboard.redNok).toBe(false);
		expect(preferences.userPreferences.log.preferLegacyLog).toBe(true);

		await answerUpdate();

		expect(backend.state.patches).toHaveLength(2);
		expect(onServer()).toEqual({
			dashboard: { redNok: false },
			log: { preferLegacyLog: true }
		});
		expect(stored()).toEqual(onServer());
		expect(unsent()).toBeNull();
	});

	it('sends nothing more for a change that came back to what is on its way', async () => {
		backend.set({
			user: ALICE,
			accounts: { [ALICE.email]: savedOnServer({}) },
			manual: []
		});
		renderSync();
		answerQuery();

		setRedNok(true);
		setRedNok(false);
		setRedNok(true);
		await answerUpdate();

		expect(backend.state.patches).toEqual([{ dashboard: { redNok: true } }]);
		expect(backend.state.manual).toEqual([]);
		expect(stored()).toEqual({ dashboard: { redNok: true } });
	});

	it('keeps a change the server could not be reached with, and sends it with the next one', async () => {
		backend.set({
			user: ALICE,
			accounts: { [ALICE.email]: savedOnServer({}) },
			refusing: 'FETCH_ERROR'
		});
		renderSync();
		answerQuery();
		// The browser has it; this tab's copy of what the server has does not
		saveFromAnotherTab({ log: { runsMode: 'log' } });

		setRedNok(true);
		await settle();

		expect(toastError).toHaveBeenCalledTimes(1);
		expect(toastError.mock.calls[0][0]).toContain('kept in this browser');
		// Neither the change nor what the other tab saved is undone
		expect(stored()).toEqual({
			log: { runsMode: 'log' },
			dashboard: { redNok: true }
		});
		expect(unsent()).toEqual({ dashboard: { redNok: true } });
		// Not sent again and again
		expect(backend.state.patches).toHaveLength(1);

		backend.set({ refusing: null });
		setLegacyLog(true);
		await settle();

		expect(backend.state.patches[1]).toEqual({
			dashboard: { redNok: true },
			log: { preferLegacyLog: true }
		});
		expect(onServer()).toEqual({
			log: { runsMode: 'log', preferLegacyLog: true },
			dashboard: { redNok: true }
		});
		expect(unsent()).toBeNull();
	});

	it('sends a change that was not saved before a reload after it', async () => {
		backend.set({
			user: ALICE,
			accounts: { [ALICE.email]: savedOnServer({ log: { runsMode: 'log' } }) },
			refusing: 500
		});
		const first = renderSync();
		answerQuery();

		setRedNok(true);
		await settle();
		first.unmount();

		backend.set({ refusing: null, caches: {}, patches: [] });
		renderSync();
		answerQuery();
		await settle();

		expect(backend.state.patches).toEqual([{ dashboard: { redNok: true } }]);
		expect(stored()).toEqual({
			log: { runsMode: 'log' },
			dashboard: { redNok: true }
		});
		expect(unsent()).toBeNull();
	});

	it('keeps a change made while the saved preferences could not be read', async () => {
		store({ log: { runsMode: 'log' } }, ALICE.email);
		backend.set({
			user: ALICE,
			accounts: { [ALICE.email]: savedOnServer({ log: { runsMode: 'log' } }) },
			queryFailed: true
		});
		renderSync();

		setRedNok(true);
		await settle();

		expect(backend.state.patches).toEqual([]);
		expect(unsent()).toEqual({ dashboard: { redNok: true } });
		// There is something to save, so the preferences are asked for again
		expect(backend.state.refetches).toBe(1);

		// On the next load they can be read
		backend.set({ queryFailed: false });
		answerQuery();
		await settle();

		expect(backend.state.patches).toEqual([{ dashboard: { redNok: true } }]);
		expect(stored()).toEqual({
			log: { runsMode: 'log' },
			dashboard: { redNok: true }
		});
	});

	it('keeps a change the user made signed out for when they sign in again', async () => {
		store({ log: { runsMode: 'log' } }, ALICE.email);
		backend.set({
			user: null,
			accounts: { [ALICE.email]: savedOnServer({ log: { runsMode: 'log' } }) }
		});
		renderSync();

		setRedNok(true);
		act(() => backend.set({ user: ALICE }));
		answerQuery();
		await settle();

		expect(backend.state.patches).toEqual([{ dashboard: { redNok: true } }]);
		expect(onServer()).toEqual({
			log: { runsMode: 'log' },
			dashboard: { redNok: true }
		});
		expect(stored()).toEqual(onServer());
	});

	it('gives up a change the server refuses, and shows what the server has', async () => {
		backend.set({
			user: ALICE,
			accounts: { [ALICE.email]: savedOnServer({}) },
			refusing: 400
		});
		renderSync();
		answerQuery();
		saveFromAnotherTab({ log: { runsMode: 'log' } });

		setRedNok(true);
		expect(preferences.userPreferences.dashboard.redNok).toBe(true);
		await settle();

		expect(toastError).toHaveBeenCalledTimes(1);
		expect(unsent()).toBeNull();
		// Read again, not taken from what this tab last saw
		expect(stored()).toEqual({ log: { runsMode: 'log' } });
		expect(preferences.userPreferences.dashboard.redNok).toBe(false);
		expect(backend.state.patches).toEqual([{ dashboard: { redNok: true } }]);
	});

	it('takes a refused change back when the server has nothing new', async () => {
		backend.set({
			user: ALICE,
			accounts: { [ALICE.email]: savedOnServer({ log: { runsMode: 'log' } }) },
			refusing: 400
		});
		renderSync();
		answerQuery();

		setRedNok(true);
		await settle();

		expect(stored()).toEqual({ log: { runsMode: 'log' } });
	});

	it('keeps a change made after the session ran out, without an error', async () => {
		backend.set({
			user: ALICE,
			accounts: { [ALICE.email]: savedOnServer({}) },
			// Not authenticated, and the sign-in it asked for was turned down
			refusing: 403
		});
		renderSync();
		answerQuery();

		setRedNok(true);
		await settle();

		expect(toastError).not.toHaveBeenCalled();
		expect(preferences.userPreferences.dashboard.redNok).toBe(true);
		expect(unsent()).toEqual({ dashboard: { redNok: true } });

		// Signed in again: the change is saved with the next one
		backend.set({ refusing: null });
		setLegacyLog(true);
		await settle();

		expect(onServer()).toEqual({
			dashboard: { redNok: true },
			log: { preferLegacyLog: true }
		});
	});

	it('stays in the browser with a server that keeps no preferences', async () => {
		store({ dashboard: { redNok: true } });
		backend.set({ user: ALICE });
		renderSync();
		// A backend without the endpoint
		act(() => backend.set({ caches: { [ALICE.email]: null } }));

		setLegacyLog(true);
		await settle();

		expect(backend.state.patches).toEqual([]);
		expect(stored()).toEqual({
			dashboard: { redNok: true },
			log: { preferLegacyLog: true }
		});
		expect(toastError).not.toHaveBeenCalled();
	});

	it('keeps a change made before the server answered', async () => {
		backend.set({
			user: ALICE,
			accounts: { [ALICE.email]: savedOnServer({ log: { runsMode: 'log' } }) }
		});
		renderSync();

		setRedNok(true);
		expect(backend.state.patches).toEqual([]);

		answerQuery();
		await settle();

		expect(backend.state.patches).toEqual([{ dashboard: { redNok: true } }]);
		expect(stored()).toEqual({
			log: { runsMode: 'log' },
			dashboard: { redNok: true }
		});
	});
});
