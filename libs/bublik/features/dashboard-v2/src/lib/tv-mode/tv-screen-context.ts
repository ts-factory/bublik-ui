/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: 2026 OKTET LTD */
import { createContext, useContext } from 'react';

/**
 * True for what renders inside the TV mode dialog. The `tv` URL flag is not
 * enough: the normal dashboard stays mounted behind the dialog while it is on.
 */
export const TvScreenContext = createContext(false);

export const useIsTvScreen = () => useContext(TvScreenContext);
