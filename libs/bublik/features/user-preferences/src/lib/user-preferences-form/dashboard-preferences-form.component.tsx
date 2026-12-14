/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: 2026 OKTET LTD */
import { zodResolver } from '@hookform/resolvers/zod';
import { Controller, useForm } from 'react-hook-form';

import { useUserPreferences } from './user-preferences.hooks';
import { UserPreferencesSchema } from './user-preference.types';
import { PreferenceSwitch } from './preference-controls.component';

function DashboardPreferencesForm() {
	const { userPreferences, setUserPreferences } = useUserPreferences();
	const { control } = useForm({
		// Not `defaultValues`: the preferences can change under an open form,
		// from another tab or once the server's copy is in
		values: userPreferences,
		resolver: zodResolver(UserPreferencesSchema)
	});

	return (
		<Controller
			name="dashboard.redNok"
			control={control}
			render={({ field }) => (
				<PreferenceSwitch
					label="Colour NOK counts red"
					description="Fill NOK counts red, as the run page fills unexpected results. Off, they are amber"
					checked={field.value}
					onCheckedChange={(checked) => {
						field.onChange(checked);
						setUserPreferences({
							...userPreferences,
							dashboard: { ...userPreferences.dashboard, redNok: checked }
						});
					}}
				/>
			)}
		/>
	);
}

export { DashboardPreferencesForm };
