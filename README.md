# KRAA CAR — standalone preview (0.1.0)

A portable, independent Arabic RTL preview of the core car-rental workflow. This is **not** a production replacement of the Muse app. It uses original migration files plus independent account, invitation, session, permission and audit tables. It does not access Muse, contain real users or import any real data.

## Routes
- `/` — customer catalog, booking request and private tracking code. It deliberately has no management link.
- `/company` — agency registration, login and own cars/bookings only.
- `/admin` — separate authenticated management interface. Share this URL with authorized employees, then create a single-use invitation for each person.

## Roles
| Role | Access |
|---|---|
| Owner | All operations, staff invitations, role/state changes, audit log |
| Operations | Companies, inventory and booking operations |
| Bookings | Booking read/updates and aggregate stats |
| Catalog | Companies read-only, inventory read/updates, aggregate stats |
| Viewer | Aggregate statistics, no individual company, customer or staff data |

Invitation codes are random, stored as hashes and expire in 24 hours. The first owner must explicitly be bootstrapped. No default passwords. Passwords use scrypt, random salt, timing-safe comparison. Sessions are independent between company and staff; production cookies are HttpOnly, Secure and SameSite=Strict. Changing staff roles/state revokes sessions. Only the owner can assign roles and cannot remove the owner. Staff invite links must be shared privately; emails are not sent automatically.

## Local test
Node.js 24 or later; no dependencies needed for server or HTTP tests.
```sh
npm test
# Choose an empty, writable data directory; use only synthetic data.
export KIRAA_DEMO=1 DATA_DIR=./data
export KIRAA_OWNER_EMAIL='qa-owner@example.invalid'
# Enter a unique generated password privately (do not commit or share it).
read -rs KIRAA_OWNER_PASSWORD; export KIRAA_OWNER_PASSWORD
node server.mjs
```
Open `http://localhost:8080/admin` and use the owner login. The optional `tests/browser-check.cjs` requires Playwright with a working Chromium binary, set using CHROMIUM_PATH. Its launch could not be tested in the current workspace because Chromium's executable is missing. HTTP tests run against an actual local server and temporary SQLite database (7 passing tests including access, roles, booking overlaps, company isolation and persistence).

## Railway preview
Use a separate project/service and a separate database volume. If using the standalone branch, set source branch `railway-standalone-preview`, root directory `/` and Dockerfile builder. Do not merge this branch into the original Muse source.
- Mount one persistent writable volume on `/app/data` with permissions for the container's `node` user (UID 1000); validate storage and backups before production.
- Set `KIRAA_DEMO=1`, `KIRAA_OWNER_EMAIL` and unique secret `KIRAA_OWNER_PASSWORD` privately for first boot. The bootstrap password is not an in-app password reset; remove this variable once initial creation has succeeded.
- Set `APP_ORIGIN` to the exact deployed HTTPS origin, no trailing slash; the app can use `RAILWAY_PUBLIC_DOMAIN` if no explicit origin exists. Keep one replica. Health check: `/healthz`.
- Test live HTTPS login, owner invitations, restricted accounts, booking and agency workflows on real mobile browsers, then restart and confirm data persists. Validate billing and storage before deploying. Do not share owner credentials or store them in source.
- Seeded records and credentials are for synthetic testing only. The store refuses to toggle demo mode on the same DB or open an unmanaged DB. For a production system, a new separately reviewed migration/backup procedure is required.

## Known gaps
Preview focuses on the core workflows and independent admin, not full parity with Muse. Photo/video upload, advanced verification, subscriptions/payments, recovery/email flows, ratings, localization, and detailed financial/admin reports are not ported; an independently reviewed production security and data-retention plan is needed. Existing signup and booking logic retains only the fields needed for this preview; no real bookings or payment collection should be made here. The app uses single-instance SQLite and rate limiting by available connection address; proxy/IP treatment and load testing need production review. Mobile layouts have responsive CSS but do not yet have a completed visual/device test. No Railway build, volume or live domain has been validated at the time of packaging.
