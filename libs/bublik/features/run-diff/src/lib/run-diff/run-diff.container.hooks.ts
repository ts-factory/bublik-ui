/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: 2021-2023 OKTET Labs Ltd. */
import { useMemo } from 'react';

import {
	useGetRunTableByRunIdQuery,
	withoutPlannedRunNodes
} from '@/services/bublik-api';

export interface UseRunDiffStateConfig {
	leftRunId: string;
	rightRunId: string;
}

export const useRunDiffState = (config: UseRunDiffStateConfig) => {
	const { leftRunId, rightRunId } = config;

	const {
		data: leftData,
		isLoading: isLeftLoading,
		error: leftError
	} = useGetRunTableByRunIdQuery({ runId: leftRunId });
	const {
		data: rightData,
		isLoading: isRightLoading,
		error: rightError
	} = useGetRunTableByRunIdQuery({ runId: rightRunId });

	// Matched by test and exec seqno, which what a run still going has yet to
	// run does not have.
	const leftResults = useMemo(
		() => leftData?.results?.map(withoutPlannedRunNodes),
		[leftData]
	);
	const rightResults = useMemo(
		() => rightData?.results?.map(withoutPlannedRunNodes),
		[rightData]
	);

	return {
		leftData: leftResults,
		rightData: rightResults,
		isLoading: isLeftLoading || isRightLoading,
		error: leftError || rightError
	};
};
