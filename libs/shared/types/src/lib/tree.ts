/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: 2021-2023 OKTET Labs Ltd. */
/**
|--------------------------------------------------
| DATA TYPES
|--------------------------------------------------
*/

/** Node entity, please be aware that suite is generated only on frontend */
export const enum NodeEntity {
	Package = 'pkg',
	Session = 'session',
	Test = 'test',
	Suite = 'suite'
}

/** Suite is used on frontend */
export type NodeEntityValue = 'pkg' | 'session' | 'test' | 'suite';

export interface NodeData {
	/** None on a planned node, which has not started. */
	start?: string | null;
	id: string;
	name: string;
	entity: NodeEntity | NodeEntityValue;
	has_error: boolean;
	children: string[];
	errorCount?: number;
	skipped?: boolean;
	parentId: string | null;
	path?: string | null;
	/** Started and not ended: the node of a run that is still going. */
	running?: boolean;
	/**
	 * In the execution plan of a run that is still going, not started yet:
	 * its id is below zero, and it has no start, result or log. Listed after
	 * the started children of its package.
	 */
	planned?: boolean;
	/** A planned test: how many of its iterations, in a row, it stands for. */
	iterations?: number | null;
}

export type TreeData = Record<string, NodeData>;

/**
|--------------------------------------------------
| API RESPONSES
|--------------------------------------------------
*/

export type GetLogJsonInputs = {
	id?: string | number | null;
	page?: string | number | null;
};

export interface TreeDataAPIResponse {
	main_package: string;
	tree: TreeData;
}
