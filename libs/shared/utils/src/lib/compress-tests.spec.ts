/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: 2026 OKTET LTD */
import { describe, expect, it } from 'vitest';

import { NodeData, NodeEntity, TreeData } from '@/shared/types';

import { compressTests } from './compress-tests';

function node(id: string, partial: Partial<NodeData>): NodeData {
	return {
		id,
		name: id,
		entity: NodeEntity.Test,
		has_error: false,
		children: [],
		parentId: 'pkg',
		...partial
	};
}

/** A package of the root with the given tests. */
function treeOf(tests: NodeData[]) {
	const tree: TreeData = {
		root: node('root', {
			entity: NodeEntity.Package,
			children: ['pkg'],
			parentId: null
		}),
		pkg: node('pkg', {
			entity: NodeEntity.Package,
			children: tests.map((test) => test.id),
			parentId: 'root'
		})
	};

	for (const test of tests) tree[test.id] = test;

	return { main_package: 'root', tree };
}

function iterations(count: number, name: string): NodeData[] {
	return Array.from({ length: count }, (_, index) =>
		node(`${name}_${index}`, { name })
	);
}

describe('compressTests', () => {
	it('leaves the tests of a small package as they are', () => {
		const data = compressTests(treeOf(iterations(99, 'a')));

		expect(data.tree['pkg'].children).toHaveLength(99);
	});

	it('groups the tests of a big package by name', () => {
		const data = compressTests(
			treeOf([...iterations(60, 'a'), ...iterations(40, 'b')])
		);
		const suites = data.tree['pkg'].children.map((id) => data.tree[id]);

		expect(suites.map((suite) => [suite.entity, suite.name])).toEqual([
			[NodeEntity.Suite, 'a'],
			[NodeEntity.Suite, 'b']
		]);
		expect(suites[0].children).toHaveLength(60);
	});

	it('groups a package of a run still going by what it has yet to run', () => {
		// Two iterations started and 98 to come: a hundred in the end.
		const data = compressTests(
			treeOf([
				...iterations(2, 'a'),
				node('-5', { name: 'a', planned: true, iterations: 98 })
			])
		);
		const [suiteId] = data.tree['pkg'].children;

		expect(data.tree['pkg'].children).toHaveLength(1);
		expect(data.tree[suiteId].entity).toBe(NodeEntity.Suite);
		expect(data.tree[suiteId].children).toEqual(['a_0', 'a_1', '-5']);
		// The same suite as the run goes on: its id is that of its first test.
		expect(suiteId).toBe('suite_pkg_a_0');
	});

	it('does not group a package that stays small with what is planned', () => {
		const data = compressTests(
			treeOf([
				...iterations(2, 'a'),
				node('-5', { name: 'a', planned: true, iterations: 3 })
			])
		);

		expect(data.tree['pkg'].children).toEqual(['a_0', 'a_1', '-5']);
	});
});
