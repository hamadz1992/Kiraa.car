import { spaceQueryClient } from "@hatch/space-sdk/client";
import { QueryClientProvider } from "@tanstack/react-query";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App";
import { installServiceWorkerHandlers, registerServiceWorker } from "./install";
import "./theme.css";

// This bundle doubles as the PWA service worker (the build allows exactly
// one JS bundle, so there is no separate sw.js): with no document it runs
// in a worker context and only installs the offline handlers.
if (typeof document === "undefined") {
  installServiceWorkerHandlers();
} else {
  const rootEl = document.querySelector<HTMLElement>("[data-generated-space-root]");
  if (!rootEl) {
    throw new Error("missing generated space root element");
  }

  // If you edit this file: keep `<QueryClientProvider client={spaceQueryClient}>`
  // wrapping the app (every space shares the SDK's QueryClient), and keep
  // BOTH the `hatch-space-root` class AND the `data-hatch-space-root`
  // attribute on the outer div. The SDK styles select on
  // `.hatch-space-root[data-hatch-space-root]` to apply mobile safe-area
  // insets (notches, gesture bars, etc.), correct viewport sizing, and the
  // hosting header/chrome offsets — dropping either breaks layout silently.
  createRoot(rootEl).render(
    <StrictMode>
      <QueryClientProvider client={spaceQueryClient}>
        <div className="hatch-space-root" data-hatch-space-root>
          <App />
        </div>
      </QueryClientProvider>
    </StrictMode>,
  );

  // Offline app-shell support for the installed phone app (PWA).
  registerServiceWorker();
}
