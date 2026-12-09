/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: 2026 OKTET LTD */
import {
	useCallback,
	useEffect,
	useMemo,
	useReducer,
	useRef,
	useState
} from 'react';

import {
	isLiveLogDenied,
	isNoLiveLogError,
	LIVE_TAIL_POLL_MS,
	useLazyGetLiveTailQuery
} from '@/services/bublik-api';

import {
	createLiveTailReducer,
	initialLiveTailPace,
	initialLiveTailState,
	LiveTailAction,
	LiveTailPace,
	LiveTailState,
	shouldAskAgainAtOnce,
	tailRetryDelayMs
} from './live-tail-state';

interface UseLiveTailOptions {
	runId: number | string;
	/** One result; none follows the run from test to test. */
	resultId: number | null;
	enabled?: boolean;
}

interface LiveTail extends LiveTailState {
	/** When the tail is asked next and when it last brought rows. */
	pace: LiveTailPace;
	/** Starts over after the tail refused to be read. */
	retry: () => void;
}

/**
 * Polls the tail of a run's live log with a cursor and keeps the rows read so
 * far. Pinned to a result, it stops once that result has ended and all its
 * rows are in; following the run, it carries on to the next test. It stops
 * for good when the run has no live log (any more), and until `retry` when
 * reading it is refused.
 *
 * After an error it waits longer each time, or as long as the server says.
 * It asks nothing while the page is hidden and carries on when it is shown.
 */
function useLiveTail(options: UseLiveTailOptions): LiveTail {
	const { runId, resultId, enabled = true } = options;
	const follow = resultId === null;
	const reducer = useMemo(() => createLiveTailReducer(follow), [follow]);
	const [state, dispatch] = useReducer(reducer, resultId, initialLiveTailState);
	const stateRef = useRef(state);
	const [pace, setPace] = useState(initialLiveTailPace);
	const [attempt, setAttempt] = useState(0);
	const [trigger] = useLazyGetLiveTailQuery();
	const retry = useCallback(() => setAttempt((count) => count + 1), []);

	useEffect(() => {
		if (!enabled) return;

		let cancelled = false;
		let timer: ReturnType<typeof setTimeout> | undefined;
		/** Asking waits for the page to be shown. */
		let waitingToBeShown = false;
		let failures = 0;
		const apply = (action: LiveTailAction): LiveTailState => {
			const before = stateRef.current;
			const after = reducer(before, action);

			stateRef.current = after;
			dispatch(action);

			return after;
		};

		/** No request is waited for: one is under way, or none will follow. */
		const noneNext = () =>
			setPace((before) =>
				before.nextAt === null ? before : { ...before, nextAt: null }
			);

		const schedule = (delay: number) => {
			if (delay > 0) {
				setPace((before) => ({
					...before,
					nextAt: Date.now() + delay,
					waitMs: delay
				}));
			}

			timer = setTimeout(() => {
				if (document.hidden) {
					waitingToBeShown = true;
					noneNext();

					return;
				}

				void tick();
			}, delay);
		};

		const onVisibilityChange = () => {
			if (document.hidden || !waitingToBeShown || cancelled) return;

			waitingToBeShown = false;
			void tick();
		};

		// Starts over whenever what is shown changes.
		apply({ type: 'reset', resultId });
		setPace(initialLiveTailPace);

		const tick = async () => {
			const before = stateRef.current;

			if (before.status === 'ended' || before.status === 'unavailable') return;

			let delay = LIVE_TAIL_POLL_MS;

			noneNext();

			try {
				const answer = await trigger(
					{
						runId,
						resultId: before.asking.resultId,
						after: before.asking.cursor
					},
					false
				).unwrap();

				if (cancelled) return;

				failures = 0;

				const after = apply({ type: 'answer', answer });

				if (after.resultId !== before.resultId) {
					// Another test is shown: its rows have their own age.
					setPace((pace) => ({
						...pace,
						lastRowsAt: after.received ? Date.now() : null
					}));
				} else if (after.received > before.received) {
					setPace((pace) => ({ ...pace, lastRowsAt: Date.now() }));
				}

				if (after.status === 'ended') return;
				if (shouldAskAgainAtOnce(before, after, answer)) {
					delay = 0;
				}
			} catch (error) {
				if (cancelled) return;

				if (isNoLiveLogError(error)) {
					apply({ type: 'unavailable' });

					return;
				}

				if (isLiveLogDenied(error)) {
					apply({ type: 'denied', error });

					return;
				}

				failures += 1;
				delay = tailRetryDelayMs(error, failures);
				apply({ type: 'error', error });
			}

			schedule(delay);
		};

		document.addEventListener('visibilitychange', onVisibilityChange);
		schedule(0);

		return () => {
			cancelled = true;
			clearTimeout(timer);
			document.removeEventListener('visibilitychange', onVisibilityChange);
		};
	}, [attempt, enabled, reducer, resultId, runId, trigger]);

	return useMemo(() => ({ ...state, retry, pace }), [state, retry, pace]);
}

export { useLiveTail };
export type { LiveTail, UseLiveTailOptions };
