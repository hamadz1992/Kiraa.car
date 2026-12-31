# Data Plan

Core data is user input through the artifact's own actions (companies, cars,
bookings, platform settings). No live external data sources.

Build-time image: the homepage hero photo (row of rental cars) was found with
the image-search skill and copied into owned storage at
`client/src/assets/hero-cars.webp` (1200×628 WebP, preflighted with a
cross-origin referer).

- Image URL: https://cdn.financebuzz.com/images/2023/05/20/cars-for-sale-standing-in-que-at-car-dealership-showroom.jpeg
- Source page: https://financebuzz.com/worthless-new-car-features

PWA (installable phone app): manifest and app icons live in `client/pwa/` and are copied into the
build output by `client/build.mjs` (assets/ plus a root manifest mirror).
The single JS bundle doubles as the service worker (see
`client/src/install.tsx`), since the build allows exactly one JS file. Icons are drawn in-house in the brand colors
(navy/amber car) — no external source.
