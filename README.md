# Goodwell Repair — full-stack booking assignment

A small, responsive repair-diagnosis booking experience built for the supplied assessment. It demonstrates a customer-first journey: understand the service, see availability before sharing personal details, confirm a specific appointment, reopen a private booking link, and cancel to release the slot.

## Stack

- React 19 + Vite for the browser UI
- Express 5 REST API
- SQLite using Node's built-in `node:sqlite` (`DatabaseSync`), so no native database package is required
- Node's built-in test runner and worker threads for automated concurrency checks

**Runtime:** Node.js 22.13+ (Node 22.16 LTS recommended). `node:sqlite` is a built-in module but may print an experimental-feature warning on Node 22.

## Run locally

```bash
cp .env.example .env
npm install
npm run seed
npm run dev
```

Open <http://localhost:5173>. The API runs on <http://localhost:4000>. For a production-style local preview:

```bash
npm run build
npm start
```

Then open <http://localhost:4000>.

### Useful commands

```bash
npm run seed       # ensures the next three days have appointment slots
npm test           # automated service and concurrency tests
npm run build      # production frontend build
```

The SQLite database is created at `server/data/repair-booking.sqlite` by default. Set `DATABASE_PATH` to change it. The database file is intentionally ignored by Git; seed data is reproducible.

## Product and design decisions

1. **Price and duration are visible before asking for personal information.** Two service cards explain the diagnostic purpose, fixed fee and 30-minute duration. Copy explicitly says the fee is not a final repair quote and that no payment is collected.
2. **Availability comes before contact details.** Customers choose a slot first. Name and email appear only after the time selection. The form retains the name/email values if a slot conflict occurs, refreshes availability, and asks the customer to choose again.
3. **Confirmation answers “what now?”** A successful booking shows a clear confirmed state, shop-local date/time, service, fee, reference and practical arrival instructions. The private link is shown in the address bar and can be copied from the booking page. Cancellation updates the status and releases the appointment.

### Small effort-saving interaction

Selecting a time reveals the contact fields inline, without a modal or a new page. A conflict refreshes the available times while preserving unrelated form input. This reduces re-entry and makes the recovery path immediate.

## Three sources of effort in the original journey

- **Unexplained service labels:** customers need to guess what they are booking. The service cards add plain-language descriptions, fee and duration.
- **Contact details requested too early:** customers spend time entering details before knowing whether a suitable time exists. The implemented flow exposes availability first.
- **Vague confirmations and manual follow-up:** customers may contact staff to confirm whether a booking exists or what to bring. The confirmation page gives a durable private link, reference, clear status and next steps. A lightweight future automation would send a transactional confirmation/reminder email containing the same booking link and arrival instructions; no email service is implemented because delivery is explicitly out of scope.

### Measuring improvement

Instrument the funnel at service selection, availability view, slot selection, form submission, confirmation, conflict recovery and cancellation. Compare completion rate, median time from landing to confirmed booking, percentage of users who enter contact details but do not find a slot, duplicate submission count, conflict recovery rate, and staff booking-status enquiries. The current local implementation has automated test counts (see below), not real customer analytics. Any reduction in completion time or staff contacts is a hypothesis until measured with users.

## Architecture and data model

- `appointments`: date-specific slot ID, actual ISO-8601 UTC instant, creation timestamp. Six slots are ensured across the next three calendar days at startup and whenever availability is requested, so the schedule rolls forward as dates pass. Display formatting always uses `Asia/Kolkata`.
- `bookings`: appointment foreign key, service ID, customer name/email, server-derived price in paise and duration, status, SHA-256 hash of the private token, created/cancelled timestamps. a partial unique index on `appointment_id` for `status = confirmed` is the final integrity guard across both services. Cancelled history can remain while the released slot is booked again.
- `idempotency_keys`: client-generated UUID, canonical request hash, booking reference, the original access token (needed to reproduce the same private URL if the original response was lost), timestamp. This table is server-side only and never returned in public API responses.

The frontend never supplies price or duration. The API maps `phone` to ₹299/30 minutes and `laptop` to ₹499/30 minutes. It validates name/email/service/slot and checks that the appointment is still in the future. Customer details are not included in the availability response.

### API boundaries

| Method | Endpoint | Purpose |
|---|---|---|
| GET | `/api/services` | Server-defined service catalogue |
| GET | `/api/availability` | Future, currently unbooked appointments only |
| POST | `/api/bookings` | Validate and create booking; requires `idempotencyKey` |
| GET | `/api/bookings/:token` | Retrieve booking through possession of private token |
| POST | `/api/bookings/:token/cancel` | Cancel a future confirmed booking |
| GET | `/api/health` | Local health check |

## Integrity, concurrency and retries

Creation uses `BEGIN IMMEDIATE` and a unique constraint on `bookings.appointment_id`. SQLite serializes competing writers; after the first commit, the second insert violates the unique appointment constraint and returns HTTP 409 `SLOT_CONFLICT`. The UI refreshes the slot list and keeps the customer's name/email so they can pick another time. Price and duration are selected on the server.

The browser creates one UUID idempotency key for a submission and retains it after an uncertain transport/server failure so the same payload can be safely retried. Editing the payload or choosing a different slot starts a new key. The server stores a canonical hash of the normalized request with the created booking. If the exact key and payload are retried, the API returns the original booking and same private URL rather than creating another row. If the same key is reused with different details, the server returns HTTP 409 `IDEMPOTENCY_MISMATCH`. A new intentional attempt gets a new key. In a real client, the key should be retained across transport retries for the same submission; this demo creates it for the one form submit operation.

## Private-link access and limitations

A 256-bit cryptographically random token is generated on the server. Only its SHA-256 hash is stored with the booking; the plaintext token is returned only in the private URL. The idempotency record stores the original token server-side so an identical retry can recover the same link. The URL is a bearer credential: **anyone who possesses it can view or cancel the booking**. There is no account identity check. Treat the URL as a secret; do not post it publicly or share it with others. Invalid tokens return a generic 404 without revealing whether a booking ID exists. Responses use `Cache-Control: no-store` and `Referrer-Policy: no-referrer`.

For a deployed system, also add HTTPS, rate limiting, strict CORS/origin policy, CSRF protections appropriate to the chosen auth model, secure operational logging, encrypted backups, token rotation/revocation, and a reviewed migration strategy. This is a fictional local assessment, not production security certification.

## Tests and verification

Run `npm test`. The suite covers:

- Six appointment seed records and one-winner slot integrity.
- Two independent worker threads racing for the same slot: exactly one succeeds and the other receives `SLOT_CONFLICT`.
- Exact idempotent retry returning the same booking and private token.
- Reusing a key with a changed payload being rejected.
- Private-token retrieval, cancellation, and slot release.
- Invalid email rejected before booking creation.

The worker-thread test is an automated concurrency test against separate SQLite connections. Manual checks still recommended before submission: use two separate browser sessions to attempt the same final slot; double-click/disable the confirm button; restart the server and reopen a private link; cancel and confirm that the slot returns; test keyboard-only navigation, screen-reader announcements, and narrow viewport widths.

## Screen recording checklist

Record a 60–90 second walkthrough (not generated by this repository):

1. At phone width, select Phone diagnosis, view slots, choose one, enter fictional contact details, and confirm.
2. Show the confirmation page and copy/open the private booking link.
3. In a second browser/session, attempt a slot that has just been booked (or use a temporary test setup) and show the conflict recovery state.
4. Reload the private link to show persisted booking state, then cancel and show the cancelled status.

Do not record real customer details or publish a private token.

## Assumptions and scope

- Appointment slots are a rolling fixed schedule, not a live calendar. Three days of slots are generated relative to the shop's current calendar date at startup and when availability is requested. No additional slots are added to dates that are already fully booked.
- Each slot is a single 30-minute appointment for one shared technician; the database uniqueness rule applies across both services.
- No payment, email/SMS delivery, admin dashboard, live calendar integration, multiple technicians, or account system is implemented, matching the brief.
- Cancellation is allowed only while the appointment is in the future and has no fee.
- Node's `node:sqlite` is used to keep local setup small; SQLite is appropriate for this single-instance assessment. A multi-instance deployment would need a shared transactional database such as PostgreSQL.

## AI assistance disclosure

AI assistance was used to help draft the implementation and documentation. The selected architecture, schema constraints, retry model, privacy trade-offs, UX flow and verification approach are documented above. Review and run the commands/tests in your own environment before submission.
