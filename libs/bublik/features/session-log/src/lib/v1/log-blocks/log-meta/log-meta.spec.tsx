/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: 2026 OKTET LTD */
import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, test, vi } from 'vitest';

import { LogHeaderBlock } from '@/shared/types';

import { BlockLogMeta } from './log-meta';

const copy = vi.fn().mockResolvedValue(true);

vi.mock('@/shared/hooks', async (importOriginal) => ({
	...(await importOriginal<typeof import('@/shared/hooks')>()),
	useCopyToClipboard: () => [null, copy]
}));

const OBJECTIVE = [
	'Ping the peer over both links.',
	'',
	'Every reply has the same `ttl`:',
	'- direct link \u2014 no router on the',
	'  way;',
	'- [routed link](https://example.com/routed).'
].join('\n');

function renderObjective(objective: string) {
	const block = {
		type: 'te-log-meta',
		entity_model: {
			id: '1',
			name: 'ping',
			entity: 'Test',
			result: 'PASSED',
			extended_properties: {}
		},
		meta: { start: '', end: '', duration: '', objective }
	} as unknown as LogHeaderBlock;

	return render(<BlockLogMeta {...block} />);
}

describe('BlockLogMeta objective', () => {
	beforeEach(() => copy.mockClear());

	test('renders markdown', () => {
		renderObjective(OBJECTIVE);

		const items = screen.getAllByRole('listitem');

		expect(items).toHaveLength(2);
		expect(items[0].textContent).toBe(
			'direct link \u2014 no router on the\nway;'
		);
		expect(screen.getByText('ttl').tagName).toBe('CODE');
	});

	test('does not take the indent of the first line for a code block', () => {
		const { container } = renderObjective('\n    Ping the peer.\n');

		expect(screen.getByText('Ping the peer.').tagName).toBe('P');
		expect(container.querySelector('pre')).toBeNull();
	});

	test('does not take the indent of later lines for a code block', () => {
		const { container } = renderObjective(
			[
				'Ping the peer.',
				'',
				'        Every reply has the same `ttl`:',
				'        - direct link',
				'          - no router',
				'        - routed link',
				'    '
			].join('\n')
		);

		expect(screen.getAllByRole('listitem')).toHaveLength(3);
		expect(screen.getAllByRole('list')).toHaveLength(2);
		expect(screen.getByText('ttl').tagName).toBe('CODE');
		expect(container.querySelector('pre')).toBeNull();
	});

	test('keeps the nesting under a first line that is on a line of its own', () => {
		renderObjective(
			['', '    - direct link', '      - no router', '      - no nat', ''].join(
				'\n'
			)
		);

		expect(screen.getAllByRole('listitem')).toHaveLength(3);
		expect(screen.getAllByRole('list')).toHaveLength(2);
	});

	test('copies the source text, but not on a link click', () => {
		renderObjective(OBJECTIVE);

		fireEvent.click(screen.getByRole('link', { name: 'routed link' }));
		expect(copy).not.toHaveBeenCalled();

		fireEvent.click(screen.getByText('ttl'));
		expect(copy).toHaveBeenCalledWith(OBJECTIVE);
	});
});
