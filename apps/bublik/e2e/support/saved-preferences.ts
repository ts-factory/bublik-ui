/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: 2026 OKTET LTD */
import type { BrowserContext } from '@playwright/test';

/** `GET` and `PATCH` of the preferences the server keeps for a user. */
const SAVED_PREFERENCES_URL = /\/auth\/profile\/preferences\/(\?.*)?$/;

/**
 * Keeps the preferences of a signed-in context in its own browser. The
 * scenarios share one account, so a preference one of them saved to the
 * server would turn up in the others; answered as by a server that keeps
 * none, the app reads and stores them in the browser alone, where each
 * scenario seeds its own.
 */
async function keepPreferencesInBrowser(
	context: BrowserContext
): Promise<void> {
	await context.route(SAVED_PREFERENCES_URL, (route) =>
		route.fulfill({ status: 404, json: { messages: ['Not found'] } })
	);
}

export { keepPreferencesInBrowser };
