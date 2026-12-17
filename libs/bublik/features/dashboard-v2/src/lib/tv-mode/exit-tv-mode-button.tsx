/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: 2026 OKTET LTD */
import { useEffect, useState } from 'react';

import { ButtonTw, cn, DialogClose, Icon, Kbd } from '@/shared/tailwind-ui';

/** How long the button stays on screen after the last mouse or key input */
const IDLE_MS = 3000;

/**
 * Leaves TV mode from the end of the date bar. Renders only inside the TV mode
 * dialog (see `useIsTvScreen`): it closes that dialog.
 *
 * Shown when TV mode opens and whenever someone moves the mouse or presses a
 * key, then fades out so an unattended screen shows only the dashboard. It
 * matters most for people who open a shared `tv=1` link and have never seen
 * the TV button that would tell them how to get back.
 */
export const ExitTvModeButton = () => {
	const [isVisible, setIsVisible] = useState(true);

	useEffect(() => {
		let timer = window.setTimeout(() => setIsVisible(false), IDLE_MS);

		const show = () => {
			setIsVisible(true);
			window.clearTimeout(timer);
			timer = window.setTimeout(() => setIsVisible(false), IDLE_MS);
		};

		window.addEventListener('pointermove', show);
		window.addEventListener('pointerdown', show);
		window.addEventListener('keydown', show);

		return () => {
			window.clearTimeout(timer);
			window.removeEventListener('pointermove', show);
			window.removeEventListener('pointerdown', show);
			window.removeEventListener('keydown', show);
		};
	}, []);

	return (
		<DialogClose asChild>
			<ButtonTw
				variant="outline"
				size="xs"
				className={cn(
					'gap-1.5 h-7 bg-bg-primary',
					'transition-opacity duration-300 hover:opacity-100 focus-visible:opacity-100',
					isVisible ? 'opacity-100' : 'opacity-0'
				)}
			>
				<Icon name="CrossSimple" size={14} className="text-primary" />
				Exit TV mode
				<Kbd aria-hidden>Esc</Kbd>
			</ButtonTw>
		</DialogClose>
	);
};
