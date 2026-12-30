# live-log

The log of a run that is still going: which state a result's log is in while
the run runs (its page, its rows while the page is built, the live view of
the running test, or no log yet), and the live view itself.

The data it reads (run state, running results, the tail) comes from
`@/services/bublik-api`, `live-log-endpoints.ts` and `hooks/live-run.ts`.

## Running unit tests

Run `nx test live-log` to execute the unit tests via [Vitest](https://vitest.dev/).
