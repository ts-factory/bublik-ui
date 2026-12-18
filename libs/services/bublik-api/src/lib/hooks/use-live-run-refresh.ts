/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: 2026 OKTET Ltd. */
import { useEffect } from 'react';
import { useDispatch } from 'react-redux';
import { skipToken } from '@reduxjs/toolkit/query';

import { RUN_STATUS } from '@/shared/types';

import { bublikAPI } from '../bublikAPI';
import { BUBLIK_TAG } from '../types';

/** How often the data of a run that is still going is fetched again */
export const LIVE_RUN_REFRESH_INTERVAL_MS = 30_000;

type Refresher = { users: number; timer: ReturnType<typeof setInterval> };

// One timer per run, however many components ask for it
const refreshers = new Map<string, Refresher>();

/**
 * Keeps the pages of a run that is still going up to date: while the run
 * is reported as running, its details, statistics, results, tree and logs
 * are fetched again every LIVE_RUN_REFRESH_INTERVAL_MS (not while the tab
 * is hidden). Stops by itself once the run is done, since the details are
 * among what is fetched again.
 *
 * @returns whether the run is running
 */
export function useLiveRunRefresh(runId?: string | number | null): boolean {
	const dispatch = useDispatch();
	const { data: details } = bublikAPI.useGetRunDetailsQuery(runId ?? skipToken);
	const isRunning = details?.conclusion === RUN_STATUS.Running;

	useEffect(() => {
		if (runId === null || runId === undefined || !isRunning) return;

		const key = String(runId);
		const refresh = () => {
			if (document.hidden) return;

			dispatch(
				bublikAPI.util.invalidateTags([
					BUBLIK_TAG.LogData,
					BUBLIK_TAG.Run,
					{ type: BUBLIK_TAG.RunDetails, id: runId }
				])
			);
		};

		let refresher = refreshers.get(key);
		if (!refresher) {
			refresher = {
				users: 0,
				timer: setInterval(refresh, LIVE_RUN_REFRESH_INTERVAL_MS)
			};
			refreshers.set(key, refresher);
		}
		refresher.users += 1;
		const mine = refresher;

		return () => {
			mine.users -= 1;
			if (mine.users === 0) {
				clearInterval(mine.timer);
				refreshers.delete(key);
			}
		};
	}, [dispatch, runId, isRunning]);

	return isRunning;
}
