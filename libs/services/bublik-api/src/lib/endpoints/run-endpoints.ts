/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: 2021-2023 OKTET Labs Ltd. */
import { EndpointBuilder, QueryReturnValue } from '@reduxjs/toolkit/query';

import {
	RunSourceAPIRResponse,
	RunData,
	RunDataResults,
	ResultTableAPIQueryWithFilter,
	ResultDetailsAPIResponse,
	IssueTrackersResponse,
	RunDetailsAPIResponse,
	CompromisedDeleteResponse,
	CompromisedPostResponse,
	CompromisedBody,
	CreateTestCommentResponse,
	CreateTestCommentParams,
	EditTestCommentParams,
	DeleteTestCommentParams,
	RunAPIResponse,
	RunAPIResponseSchema,
	RunTableAPIResponse,
	MergedRunTableAPIResponse,
	MergedRun,
	RunStats,
	RunSourceAPIRResponseSchema,
	ResultDetailsAPIResponseSchema,
	RESULT_TYPE
} from '@/shared/types';
import { config } from '@/bublik/config';

import { BUBLIK_TAG } from '../types';
import { configDependent } from '../tags';
import { getMinutes, prepareForSend } from '../utils';
import { transformRunTable } from '../transform';
import { API_REDUCER_PATH } from '../constants';
import { BublikBaseQueryFn, withApiV2 } from '../config';
import {
	prepareResultRows,
	withoutPlannedRunNodes
} from './live-log-endpoints';
import { z } from 'zod';

export interface ResultsAndVerdictsForIteration {
	artifacts: Artifact[];
	verdicts: Verdict[];
}

export interface Artifact {
	id: number;
	name: string;
	type: string;
	value: string;
	hash: string;
	comment: string;
}

export interface Verdict {
	id: number;
	name: string;
	type: string;
	value: string;
	hash: string;
	comment: string;
}

/**
 * Result statuses the `/results` endpoint can name in its `results` filter.
 *
 * The backend validates the filter against its status groups and answers 400
 * for anything outside them. UNSPEC is a status a result can carry -- the
 * import schema accepts it -- but no group names it, so asking for it by name
 * throws the whole request away instead of widening it.
 */
const FILTERABLE_RESULT_TYPES: RESULT_TYPE[] = [
	RESULT_TYPE.Passed,
	RESULT_TYPE.Failed,
	RESULT_TYPE.Killed,
	RESULT_TYPE.Cored,
	RESULT_TYPE.Incomplete,
	RESULT_TYPE.Skipped,
	RESULT_TYPE.Faked,
	RESULT_TYPE.Empty
];

/**
 * Turns the statuses a column asks for into the `results` query parameter.
 *
 * A request for every status the endpoint can name is sent without the filter,
 * which is how UNSPEC results reach the table: the endpoint cannot be asked for
 * them, but it returns them when nothing narrows the query. Anything narrower
 * keeps its filter, minus the statuses the endpoint would reject.
 */
export function toResultsFilterParam(results: RESULT_TYPE[]): string {
	const requested = new Set(
		results.filter((result) => FILTERABLE_RESULT_TYPES.includes(result))
	);

	if (requested.size === FILTERABLE_RESULT_TYPES.length) return '';

	return [...requested].join(config.queryDelimiter);
}

export function buildResultsTableParams({
	selector,
	testName,
	results,
	resultProperties
}: {
	selector: ResultTableAPIQueryWithFilter['selectors'][number];
	testName: string;
	results: string;
	resultProperties: string;
}): Record<string, string | number> {
	const params: Record<string, string | number> = {
		parent_id: selector.parentId,
		test_name: testName,
		start_exec_seqno: selector.startExecSeqno
	};

	if (results) params.results = results;
	if (resultProperties) params.result_properties = resultProperties;

	return params;
}

/**
 * Merges the stats trees of runs into one.
 *
 * Nodes of different runs are one node when they are the same test under
 * the same parent and the same one of its nodes there, counted in run
 * order: a package's first `epilogue` merges with its first `epilogue` in
 * every other run, its second with their second. The `exec_seqno` of a node
 * does not tell: it counts everything the run ran before the node, so it
 * differs between runs that ran different tests.
 *
 * @param runs - Top most packages of runs that contain children
 * @returns Array of merged runs with **ONE** root node where stats are merged
 */
export function mergeRuns(runs: Array<[number, RunData]>): Array<MergedRun> {
	// TODO: Add some checks so we compare only runs with same top package?
	const roots = runs.map(([_runId, node]) => node);
	const mergedNodes = createMergedNode(roots);

	return [mergedNodes];

	function createMergedNode(nodes: RunData[]): MergedRun {
		const mergedNode: MergedRun = {
			...nodes[0],
			// The lowest one: it differs between the nodes of one test under a
			// parent, as their row IDs need.
			exec_seqno: Math.min(...nodes.map((node) => node.exec_seqno)),
			result_ids: [],
			parent_ids: [],
			result_selectors: [],
			children: []
		};

		const parentIds = nodes
			.map((node) => node.parent_id)
			.filter((id): id is number => id !== null);

		mergedNode.result_ids = mergeIds(nodes.map((node) => node.result_id));
		mergedNode.parent_ids = mergeIds(parentIds);
		mergedNode.result_selectors = nodes.map((node) => ({
			parentId: node.parent_id ?? node.result_id,
			startExecSeqno: node.exec_seqno
		}));
		mergedNode.stats = mergeStats(nodes.map((node) => node.stats));
		mergedNode.duration = mergeDurations(nodes.map((node) => node.duration));

		mergedNode.children = mergeChildren(nodes);

		return mergedNode;

		/**
		 * The children of the nodes, those that are one node merged. They keep
		 * the order of the first run; a child the runs before did not have
		 * goes right before the next child of its run that they did have, or
		 * last when there is none.
		 */
		function mergeChildren(parents: RunData[]): MergedRun[] {
			const groups = new Map<string, RunData[]>();
			let order: string[] = [];

			for (const parent of parents) {
				const keys = childKeys(parent.children);
				/** The new children, by the child they go before; null is the end. */
				const added = new Map<string | null, string[]>();
				let next: string | null = null;

				for (let index = keys.length - 1; index >= 0; index--) {
					const key = keys[index];
					const group = groups.get(key);

					if (group) {
						group.push(parent.children[index]);
						next = key;
						continue;
					}

					groups.set(key, [parent.children[index]]);
					added.set(next, [key, ...(added.get(next) ?? [])]);
				}

				if (added.size) {
					order = [
						...order.flatMap((key) => [...(added.get(key) ?? []), key]),
						...(added.get(null) ?? [])
					];
				}
			}

			return order.map((key) => createMergedNode(groups.get(key) ?? []));
		}

		/**
		 * What each child merges by: its test and which of that test's nodes it
		 * is. The nodes are counted by their execution numbers, not by their
		 * place among the children: the server orders the children by start
		 * time, which two of them can share.
		 */
		function childKeys(children: RunData[]): string[] {
			const seen = new Map<number, number>();
			const keys = new Map<RunData, string>();
			const inRunOrder = [...children].sort(
				(left, right) => left.exec_seqno - right.exec_seqno
			);

			for (const child of inRunOrder) {
				const nth = seen.get(child.test_id) ?? 0;
				seen.set(child.test_id, nth + 1);
				keys.set(child, `${child.test_id}:${nth}`);
			}

			return children.map((child) => keys.get(child) ?? '');
		}

		function mergeIds(ids: number[]): number[] {
			return [...new Set(ids)];
		}

		/**
		 * Summed like the stats. Null while any of the nodes is unfinished,
		 * absent when the server predates the field.
		 */
		function mergeDurations(
			durations: RunData['duration'][]
		): RunData['duration'] {
			if (durations.every((duration) => duration === undefined)) {
				return undefined;
			}

			const seconds = durations.map((duration) =>
				duration === null ||
				duration === undefined ||
				String(duration).trim() === ''
					? Number.NaN
					: Number(duration)
			);

			return seconds.every(Number.isFinite)
				? seconds.reduce((total, value) => total + value, 0)
				: null;
		}

		function mergeStats(stats: RunStats[]): RunStats {
			const DEFAULT_STATS = {
				abnormal: 0,
				failed: 0,
				passed: 0,
				skipped: 0,
				failed_unexpected: 0,
				passed_unexpected: 0,
				skipped_unexpected: 0
			};

			return stats.reduce<RunStats>(
				(acc, curr) => ({
					abnormal: acc.abnormal + curr.abnormal,
					failed: acc.failed + curr.failed,
					passed: acc.passed + curr.passed,
					skipped: acc.skipped + curr.skipped,
					failed_unexpected: acc.failed_unexpected + curr.failed_unexpected,
					passed_unexpected: acc.passed_unexpected + curr.passed_unexpected,
					skipped_unexpected: acc.skipped_unexpected + curr.skipped_unexpected
				}),
				DEFAULT_STATS
			);
		}
	}
}

const RunStatsParamsSchema = z.object({
	runId: z.string().or(z.number()),
	requirements: z.array(z.string()).optional()
});

type RunStatsParams = z.infer<typeof RunStatsParamsSchema>;

export type RunsStatsByRunIdResponse = {
	runs: Array<{ runId: number; results: RunData[]; defaultColumns?: unknown }>;
};

export const runEndpoints = {
	endpoints: (
		build: EndpointBuilder<BublikBaseQueryFn, BUBLIK_TAG, API_REDUCER_PATH>
	) => ({
		getRunSource: build.query<RunSourceAPIRResponse, string>({
			// `cache: 'no-cache'` here and on the queries below: the server
			// stamps `Cache-Control: max-age=600` on API GETs, so without it a
			// refetch triggered by a config change is answered from the browser
			// cache with the pre-change body.
			query: (runId) => ({
				url: withApiV2(`/runs/${runId}/source`),
				cache: 'no-cache'
			}),
			argSchema: z.string(),
			responseSchema: RunSourceAPIRResponseSchema,
			keepUnusedDataFor: getMinutes(15),
			providesTags: configDependent(BUBLIK_TAG.Run)
		}),
		getRunTableByRunId: build.query<RunTableAPIResponse, RunStatsParams>({
			query: ({ runId, requirements }) => {
				const queryRequirements = requirements?.join(config.queryDelimiter);

				return {
					url: withApiV2(`/runs/${runId}/stats`),
					params: { requirements: queryRequirements },
					cache: 'no-cache'
				};
			},
			keepUnusedDataFor: getMinutes(5),
			argSchema: RunStatsParamsSchema,
			rawResponseSchema: RunAPIResponseSchema,
			transformResponse: transformRunTable,
			providesTags: configDependent({ type: BUBLIK_TAG.Run })
		}),
		getResultsTable: build.query<
			RunDataResults[],
			ResultTableAPIQueryWithFilter
		>({
			async queryFn(query, _queryApi, _extraOptions, fetchWithBQ) {
				try {
					const testName = query.testName;

					const requests = query.selectors.flatMap((selector) =>
						Object.entries(query.requests).map(([_columnId, props]) => {
							const results = toResultsFilterParam(props.results);
							const resultProperties = props.resultProperties.join(
								config.queryDelimiter
							);
							const params = buildResultsTableParams({
								selector,
								testName,
								results,
								resultProperties
							});

							return fetchWithBQ({
								url: withApiV2('/results'),
								params,
								cache: 'no-cache'
							});
						})
					);

					const requestsResults = (await Promise.all(
						requests
					)) as QueryReturnValue<ResultDetailsAPIResponse>[];

					const parsedRequestsResults = requestsResults.map((result) =>
						result.data
							? ResultDetailsAPIResponseSchema.parse({
									...result.data,
									results: prepareResultRows(result.data.results)
							  })
							: null
					);

					const checkedIds = new Set<number>();
					const data = parsedRequestsResults
						.map((result) => result?.results || [])
						.reduce((acc, curr) => [...acc, ...curr], [])
						.filter((item) => {
							const isDuplicate = checkedIds.has(item.result_id);
							checkedIds.add(item.result_id);
							return !isDuplicate;
						})
						// The running iteration last: it is what comes next.
						.sort(
							(a, b) =>
								Number(a.running === true) - Number(b.running === true) ||
								a.iteration_id - b.iteration_id
						);

					return { data };
				} catch (error) {
					return {
						error: {
							originalStatus: 500,
							error: 'Something went wrong',
							status: 'CUSTOM_ERROR'
						}
					};
				}
			},
			providesTags: configDependent(BUBLIK_TAG.Run)
		}),
		getIssueTrackers: build.query<
			IssueTrackersResponse,
			{ projectId?: number }
		>({
			query: ({ projectId }) => ({
				url: withApiV2('/outside_domains/issues'),
				cache: 'no-cache',
				params: { project: projectId }
			}),
			providesTags: configDependent(BUBLIK_TAG.Run)
		}),
		getRunRequirements: build.query<string[], string[] | number[]>({
			queryFn: async (runId, _api, _extraOptions, fetchWithBQ) => {
				const results = (await Promise.all(
					runId.map((id) =>
						fetchWithBQ({
							url: withApiV2(`/runs/${id}/requirements`),
							cache: 'no-cache'
						})
					)
				)) as QueryReturnValue<{ requirements: string[] }, unknown>[];

				return {
					data: Array.from(
						new Set(
							results.flatMap((result) => result.data?.requirements ?? [])
						)
					)
				};
			},
			providesTags: configDependent(BUBLIK_TAG.Run)
		}),
		getRunDetails: build.query<RunDetailsAPIResponse, string | number>({
			query: (runId) => ({
				url: withApiV2(`/runs/${runId}/details`),
				cache: 'reload'
			}),
			argSchema: z.string().or(z.number()),
			providesTags: (_result, _error, runId) =>
				configDependent({ type: BUBLIK_TAG.RunDetails, id: runId })
		}),
		deleteCompromisedStatus: build.mutation<
			CompromisedDeleteResponse,
			string | number
		>({
			query: (runId) => ({
				url: withApiV2(`/runs/${runId}/compromised`),
				method: 'DELETE'
			}),
			invalidatesTags: (_result, _error, runId) => [
				{ type: BUBLIK_TAG.RunDetails, id: runId },
				BUBLIK_TAG.Run,
				BUBLIK_TAG.DashboardData
			]
		}),
		markAsCompromised: build.mutation<CompromisedPostResponse, CompromisedBody>(
			{
				query: (body: CompromisedBody) => ({
					url: withApiV2(`/runs/${body.runId}/compromised`),
					method: 'POST',
					body: prepareForSend(body)
				}),
				invalidatesTags: (_result, _error, { runId }) => [
					{ type: BUBLIK_TAG.RunDetails, id: runId },
					BUBLIK_TAG.Run,
					BUBLIK_TAG.DashboardData
				]
			}
		),
		createTestComment: build.mutation<
			CreateTestCommentResponse,
			CreateTestCommentParams
		>({
			query: (params) => ({
				url: withApiV2(`/tests/${params.testId}/comments`),
				method: 'POST',
				params: { project: params.projectId },
				body: { comment: params.comment }
			}),
			invalidatesTags: [BUBLIK_TAG.Run]
		}),
		editTestComment: build.mutation<
			CreateTestCommentResponse,
			EditTestCommentParams
		>({
			query: (params) => ({
				url: withApiV2(`/tests/${params.testId}/comments/${params.commentId}`),
				method: 'PATCH',
				params: { project: params.projectId },
				body: { comment: params.comment }
			}),
			invalidatesTags: [BUBLIK_TAG.Run]
		}),
		deleteTestComment: build.mutation<
			CreateTestCommentResponse,
			DeleteTestCommentParams
		>({
			query: (params) => ({
				url: withApiV2(`/tests/${params.testId}/comments/${params.commentId}`),
				params: { project: params.projectId },
				method: 'DELETE'
			}),
			invalidatesTags: [BUBLIK_TAG.Run]
		}),
		getMultipleRunsByRunIds: build.query<
			MergedRunTableAPIResponse,
			RunStatsParams[]
		>({
			queryFn: async (params, _api, _extraOptions, fetchWithBQ) => {
				try {
					const queryParams = params.map(({ runId, requirements }) => {
						const queryRequirements = requirements?.join(config.queryDelimiter);
						const params = {} as Record<string, string>;
						if (queryRequirements) params.requirements = queryRequirements;

						return { url: withApiV2(`/runs/${runId}/stats`), params };
					});

					const requests = queryParams.map((queryParam) =>
						fetchWithBQ(queryParam)
					);

					const requestsResults = await Promise.all(
						params.map(async (runId, index) => {
							const result = (await requests[
								index
							]) as QueryReturnValue<RunAPIResponse>;
							const parsed = result.data
								? RunAPIResponseSchema.parse(result.data)
								: null;
							const data = parsed?.results;

							return data
								? {
										// Runs are merged by test and exec seqno, which what a
										// run still going has yet to run does not have.
										entry: [
											Number(runId.runId),
											withoutPlannedRunNodes(data as RunData)
										] as [number, RunData],
										defaultColumns: parsed.default_columns
								  }
								: null;
						})
					);

					const filteredResults = requestsResults.filter(
						(item): item is NonNullable<(typeof requestsResults)[number]> =>
							item !== null
					);

					if (!filteredResults.length) {
						return { data: { results: [] } };
					}

					return {
						data: {
							results: mergeRuns(filteredResults.map((item) => item.entry)),
							defaultColumns: filteredResults[0]?.defaultColumns
						}
					};
				} catch (error) {
					return {
						error: {
							originalStatus: 500,
							error:
								error instanceof Error
									? error.message
									: 'Invalid run stats response',
							status: 'CUSTOM_ERROR'
						}
					};
				}
			},
			argSchema: z.array(RunStatsParamsSchema),
			providesTags: configDependent(BUBLIK_TAG.Run)
		}),
		getRunsStatsByRunIds: build.query<
			RunsStatsByRunIdResponse,
			RunStatsParams[]
		>({
			queryFn: async (params, _api, _extraOptions, fetchWithBQ) => {
				try {
					const requestsResults = await Promise.all(
						params.map(async ({ runId, requirements }) => {
							const queryRequirements = requirements?.join(
								config.queryDelimiter
							);
							const queryParams = {} as Record<string, string>;

							if (queryRequirements)
								queryParams.requirements = queryRequirements;

							const result = (await fetchWithBQ({
								url: withApiV2(`/runs/${runId}/stats`),
								params: queryParams
							})) as QueryReturnValue<RunAPIResponse>;

							const parsed = result.data
								? RunAPIResponseSchema.parse(result.data)
								: null;

							return parsed?.results
								? {
										runId: Number(runId),
										// Compared by test and exec seqno, which what a run
										// still going has yet to run does not have.
										results: [
											withoutPlannedRunNodes(parsed.results as RunData)
										],
										defaultColumns: parsed.default_columns
								  }
								: null;
						})
					);

					return {
						data: {
							runs: requestsResults.filter(
								(item): item is NonNullable<(typeof requestsResults)[number]> =>
									item !== null
							)
						}
					};
				} catch (error) {
					return {
						error: {
							originalStatus: 500,
							error:
								error instanceof Error
									? error.message
									: 'Invalid run stats response',
							status: 'CUSTOM_ERROR'
						}
					};
				}
			},
			argSchema: z.array(RunStatsParamsSchema),
			providesTags: configDependent(BUBLIK_TAG.Run)
		}),
		getResultsAndVerdictsForIteration: build.query<
			ResultsAndVerdictsForIteration,
			string | number
		>({
			query: (iterationId) => ({
				url: withApiV2(`/results/${iterationId}/artifacts_and_verdicts`),
				cache: 'no-cache'
			}),
			providesTags: configDependent(BUBLIK_TAG.Run)
		}),
		getRunComment: build.query({
			query: ({ runId }) => withApiV2(`/runs/${runId}/comment`),
			argSchema: z.object({ runId: z.number() }),
			responseSchema: z.object({ comment: z.string().nullable() }),
			providesTags: [BUBLIK_TAG.RunComment]
		}),
		deleteRunComment: build.mutation({
			query: ({ runId }) => ({
				url: withApiV2(`/runs/${runId}/comment`),
				method: 'DELETE'
			}),
			argSchema: z.object({ runId: z.number() }),
			invalidatesTags: [BUBLIK_TAG.RunComment]
		}),
		createRunComment: build.mutation({
			query: ({ runId, comment }) => ({
				url: withApiV2(`/runs/${runId}/comment`),
				method: 'POST',
				body: { comment }
			}),
			argSchema: z.object({
				runId: z.number(),
				comment: z.string()
			}),
			responseSchema: z.object({
				id: z.number(),
				comment: z.string()
			}),
			invalidatesTags: [BUBLIK_TAG.RunComment]
		}),
		updateRunComment: build.mutation({
			query: ({ runId, comment }) => ({
				url: withApiV2(`/runs/${runId}/comment`),
				method: 'PUT',
				body: { comment: comment }
			}),
			argSchema: z.object({
				runId: z.number(),
				comment: z.string()
			}),
			responseSchema: z.object({
				id: z.number(),
				comment: z.string()
			}),
			invalidatesTags: [BUBLIK_TAG.RunComment]
		})
	})
};
