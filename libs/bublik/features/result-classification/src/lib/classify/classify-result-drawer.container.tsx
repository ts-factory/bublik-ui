/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: 2026 OKTET LTD */
import { useMemo } from 'react';
import { skipToken } from '@reduxjs/toolkit/query';

import { useGetRunDetailsQuery } from '@/services/bublik-api';

import { useClassifyForm } from './classify-form.hooks';
import { ClassifyDrawer } from './classify-drawer.component';
import { useClassify } from './classify.hooks';

export interface ClassifyResultDrawerProps {
	open: boolean;
	onOpenChange: (open: boolean) => void;
	resultId: number;
	/** The result's run: its project is asked for when `projectId` is not known. */
	runId?: number;
	projectId?: number;
	/** See `ClassifyButtonProps.classified`. */
	classified?: boolean;
}

/**
 * The Classify drawer for one result, opened by a trigger the caller draws,
 * as a result table row's hover button does: that button comes and goes with
 * the hover, so the drawer has to live outside it.
 */
export function ClassifyResultDrawer({
	open,
	onOpenChange,
	resultId,
	runId,
	projectId,
	classified = false
}: ClassifyResultDrawerProps) {
	const { data: details } = useGetRunDetailsQuery(
		projectId === undefined && runId !== undefined ? runId : skipToken
	);
	const runs = useMemo(
		() => [{ runId, resultIds: [resultId] }],
		[runId, resultId]
	);
	const resolvedProjectId = projectId ?? details?.project_id;
	const { submit } = useClassify(runs, resolvedProjectId);
	const form = useClassifyForm();

	return (
		<ClassifyDrawer
			open={open}
			onOpenChange={(next) => {
				onOpenChange(next);

				if (!next) form.reset();
			}}
			form={form}
			runs={runs}
			projectId={resolvedProjectId}
			submit={submit}
			classified={classified}
		/>
	);
}
