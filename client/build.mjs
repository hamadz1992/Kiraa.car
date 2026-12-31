// Client bundle for the space.
//
// Bundling is owned by the SDK so every space produces an identical
// production-mode React bundle. See @hatch/space-sdk/build for the
// canonical Bun.build() configuration (entrypoint, outdir, NODE_ENV
// define, asset naming, tailwind plugin).
//
// After bundling, the PWA files in client/pwa/ (web app manifest and app
// icons) are copied into the output with stable names so the platform can
// be installed on a phone home screen. They go under dist/assets/ — the
// route the daemon serves built files from — and the manifest is mirrored
// at the dist root for hosts that serve the whole output statically. The
// manifest/start_url pair is adjusted per location. (No separate service
// worker file: the build allows exactly one JS bundle, so the bundle
// itself doubles as the service worker — see client/src/install.tsx.)

import { copyFile, mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { buildClient } from "@hatch/space-sdk/build";

await buildClient();

const PWA_SRC = "./client/pwa";
const DIST = "./client/dist";
const DIST_ASSETS = join(DIST, "assets");
await mkdir(DIST_ASSETS, { recursive: true });

const ICONS = [
  "icon-192.png",
  "icon-512.png",
  "icon-maskable-512.png",
  "apple-touch-icon.png",
];
for (const icon of ICONS) {
  await copyFile(join(PWA_SRC, icon), join(DIST_ASSETS, icon));
}

// Manifest under assets/: start_url/scope step up to the app root and icon
// paths are relative to the manifest itself (authored that way in
// client/pwa/manifest.webmanifest).
const manifest = JSON.parse(
  await readFile(join(PWA_SRC, "manifest.webmanifest"), "utf8"),
);
await writeFile(
  join(DIST_ASSETS, "manifest.webmanifest"),
  JSON.stringify(manifest),
);

// Root mirror: start_url/scope are the root itself, icons live in assets/.
const rootManifest = {
  ...manifest,
  start_url: "./",
  scope: "./",
  icons: manifest.icons.map((icon) => ({
    ...icon,
    src: `assets/${icon.src}`,
  })),
};
await writeFile(join(DIST, "manifest.webmanifest"), JSON.stringify(rootManifest));

// Point the built page at the manifest and icons. These links are injected
// here (not authored in client/index.html) because the files only exist in
// the output; the bundler would try to resolve them as source assets.
const indexPath = join(DIST, "index.html");
let html = await readFile(indexPath, "utf8");
if (!html.includes('rel="manifest"')) {
  const links = [
    '<link rel="manifest" href="./assets/manifest.webmanifest" />',
    '<link rel="icon" type="image/png" sizes="192x192" href="./assets/icon-192.png" />',
    '<link rel="apple-touch-icon" sizes="180x180" href="./assets/apple-touch-icon.png" />',
  ].join("\n    ");
  const placeholder = '<link rel="icon" href="data:," />';
  html = html.includes(placeholder)
    ? html.replace(placeholder, links)
    : html.replace("</head>", `    ${links}\n  </head>`);
  await writeFile(indexPath, html);
}
