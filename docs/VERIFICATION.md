# Verification note

## Automated evidence

Run `npm test`. The Node test runner executes five service-level tests, including an independent-worker concurrency race over the same SQLite database file. Expected result: all tests pass; in the race exactly one worker returns `ok: true` and one returns `SLOT_CONFLICT`.

## Retry semantics

The API stores an idempotency UUID with a canonical hash of the normalized request. An exact retry returns the original booking and original private URL. Reusing the key with different details returns `IDEMPOTENCY_MISMATCH` (409). A new user-initiated attempt uses a new key.

## Manual verification still required

- Two separate browser sessions racing for one visible appointment.
- Browser double-click/network retry using the same key (the automated service test covers the persistence behavior).
- Stop/restart the server, then reload the private booking URL.
- Cancel a future appointment and verify it reappears in availability.
- Keyboard-only and screen-reader pass; responsive visual check at phone width.

No real-user analytics or time-savings measurements are claimed. Predicted reductions in time and staff follow-up are hypotheses only.
