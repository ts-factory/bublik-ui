/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: 2021-2023 OKTET Labs Ltd. */
import { FC, SyntheticEvent, useCallback, useMemo } from 'react';
import { FixedSizeNodePublicState } from 'react-vtree/dist/es';
import { NodeComponentProps } from 'react-vtree/dist/es/Tree';

import { analyticsEventNames, trackEvent } from '@/bublik/features/analytics';
import { NodeEntity } from '@/shared/types';

import { NEW_NODE_MS, TreeData } from '../tree-view';
import { TreeItem } from '../tree-item';
import { useLogPage } from '../../../hooks';

interface TreeNodeClickInput {
	isMainPackage: boolean;
	isPackage: boolean;
	isSuite: boolean;
	isTest: boolean;
	isPlanned?: boolean;
}

/**
 * What a click on a tree node does: focus it, which opens its log, and open
 * or close it. What the run has yet to run has no log: a planned package only
 * opens, to show what is in it, and a planned test does nothing.
 */
export function getTreeNodeClick(input: TreeNodeClickInput) {
	const { isMainPackage, isPackage, isSuite, isTest, isPlanned } = input;

	if (isPlanned) return { focus: false, toggle: !isTest };

	return { focus: !isSuite, toggle: !isMainPackage && isPackage };
}

export const Node: FC<
	NodeComponentProps<TreeData, FixedSizeNodePublicState<TreeData>>
> = ({
	data: {
		id,
		entity,
		nestingLevel,
		name,
		has_error,
		path,
		skipped,
		running,
		planned,
		iterations
	},
	treeData: {
		main_package,
		focusId,
		currentScrollId,
		changeCurrentScrollId,
		isLive,
		arrivedAt
	},
	isOpen,
	setOpen,
	style
}) => {
	const { isShowingRunLog, setFocusId } = useLogPage();
	const isFocused = id === focusId.toString();
	const isMainPackage = id === main_package;
	const isScrolled = currentScrollId.toString() === id;
	const isPackage =
		entity === NodeEntity.Package ||
		NodeEntity.Session ||
		entity === NodeEntity.Suite;
	const isTest = entity === NodeEntity.Test;
	const isSuite = entity === NodeEntity.Suite;
	// Read when the row is first drawn: a row scrolled into view later, or
	// drawn again, is not new.
	const isNew = useMemo(
		() => Date.now() - (arrivedAt?.get(id) ?? -Infinity) < NEW_NODE_MS,
		[arrivedAt, id]
	);

	const paddingStyle = useMemo(() => {
		return { paddingLeft: nestingLevel * 20 + (isTest ? 20 : 0) };
	}, [isTest, nestingLevel]);

	const styles = useMemo(() => style, [style]);

	const handleClick = useCallback(
		(e: SyntheticEvent<HTMLDivElement, MouseEvent>) => {
			e.preventDefault();

			const { focus: willFocus, toggle: willToggle } = getTreeNodeClick({
				isMainPackage,
				isPackage: Boolean(isPackage),
				isSuite,
				isTest,
				isPlanned: planned
			});

			if (planned) {
				if (willToggle) setOpen(!isOpen);
				return;
			}

			trackEvent(analyticsEventNames.logTreeNodeClick, {
				nodeType: entity,
				willFocus,
				willToggle,
				action: willToggle ? (isOpen ? 'collapse' : 'expand') : 'select'
			});

			if (!isScrolled) changeCurrentScrollId(id);
			if (willFocus) setFocusId(id);
			if (willToggle) setOpen(!isOpen);
		},
		[
			changeCurrentScrollId,
			entity,
			id,
			isMainPackage,
			isOpen,
			isPackage,
			isScrolled,
			isSuite,
			isTest,
			planned,
			setFocusId,
			setOpen
		]
	);

	return (
		<TreeItem
			id={id}
			entity={entity}
			label={name}
			path={path}
			isOpen={isOpen}
			isFocused={isFocused}
			isScrolled={isScrolled}
			isShowingRunLog={isShowingRunLog}
			isRoot={isMainPackage}
			hasError={has_error}
			isSkipped={skipped}
			isRunning={running}
			isPlanned={planned}
			iterations={iterations}
			isLive={isLive}
			isNew={isNew}
			onClick={handleClick}
			paddingStyle={paddingStyle}
			style={styles}
		/>
	);
};
