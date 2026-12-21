/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: 2026 OKTET LTD */
import { describe, expect, it } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import { useForm } from 'react-hook-form';

import { useDefaultTracker } from './tracker-default.hooks';

function setup() {
	const { result } = renderHook(() => {
		const form = useForm({ defaultValues: { tracker: '', bugKey: '' } });
		useDefaultTracker(form, 'BUGS');

		return form;
	});

	return result;
}

describe('useDefaultTracker', () => {
	it('leaves the tracker empty while there is no key', () => {
		expect(setup().current.getValues('tracker')).toBe('');
	});

	it('fills in the default once a key is entered', () => {
		const form = setup();

		act(() => form.current.setValue('bugKey', '42'));

		expect(form.current.getValues('tracker')).toBe('BUGS');
	});

	it('keeps a tracker chosen before the key', () => {
		const form = setup();

		act(() => form.current.setValue('tracker', 'OTHER'));
		act(() => form.current.setValue('bugKey', '42'));

		expect(form.current.getValues('tracker')).toBe('OTHER');
	});

	it('does not fill in again a tracker cleared next to a key', () => {
		const form = setup();

		act(() => form.current.setValue('bugKey', '42'));
		act(() => form.current.setValue('tracker', ''));
		act(() => form.current.setValue('bugKey', '421'));

		expect(form.current.getValues('tracker')).toBe('');
	});
});
