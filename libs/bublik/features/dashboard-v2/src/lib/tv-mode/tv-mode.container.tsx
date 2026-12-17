/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: 2021-2023 OKTET Labs Ltd. */
import {
	ButtonTw,
	Dialog,
	DialogContent,
	DialogTrigger,
	Icon,
	Tooltip
} from '@/shared/tailwind-ui';
import { analyticsEventNames, trackEvent } from '@/bublik/features/analytics';

import { useDashboardTvMode } from '../hooks';
import { LayoutHandlerContainer } from '../layout-handler';
import { TvScreenContext } from './tv-screen-context';

export const TvModeContainer = () => {
	const { setIsTvModeEnabled, isTvModeEnabled } = useDashboardTvMode();

	const handleOpenChange = (open: boolean) => {
		trackEvent(analyticsEventNames.dashboardTvModeToggle, {
			enabled: open
		});

		setIsTvModeEnabled(open);
	};

	return (
		<Dialog open={isTvModeEnabled} onOpenChange={handleOpenChange} modal>
			<Tooltip content="Enable TV mode">
				<DialogTrigger asChild>
					<ButtonTw variant="outline">
						<Icon name="Image" size={22} className="mr-2 text-primary" />
						TV
					</ButtonTw>
				</DialogTrigger>
			</Tooltip>
			<DialogContent
				onOpenAutoFocus={(e) => e.preventDefault()}
				className="fixed top-0 left-0 z-50 w-full h-full overflow-auto bg-bg-body focus:outline-none"
			>
				{/* Padding goes on a child, not the scroll container: a padded
				    scroller insets its sticky area and the table's sticky header
				    would float 8px below the top with rows scrolling through. */}
				<div className="p-2">
					<TvScreenContext.Provider value={true}>
						<LayoutHandlerContainer />
					</TvScreenContext.Provider>
				</div>
			</DialogContent>
		</Dialog>
	);
};
