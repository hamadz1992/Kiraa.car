# كراء كار | KRAA CAR — source package

Sanitized source snapshot prepared 2027-01-01 from the current unified
build, including the car photo editor.
Code repository: https://github.com/hamadz1992/Kiraa.car
The app also lives as a Muse Space (TypeScript web artifact): one app,
one database, with the platform admin panel as an owner-only tab inside
the same app.

## What is included
- `client/` — React client source (`client/src/`, including
  `client/src/ImageEditor.tsx`, the car photo editor, and
  `client/src/admin/AdminView.tsx`, the owner-only admin tab), PWA
  manifest/icons (`client/pwa/`), `client/index.html`,
  `client/build.mjs`, tsconfig. Includes the homepage hero image
  (`client/src/assets/hero-cars.webp`).
- `server/src/` — server actions (`actions.ts`) and database schema
  (`schema.ts`, Drizzle ORM / SQLite).
- `drizzle/` — all SQL migrations (0001–0014) and the migration journal.
- `package.json`, `bun.lock`, `bunfig.toml`, `tsconfig.base.json`,
  `space.json`, `DATA-PLAN.md`, and this README.

## What is excluded
- Live database data (`app.db` and its WAL/SHM files) — no companies,
  cars, bookings, reviews, sessions, reports or recovery requests.
- Uploaded media blobs (`blobs/`), build output (`client/dist/`,
  `server/dist/`, `.space-build*/`), `node_modules/`, audit captures,
  harness files, and the shell-owned app icon.
- Secrets: none are used by this app — there are no API keys, tokens or
  sensitive env files in the source (verified by pattern scan; the only
  email-like strings are `name@example.com` placeholders).

## Stack and structure
- Client: React 19 + TanStack Query + Tailwind CSS v4, Arabic RTL by
  default with English/French/Spanish (`client/src/dict.ts`, `i18n.ts`).
- Server: typed actions in `server/src/actions.ts` (the only
  client-to-server boundary), SQLite via Drizzle (`server/src/schema.ts`).
- Global platform: companies from any country, per-company currency,
  display-currency conversion from admin-set exchange rates, guest
  booking (name + phone), company-only login, free/paid plans,
  per-car and per-company star ratings from completed bookings,
  duplicate-email rejection, and phone account recovery.
- Car photo editor (`client/src/ImageEditor.tsx`, all four languages):
  opens from the add/edit car form when a photo file is chosen and from
  the company fleet card / edit form for an existing car's photo. Crop
  ratios, drag/pinch zoom, rotate, flip horizontal,
  brightness/contrast/saturation, use-without-editing, and remove.
  Plan image limits and the image-URL option are unchanged.
- Reporting system: guests can report a company/car; a report never
  suspends a company by itself — suspension happens only after admin
  confirmation in the admin panel.
- Security: platform admin is strictly the Space owner; login and
  recovery attempts are throttled; image-URL import now happens in the browser, not on the server. It
  uses HTTPS, CORS, a deadline and bounded bytes, then submits the image
  through the existing server-side plan validation.
- Account recovery delivery: no SMS provider is configured. The admin
  issues a one-time code (stored only as a salted hash, 15-minute
  validity, attempt/resend limits) from the admin "Account recovery"
  list and sends it to the company over WhatsApp.

## Running / setup
This is a Muse Space: it runs inside the Muse runtime, which provides
`@hatch/space-sdk` (see the `file:` dependency in `package.json`) and the
database/blob storage. Inside that environment the build is
`bun run build` (server bundle + client bundle) and typechecking is
`bun run typecheck`. Outside Muse the `@hatch/space-sdk` and pinned
`lucide-react` tarball paths in `package.json` will not resolve, so the
package is intended for code review and for rebuilding inside Muse,
not as a standalone deployable. No environment variables or secrets are
required by the app code itself.


## Booking integrity and agency tools (migration 0014)

- Availability searches use valid local pickup/return dates and hours. Public
  availability returns car IDs only, not customer details.
- SQLite prevents overlapping confirmed reservations, including simultaneous
  confirmations, and rejects new duplicate company identities. Existing
  duplicate accounts/overlaps are retained for manual reconciliation.
- Agencies can cancel bookings but cannot delete booking/review history.
  Admin deletion of individual bookings is limited to pending/cancelled
  bookings without reviews. Active reservations block deletion of their car.
- Monthly agency calendar includes booking-value totals by currency and
  occupied booking-hour share for the current fleet. These are not actual
  payments, profit or vehicle telemetry.
- Guests receive a private high-entropy tracking code on new bookings;
  only its hash is stored. A live status card polls while open. The agency
  dashboard polls for new requests and shows an in-app notification.
  This is not SMS, email, push, or background delivery.
- Agencies may publish their business pickup address with a map search link.
  Business registration reference is private to the agency and admin.
  Publication approval is separate from manual verification. The admin must
  actually review identity, registration and address before granting a badge;
  changing those details clears the badge. Existing approved companies remain
  listed but need manual verification for the badge.

### Upgrade safely
Back up the live database **and** media blobs, then apply migration 0014 and
build the client and server together in Muse. Test on a staging copy before
publishing. Avoid running the new client against the old server. Existing
bookings without tracking codes are unchanged; the feature applies to new
bookings. Old browser sessions remain subject to the existing authentication
model. Image links that block CORS must be downloaded and uploaded manually.
Independent hosting and full catalogue pagination remain future work.

### Local regression tests
These tests require no Muse credentials or live database:
```sh
node --test tests/booking-time.test.mjs  # Node 22.18+ / 24
python3 tests/database_integrity.py
```
Full build and typecheck still require the Muse SDK and pinned dependencies.

### Migration dry run and publishing checklist

1. In Muse, export a consistent, offline SQLite backup (including any committed
   WAL changes) and a separate media-blob backup. Keep these private; never
   commit them to GitHub. Keep a recoverable previous application version.
2. On a trusted machine with Python 3, from this checkout run
   `python3 scripts/preflight_migration.py /path/to/offline-backup.db`.
   The script opens the backup read-only, copies it into memory, checks its
   schema and integrity, and rehearses 0014 transactionally when absent. It
   verifies original application-table row values and counts, and prints
   only aggregate counts, never account or customer values. Ensure enough RAM
   for the backup and run only on an offline copy, not the live DB. A partial
   migration or missing schema stops the rehearsal. `already_present` means
   the expected object/column names exist, not that Muse's migration journal
   or every object definition has been independently verified. Nonzero legacy
   conflict counts need manual reconciliation; no records are silently removed.
3. In a staging Muse environment, restore the database and media backups,
   verify the platform's migration journal, apply 0014 using Muse's own
   migration mechanism, run `bun run typecheck` and `bun run build`, and test
   customer booking/tracking, agency confirmation and cancellation, and admin
   approval/verification with test accounts. Do not manually edit the migration
   journal or apply the migration twice.
4. Publish the matching client/server together only after the staging checks
   pass. If migration/build fails, stop; restore the previous app and database
   via Muse's supported recovery process. Do not restore an older database over
   newer customer writes without reconciliation.

The GitHub Actions regression workflow runs the independent Node and Python
checks on pushes to `main` and pull requests. The migration rehearsal also has
five standalone checks (`python3 tests/migration_preflight.py`). These checks
are not a substitute for a Muse build or staging test and never deploy the app.
