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
- `drizzle/` — all SQL migrations (0001–0013) and the migration journal.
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
  recovery attempts are throttled; image-URL import is https-only,
  refuses IP-literal hosts on every redirect hop, and streams with a
  hard byte cap at the plan limit plus a 15-second deadline.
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
