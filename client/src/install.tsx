import { useEffect, useState } from "react";
import { Download, Share, Smartphone, SquarePlus, X } from "lucide-react";
import { t } from "./i18n";

/**
 * Installable phone app (PWA) support:
 * - The build allows exactly one JS bundle, so the bundle doubles as the
 *   service worker: main.tsx calls installServiceWorkerHandlers() when it
 *   runs in a worker context (no document), and registerServiceWorker()
 *   registers this same bundle URL from the page. Navigations are
 *   network-first with a cached app-shell / Arabic offline-page fallback;
 *   hashed static assets are stale-while-revalidate; API actions and blobs
 *   are never touched.
 * - InstallBanner: «ثبّت التطبيق على هاتفك» — one-tap install through
 *   beforeinstallprompt on Android/Chrome when the browser offers it, and
 *   short step-by-step instructions for iPhone Safari (Share → Add to Home
 *   Screen) and Android when no prompt is available. Hidden when already
 *   running installed/standalone, and dismissible (reappears after 14 days).
 */

export function registerServiceWorker() {
  if (!("serviceWorker" in navigator)) return;
  if (!window.isSecureContext) return;
  const register = async () => {
    const scriptUrl = import.meta.url;
    // Ask for the app-root scope first (works if the host sends
    // Service-Worker-Allowed), then fall back to the bundle's own
    // directory scope.
    try {
      await navigator.serviceWorker.register(scriptUrl, { scope: "./" });
      return;
    } catch {
      /* broader scope refused; register with the default scope */
    }
    try {
      await navigator.serviceWorker.register(scriptUrl);
    } catch {
      /* offline support is best-effort; the app works without it */
    }
  };
  if (document.readyState === "complete") {
    void register();
  } else {
    window.addEventListener("load", () => void register(), { once: true });
  }
}

interface SwExtendableEvent {
  waitUntil: (promise: Promise<unknown>) => void;
}
interface SwFetchEvent extends SwExtendableEvent {
  request: Request;
  respondWith: (response: Promise<Response>) => void;
}
interface SwGlobal {
  registration: { scope: string };
  location: { origin: string };
  skipWaiting: () => Promise<void>;
  clients: { claim: () => Promise<void> };
  addEventListener: (
    type: string,
    listener: (event: SwFetchEvent) => void,
  ) => void;
}

const OFFLINE_HTML = `<!doctype html>
<html lang="ar" dir="rtl">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />
<title>كراء كار | KRAA CAR</title>
<style>
  body { margin:0; min-height:100dvh; display:flex; align-items:center; justify-content:center;
         background:#0b1f3a; color:#f2f6fc; font-family:system-ui, Tahoma, sans-serif; padding:24px; box-sizing:border-box; }
  main { text-align:center; max-width:340px; }
  h1 { font-size:26px; margin:0 0 8px; }
  p { color:#a7b6ca; line-height:1.7; margin:0 0 20px; }
  button { background:#f59e0b; color:#231a02; border:0; border-radius:14px; padding:14px 28px;
           font-size:16px; font-weight:800; cursor:pointer; }
</style>
</head>
<body>
<main>
  <h1>كراء كار</h1>
  <p>لا يوجد اتصال بالإنترنت حالياً. تحقق من الاتصال ثم حاول مرة أخرى.</p>
  <button onclick="location.reload()">إعادة المحاولة</button>
</main>
</body>
</html>`;

/** Service-worker half of the bundle; only called with no document. */
export function installServiceWorkerHandlers() {
  const sw = self as unknown as SwGlobal;
  const CACHE = "kraa-car-shell-v1";
  // The bundle lives under assets/; the app root is one level up. If a host
  // serves it from the root, the scope already is the app root.
  const appRoot = sw.registration.scope.replace(/assets\/$/, "");

  sw.addEventListener("install", (event) => {
    event.waitUntil(
      (async () => {
        const cache = await caches.open(CACHE);
        const shell = [
          appRoot,
          `${appRoot}assets/manifest.webmanifest`,
          `${appRoot}assets/icon-192.png`,
          `${appRoot}assets/icon-512.png`,
        ];
        // Cache what we can; a missing file must not fail the install.
        await Promise.allSettled(shell.map((url) => cache.add(url)));
        await sw.skipWaiting();
      })(),
    );
  });

  sw.addEventListener("activate", (event) => {
    event.waitUntil(
      (async () => {
        const keys = await caches.keys();
        await Promise.all(
          keys.filter((key) => key !== CACHE).map((key) => caches.delete(key)),
        );
        await sw.clients.claim();
      })(),
    );
  });

  sw.addEventListener("fetch", (event) => {
    const { request } = event;
    if (request.method !== "GET") return;
    const url = new URL(request.url);
    if (url.origin !== sw.location.origin) return;
    // Live data always goes to the network untouched.
    if (url.pathname.includes("/actions") || url.pathname.includes("/blobs")) {
      return;
    }

    if (request.mode === "navigate") {
      event.respondWith(
        (async () => {
          try {
            const fresh = await fetch(request);
            const cache = await caches.open(CACHE);
            void cache.put(appRoot, fresh.clone());
            return fresh;
          } catch {
            const cache = await caches.open(CACHE);
            const cached =
              (await cache.match(appRoot)) ?? (await cache.match(request));
            if (cached) return cached;
            return new Response(OFFLINE_HTML, {
              headers: { "Content-Type": "text/html; charset=utf-8" },
            });
          }
        })(),
      );
      return;
    }

    const isStatic =
      url.pathname.includes("/assets/") ||
      ["style", "script", "image", "font"].includes(request.destination);
    if (isStatic) {
      event.respondWith(
        (async () => {
          const cache = await caches.open(CACHE);
          const cached = await cache.match(request);
          const network = fetch(request)
            .then((fresh) => {
              if (fresh.ok) void cache.put(request, fresh.clone());
              return fresh;
            })
            .catch(() => cached as Response);
          return cached ?? network;
        })(),
      );
    }
  });
}

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

const DISMISS_KEY = "installPromptDismissedAt";
const DISMISS_DAYS = 14;

function isStandalone(): boolean {
  if (window.matchMedia("(display-mode: standalone)").matches) return true;
  // iOS Safari home-screen apps report through navigator.standalone.
  return (navigator as { standalone?: boolean }).standalone === true;
}

function isIos(): boolean {
  const ua = navigator.userAgent;
  if (/iphone|ipad|ipod/i.test(ua)) return true;
  // iPadOS 13+ reports as a Mac with touch points.
  return /macintosh/i.test(ua) && navigator.maxTouchPoints > 1;
}

function isAndroid(): boolean {
  return /android/i.test(navigator.userAgent);
}

function dismissedRecently(): boolean {
  try {
    const raw = localStorage.getItem(DISMISS_KEY);
    if (!raw) return false;
    const at = Number(raw);
    return Number.isFinite(at) && Date.now() - at < DISMISS_DAYS * 24 * 60 * 60 * 1000;
  } catch {
    return false;
  }
}

export function InstallBanner() {
  const [deferred, setDeferred] = useState<BeforeInstallPromptEvent | null>(null);
  const [installed, setInstalled] = useState<boolean>(() => isStandalone());
  const [dismissed, setDismissed] = useState<boolean>(() => dismissedRecently());
  const [showSteps, setShowSteps] = useState(false);
  const ios = isIos();
  const android = isAndroid();

  useEffect(() => {
    const onPrompt = (event: Event) => {
      event.preventDefault();
      setDeferred(event as BeforeInstallPromptEvent);
    };
    const onInstalled = () => {
      setInstalled(true);
      setDeferred(null);
      try {
        localStorage.removeItem(DISMISS_KEY);
      } catch {
        /* storage unavailable */
      }
    };
    const media = window.matchMedia("(display-mode: standalone)");
    const onDisplayMode = () => {
      if (media.matches) setInstalled(true);
    };
    window.addEventListener("beforeinstallprompt", onPrompt);
    window.addEventListener("appinstalled", onInstalled);
    media.addEventListener("change", onDisplayMode);
    return () => {
      window.removeEventListener("beforeinstallprompt", onPrompt);
      window.removeEventListener("appinstalled", onInstalled);
      media.removeEventListener("change", onDisplayMode);
    };
  }, []);

  // Nothing to offer when already installed, recently dismissed, or on a
  // desktop browser that gives no install prompt (the steps are phone-only).
  if (installed || dismissed) return null;
  if (!deferred && !ios && !android) return null;

  const dismiss = () => {
    setDismissed(true);
    try {
      localStorage.setItem(DISMISS_KEY, String(Date.now()));
    } catch {
      /* storage unavailable */
    }
  };

  const install = async () => {
    if (!deferred) {
      setShowSteps((value) => !value);
      return;
    }
    await deferred.prompt();
    const choice = await deferred.userChoice.catch(() => null);
    setDeferred(null);
    if (choice?.outcome === "accepted") setInstalled(true);
  };

  const steps = ios
    ? [
        t("اضغط زر المشاركة في متصفح Safari"),
        t("اختر «إضافة إلى الشاشة الرئيسية»"),
        t("اضغط «إضافة» وسيظهر التطبيق على شاشتك"),
      ]
    : [
        t("افتح قائمة المتصفح (⋮) في الأعلى"),
        t("اختر «تثبيت التطبيق» أو «إضافة إلى الشاشة الرئيسية»"),
        t("أكّد التثبيت وسيظهر التطبيق على شاشتك"),
      ];

  return (
    <section
      aria-label={t("ثبّت التطبيق على هاتفك")}
      className="mx-auto max-w-5xl px-3 pt-3 sm:px-4"
    >
      <div className="rounded-2xl bg-[var(--navy)] p-4 text-[var(--on-navy)] shadow-sm">
        <div className="flex items-center gap-3">
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[var(--accent)] text-[var(--on-accent)]">
            <Smartphone size={22} />
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-base font-black leading-snug">
              {t("ثبّت التطبيق على هاتفك")}
            </p>
            <p className="text-[13px] font-semibold leading-snug text-white/75">
              {t("أيقونة على الشاشة الرئيسية وفتح سريع بملء الشاشة، مثل أي تطبيق")}
            </p>
          </div>
          <button
            type="button"
            aria-label={t("إخفاء دعوة التثبيت")}
            onClick={dismiss}
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-white/70 hover:bg-white/10 hover:text-white"
          >
            <X size={18} />
          </button>
        </div>
        <button
          type="button"
          onClick={() => void install()}
          aria-expanded={deferred ? undefined : showSteps}
          className="mt-3 inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[var(--accent)] px-4 py-3 text-base font-extrabold text-[var(--on-accent)] sm:w-auto sm:px-6"
        >
          <Download size={19} />
          {deferred ? t("تثبيت الآن") : t("طريقة التثبيت")}
        </button>
        {showSteps && !deferred && (
          <ol className="mt-3 space-y-2 rounded-xl bg-white/10 p-3.5 text-sm font-bold leading-relaxed">
            {steps.map((step, index) => (
              <li key={step} className="flex items-start gap-2.5">
                <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[var(--accent)] text-[13px] font-black text-[var(--on-accent)]">
                  {index + 1}
                </span>
                <span className="flex items-center gap-1.5">
                  {step}
                  {ios && index === 0 && <Share size={16} aria-hidden />}
                  {ios && index === 1 && <SquarePlus size={16} aria-hidden />}
                </span>
              </li>
            ))}
          </ol>
        )}
      </div>
    </section>
  );
}
