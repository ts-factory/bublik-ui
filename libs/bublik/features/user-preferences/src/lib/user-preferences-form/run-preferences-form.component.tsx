/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: 2026 OKTET LTD */
import { zodResolver } from '@hookform/resolvers/zod';
import { Controller, useForm } from 'react-hook-form';

import { useUserPreferences } from './user-preferences.hooks';
import { UserPreferencesSchema } from './user-preference.types';
import { PreferenceSwitch } from './preference-controls.component';

function RunPreferencesForm() {
	const { userPreferences, setUserPreferences } = useUserPreferences();
	const { control } = useForm({
		defaultValues: userPreferences,
		resolver: zodResolver(UserPreferencesSchema)
	});

	return (
		<Controller
			name="run.durationUnits"
			control={control}
			render={({ field }) => (
				<PreferenceSwitch
					label="Show durations as 1m 25s"
					description="Write the Duration column as the session log does, with milliseconds. Off, it reads 00:01:25"
					checked={field.value}
					onCheckedChange={(checked) => {
						field.onChange(checked);
						setUserPreferences({
							...userPreferences,
							run: { ...userPreferences.run, durationUnits: checked }
						});
					}}
				/>
			)}
		/>
	);
}

export { RunPreferencesForm };
