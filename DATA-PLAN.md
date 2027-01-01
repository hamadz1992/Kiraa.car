# Data Plan

Core data is user input through the artifact's own actions (companies, cars,
bookings, platform settings). No live external data sources.

Build-time image: the homepage hero photo (row of rental cars) was found with
the image-search skill and copied into owned storage at
`client/src/assets/hero-cars.webp` (1200x628 WebP, preflighted with a
cross-origin referer).

- Image URL: https://cdn.financebuzz.com/images/2023/05/20/cars-for-sale-standing-in-que-at-car-dealership-showroom.jpeg
- Source page: https://financebuzz.com/worthless-new-car-features

PWA (installable phone app): manifest and app icons live in `client/pwa/` and
are copied into the build output by `client/build.mjs` (assets/ plus a root
manifest mirror). The single JS bundle doubles as the service worker (see
`client/src/install.tsx`), since the build allows exactly one JS file. Icons
are drawn in-house in the brand colors (navy/amber car) — no external source.

Architecture: one app, one database; the platform admin panel
(`client/src/admin/AdminView.tsx`) is an owner-only tab inside the same app.

Car photo editor: `client/src/ImageEditor.tsx` opens from the shared
add/edit car form when a photo file is chosen (crop ratios, drag/pinch zoom,
rotate, flip horizontal, brightness/contrast/saturation,
use-without-editing, remove selected photo) and from the company fleet
card / edit form for an existing car's photo (edit + remove, saved through
the existing server `updateCar` image replacement and `removeImage`
support). Plan image limits and the image-URL option are unchanged; editor
strings live in `client/src/dict.ts` in all four languages.

Reporting and security: guest reports never auto-suspend a company —
suspension is only after admin confirmation (`adminResolveReport` "kept").
Platform admin is strictly the Space owner. Auth attempts are throttled
(migration `0012_auth_attempts`); reports use migration `0013_reports`.
Recovery-code attempts are claimed with one atomic conditional update so
parallel guesses cannot bypass the attempt cap. Image-URL import now occurs in the browser via bounded HTTPS/CORS;
the application server receives only image bytes and validates the plan
limits. It never fetches user-supplied URLs.


Migration 0014 adds booking integrity/indexes, guest tracking code hashes and
agency-owned public pickup addresses plus private business registration
references and manual verification timestamps. No new external storage or
live provider is required. Guest and agency status notifications are in-app
polling. Map links are user-initiated external address searches only.
