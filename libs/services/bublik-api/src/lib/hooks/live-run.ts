/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: 2026 OKTET LTD */
import { useEffect, useMemo, useRef, useSyncExternalStore } from 'react';
import { useDispatch } from 'react-redux';
import { skipToken } from '@reduxjs/toolkit/query';

import { NodeData, NodeEntity, RUN_STATUS, TreeData } from '@/shared/types';

import {
	bublikAPI,
	useGetRunDetailsQuery,
	useGetTreeByRunIdQuery
} from '../bublikAPI';
import { BUBLIK_TAG } from '../types';
import {
	LIVE_RUN_HAND_OVER_POLL_MS,
	LIVE_RUN_POLL_MS,
	readLiveLogs
} from '../endpoints/live-log-endpoints';

type RunIdArg = string | number | null | undefined;

function subscribeToVisibility(onChange: () => void): () => void {
	document.addEventListener('visibilitychange', onChange);

	return () => document.removeEventListener('visibilitychange', onChange);
}

/**
 * Whether the page is shown: a hidden tab polls nothing. Read from the
 * document itself, as RTK Query's own `focused` is only kept up to date by
 * `setupListeners`, which would also turn on every `refetchOnFocus`.
 */
function useIsDocumentVisible(): boolean {
	return useSyncExternalStore(
		subscribeToVisibility,
		() => !document.hidden,
		() => true
	);
}

/** What the run details say of a run, without subscribing to their changes. */
function useRunFlags(runId: RunIdArg) {
	return useGetRunDetailsQuery(runId ?? skipToken, {
		selectFromResult: ({ data }) => ({
			isRunning: data?.conclusion === RUN_STATUS.Running,
			hasLiveLogs: readLiveLogs(data)
		})
	});
}

/**
 * Polling options for a query of a run's data: refetched every few seconds
 * while the run is RUNNING and the page is shown, not at all otherwise.
 */
function useLiveRunPolling(runId: RunIdArg): { pollingInterval: number } {
	const isVisible = useIsDocumentVisible();
	const { isRunning } = useRunFlags(runId);

	return { pollingInterval: isRunning && isVisible ? LIVE_RUN_POLL_MS : 0 };
}

/**
 * Whether a run is still going, and whether its logs are live: read from
 * Bublik's spool, which gives a log to every finished test and a tail to the
 * running one. A running run without live logs has no log until it ends; an
 * interrupted run keeps its live logs until the spool is deleted.
 *
 * Its subscription to the run details polls while the run is RUNNING, which
 * is what notices the end of the run, and more slowly while its logs are
 * still live after that, which is what notices the final import take over.
 */
function useRunLiveState(runId: RunIdArg) {
	const isVisible = useIsDocumentVisible();
	const flags = useRunFlags(runId);
	const pollingInterval = !isVisible
		? 0
		: flags.isRunning
		? LIVE_RUN_POLL_MS
		: flags.hasLiveLogs
		? LIVE_RUN_HAND_OVER_POLL_MS
		: 0;
	const {
		data: details,
		isLoading,
		error
	} = useGetRunDetailsQuery(runId ?? skipToken, { pollingInterval });

	return {
		details,
		error,
		isRunning: details?.conclusion === RUN_STATUS.Running,
		hasLiveLogs: readLiveLogs(details),
		isResolving: isLoading
	};
}

/**
 * When a run stops being RUNNING, or its logs stop being live, refetch
 * everything shown about it once, so the pages a user has open switch to the
 * final state without a reload: results, the tree, and the log pages, which
 * now come from final storage. Call it once per page.
 */
function useLiveRunHandOver(runId: RunIdArg) {
	const dispatch = useDispatch();
	const { details, isRunning, hasLiveLogs } = useRunLiveState(runId);
	const was = useRef({ isRunning: false, hasLiveLogs: false });

	useEffect(() => {
		if (!details || runId == null) return;

		const ended = was.current.isRunning && !isRunning;
		const handedOver = was.current.hasLiveLogs && !hasLiveLogs;

		if (ended || handedOver) {
			dispatch(
				bublikAPI.util.invalidateTags([
					{ type: BUBLIK_TAG.RunDetails, id: runId },
					BUBLIK_TAG.Run,
					BUBLIK_TAG.LogData
				])
			);
		}

		was.current = { isRunning, hasLiveLogs };
	}, [details, dispatch, hasLiveLogs, isRunning, runId]);
}

type RunningNode = NodeData & {
	/** The package the node belongs to, past the tree's generated suites. */
	packageId: string | null;
};

/** The package a node belongs to; the tree's own suite nodes are skipped. */
function packageOf(tree: TreeData, node: NodeData): string | null {
	let parentId = node.parentId;

	while (parentId && tree[parentId]?.entity === NodeEntity.Suite) {
		parentId = tree[parentId].parentId;
	}

	return parentId ?? null;
}

/**
 * The results of a run that have started and not ended, from its tree, which
 * is refetched while the run is RUNNING. `tests` are the tests running now
 * (one, unless a run executes tests in parallel); `ids` also holds the
 * packages and sessions they run in.
 */
function useRunningResults(runId: RunIdArg) {
	const polling = useLiveRunPolling(runId);
	const { data } = useGetTreeByRunIdQuery(
		runId != null ? String(runId) : skipToken,
		polling
	);

	return useMemo(() => {
		const running = data
			? Object.values(data.tree).filter((node) => node.running)
			: [];
		const tests: RunningNode[] = data
			? running
					.filter((node) => node.entity === NodeEntity.Test)
					.map((node) => ({ ...node, packageId: packageOf(data.tree, node) }))
			: [];

		return { ids: new Set(running.map((node) => node.id)), tests };
	}, [data]);
}

export {
	useIsDocumentVisible,
	useLiveRunHandOver,
	useLiveRunPolling,
	useRunLiveState,
	useRunningResults
};
export type { RunningNode };
