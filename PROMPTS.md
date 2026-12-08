# PROMPTS.md — AI assistance log

## Initial design
- Prompt: Design a limited-capacity booking backend with holds, expiry, idempotent confirmation, and cancellation.
- AI suggestion: Keep inventory counters on the event row and use a conditional SQL UPDATE.
- What could be wrong: A read-then-check in application code can oversell under concurrent requests.
- What I did: The hold endpoint uses a conditional database UPDATE and writes the hold in the same transaction.
- Still to verify: Run simultaneous hold requests against PostgreSQL.

## Confirmation and expiry
- Risk: A hold may expire between page load and confirmation.
- What I did: The server checks expiry at confirmation and expires/releases inventory instead of confirming a stale hold.
- Still to verify: Race confirmation against expiry at the exact TTL boundary.

## Idempotency and ownership
- What I did: Store a unique user/idempotency-key pair on each booking and check ownership on every mutation endpoint.
- Still to verify: Concurrently retry the same key and attempt cross-user confirm/cancel.

Add dated entries as you work. Only mark tests/deployment as complete after personally running them.
