import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import { Check, FlipHorizontal2, ImageOff, RotateCw, Trash2, X } from "lucide-react";
import { t } from "./i18n";

/**
 * Car photo editor: crop to several aspect ratios, drag to position,
 * pinch / slider / wheel zoom, rotate, flip horizontally, and adjust
 * brightness, contrast and saturation. The preview transform and the
 * canvas export use the exact same transform sequence, so what the
 * company sees is what gets saved. The exported JPEG still goes through
 * the plan image limits afterwards (processImage in App.tsx).
 */

const ASPECTS: { key: string; label: string; ratio: number | null }[] = [
  { key: "original", label: "الأصلية", ratio: null },
  { key: "1:1", label: "1:1", ratio: 1 },
  { key: "4:3", label: "4:3", ratio: 4 / 3 },
  { key: "3:2", label: "3:2", ratio: 3 / 2 },
  { key: "16:9", label: "16:9", ratio: 16 / 9 },
  { key: "3:4", label: "3:4", ratio: 3 / 4 },
];

export function ImageEditor({
  file,
  onApply,
  onUseOriginal,
  onRemove,
  onClose,
}: {
  file: File;
  onApply: (edited: File) => void;
  onUseOriginal: () => void;
  onRemove: () => void;
  onClose: () => void;
}) {
  const [bitmap, setBitmap] = useState<ImageBitmap | null>(null);
  const [loadError, setLoadError] = useState("");
  const [aspectKey, setAspectKey] = useState("original");
  const [rotation, setRotation] = useState(0); // 0 | 90 | 180 | 270
  const [flip, setFlip] = useState(false);
  const [zoom, setZoom] = useState(1);
  const [offset, setOffset] = useState({ x: 0, y: 0 });
  const [brightness, setBrightness] = useState(100);
  const [contrast, setContrast] = useState(100);
  const [saturation, setSaturation] = useState(100);
  const [frameW, setFrameW] = useState(0);
  const [applying, setApplying] = useState(false);
  const frameRef = useRef<HTMLDivElement | null>(null);
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const pinch = useRef<{ dist: number; zoom: number } | null>(null);
  const urlRef = useRef("");

  useEffect(() => {
    let alive = true;
    createImageBitmap(file)
      .then((bmp) => {
        if (alive) setBitmap(bmp);
      })
      .catch(() => {
        if (alive) setLoadError(t("تعذر فتح الصورة، جرّب صورة أخرى"));
      });
    urlRef.current = URL.createObjectURL(file);
    return () => {
      alive = false;
      URL.revokeObjectURL(urlRef.current);
    };
  }, [file]);

  useEffect(() => {
    const el = frameRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setFrameW(el.clientWidth));
    ro.observe(el);
    setFrameW(el.clientWidth);
    return () => ro.disconnect();
  }, [bitmap]);

  const iw = bitmap?.width ?? 0;
  const ih = bitmap?.height ?? 0;
  const rotated = rotation % 180 !== 0;
  const rw = rotated ? ih : iw; // displayed (rotated) natural size
  const rh = rotated ? iw : ih;
  const aspect = ASPECTS.find((a) => a.key === aspectKey) ?? ASPECTS[0]!;
  const ratio = aspect.ratio ?? (rw > 0 && rh > 0 ? rw / rh : 4 / 3);
  const frameH = frameW > 0 ? frameW / ratio : 0;
  const cover = rw > 0 && rh > 0 && frameW > 0 ? Math.max(frameW / rw, frameH / rh) : 1;
  const scale = cover * zoom;

  function clampOffset(o: { x: number; y: number }, z: number) {
    const s = cover * z;
    const maxX = Math.max(0, (rw * s) / 2 - frameW / 2);
    const maxY = Math.max(0, (rh * s) / 2 - frameH / 2);
    return {
      x: Math.min(maxX, Math.max(-maxX, o.x)),
      y: Math.min(maxY, Math.max(-maxY, o.y)),
    };
  }

  // Keep the image covering the frame whenever geometry changes.
  useEffect(() => {
    setOffset((o) => clampOffset(o, zoom));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [aspectKey, rotation, frameW, bitmap]);

  function onPointerDown(e: ReactPointerEvent<HTMLDivElement>) {
    (e.target as HTMLElement).setPointerCapture?.(e.pointerId);
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointers.current.size === 2) {
      const [a, b] = [...pointers.current.values()];
      if (a && b) pinch.current = { dist: Math.hypot(a.x - b.x, a.y - b.y), zoom };
    }
  }
  function onPointerMove(e: ReactPointerEvent<HTMLDivElement>) {
    const prev = pointers.current.get(e.pointerId);
    if (!prev) return;
    const dx = e.clientX - prev.x;
    const dy = e.clientY - prev.y;
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointers.current.size === 2 && pinch.current) {
      const [a, b] = [...pointers.current.values()];
      if (a && b && pinch.current.dist > 0) {
        const dist = Math.hypot(a.x - b.x, a.y - b.y);
        const z = Math.min(3, Math.max(1, pinch.current.zoom * (dist / pinch.current.dist)));
        setZoom(z);
        setOffset((o) => clampOffset({ x: o.x + dx / 2, y: o.y + dy / 2 }, z));
      }
    } else if (pointers.current.size === 1) {
      setOffset((o) => clampOffset({ x: o.x + dx, y: o.y + dy }, zoom));
    }
  }
  function onPointerUp(e: ReactPointerEvent<HTMLDivElement>) {
    pointers.current.delete(e.pointerId);
    if (pointers.current.size < 2) pinch.current = null;
  }

  async function apply() {
    if (!bitmap || frameW === 0 || applying) return;
    setApplying(true);
    try {
      // Export at the crop's natural resolution, capped at 2560px; the
      // plan limits are applied again on save.
      let outW = Math.max(1, Math.round(frameW / scale));
      let outH = Math.max(1, Math.round(frameH / scale));
      const cap = 2560 / Math.max(outW, outH);
      if (cap < 1) {
        outW = Math.max(1, Math.round(outW * cap));
        outH = Math.max(1, Math.round(outH * cap));
      }
      const k = outW / frameW;
      const canvas = document.createElement("canvas");
      canvas.width = outW;
      canvas.height = outH;
      const ctx = canvas.getContext("2d");
      if (!ctx) throw new Error("no 2d context");
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, 0, outW, outH);
      const filter = `brightness(${brightness}%) contrast(${contrast}%) saturate(${saturation}%)`;
      const filterSupported = typeof ctx.filter === "string";
      if (filterSupported) ctx.filter = filter;
      ctx.scale(k, k);
      ctx.translate(frameW / 2 + offset.x, frameH / 2 + offset.y);
      ctx.rotate((rotation * Math.PI) / 180);
      ctx.scale(flip ? -1 : 1, 1);
      ctx.drawImage(bitmap, (-iw * scale) / 2, (-ih * scale) / 2, iw * scale, ih * scale);
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      if (!filterSupported && (brightness !== 100 || contrast !== 100 || saturation !== 100)) {
        adjustPixels(ctx, outW, outH, brightness, contrast, saturation);
      }
      const blob = await new Promise<Blob | null>((resolve) =>
        canvas.toBlob(resolve, "image/jpeg", 0.92),
      );
      if (!blob) throw new Error("encode failed");
      onApply(new File([blob], "car.jpg", { type: "image/jpeg" }));
    } catch {
      setLoadError(t("تعذر تعديل الصورة، جرّب صورة أخرى"));
      setApplying(false);
    }
  }

  const sliderCls = "w-full accent-[var(--accent)]";
  const chipCls = (active: boolean) =>
    `rounded-xl border px-3 py-2 text-sm font-extrabold ${
      active
        ? "border-[var(--accent)] bg-[var(--accent)] text-[var(--on-accent)]"
        : "border-[var(--border)] bg-[var(--surface)] text-[var(--text)]"
    }`;
  const toolBtn =
    "inline-flex items-center justify-center gap-2 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 py-2.5 text-sm font-bold text-[var(--text)]";

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={t("تعديل الصورة")}
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/60 sm:items-center"
    >
      <div className="max-h-[94dvh] w-full max-w-lg overflow-y-auto rounded-t-3xl bg-[var(--bg)] p-4 pb-safe sm:rounded-3xl">
        <div className="mb-3 flex items-center justify-between gap-3">
          <h3 className="text-lg font-extrabold text-[var(--text)]">{t("تعديل الصورة")}</h3>
          <button type="button" aria-label={t("إلغاء")} className={toolBtn} onClick={onClose}>
            <X size={18} />
          </button>
        </div>

        {loadError ? (
          <p className="rounded-2xl bg-[var(--surface)] p-4 text-sm font-bold text-[var(--red)]">{loadError}</p>
        ) : !bitmap ? (
          <p className="rounded-2xl bg-[var(--surface)] p-4 text-sm font-bold text-[var(--dim)]">
            {t("جارٍ فتح الصورة…")}
          </p>
        ) : (
          <>
            <div
              ref={frameRef}
              role="img"
              aria-label={t("معاينة صورة السيارة")}
              className="relative w-full touch-none select-none overflow-hidden rounded-2xl bg-[var(--navy)]"
              style={{ height: frameH > 0 ? frameH : undefined, aspectRatio: frameH > 0 ? undefined : "4 / 3" }}
              onPointerDown={onPointerDown}
              onPointerMove={onPointerMove}
              onPointerUp={onPointerUp}
              onPointerCancel={onPointerUp}
              onWheel={(e) => {
                const z = Math.min(3, Math.max(1, zoom * (e.deltaY < 0 ? 1.08 : 0.92)));
                setZoom(z);
                setOffset((o) => clampOffset(o, z));
              }}
            >
              <img
                src={urlRef.current}
                alt=""
                draggable={false}
                className="pointer-events-none absolute max-w-none"
                style={{
                  left: "50%",
                  top: "50%",
                  width: iw * scale,
                  height: ih * scale,
                  transformOrigin: "0 0",
                  transform: `translate(${offset.x}px, ${offset.y}px) rotate(${rotation}deg) scale(${flip ? -1 : 1}, 1) translate(-50%, -50%)`,
                  filter: `brightness(${brightness}%) contrast(${contrast}%) saturate(${saturation}%)`,
                }}
              />
            </div>
            <p className="mt-2 text-center text-xs font-semibold text-[var(--dim)]">
              {t("اسحب الصورة لتحريكها داخل الإطار، وقرّب بإصبعين أو بالمنزلق للتكبير")}
            </p>

            <div className="mt-4 space-y-4">
              <div>
                <span className="mb-2 block text-sm font-bold text-[var(--text)]">{t("قص الصورة")}</span>
                <div className="flex flex-wrap gap-2">
                  {ASPECTS.map((a) => (
                    <button
                      key={a.key}
                      type="button"
                      aria-pressed={aspectKey === a.key}
                      className={chipCls(aspectKey === a.key)}
                      onClick={() => setAspectKey(a.key)}
                    >
                      {a.ratio === null ? t(a.label) : a.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  className={toolBtn}
                  onClick={() => {
                    setRotation((r) => (r + 90) % 360);
                    setOffset({ x: 0, y: 0 });
                  }}
                >
                  <RotateCw size={16} /> {t("تدوير")}
                </button>
                <button
                  type="button"
                  aria-pressed={flip}
                  className={toolBtn}
                  onClick={() => setFlip((f) => !f)}
                >
                  <FlipHorizontal2 size={16} /> {t("قلب أفقي")}
                </button>
                <button
                  type="button"
                  className={toolBtn}
                  onClick={() => {
                    setZoom(1);
                    setOffset({ x: 0, y: 0 });
                    setBrightness(100);
                    setContrast(100);
                    setSaturation(100);
                  }}
                >
                  {t("إعادة تعيين")}
                </button>
              </div>

              {(
                [
                  { label: "تكبير", value: Math.round(zoom * 100), min: 100, max: 300, set: (v: number) => { const z = v / 100; setZoom(z); setOffset((o) => clampOffset(o, z)); } },
                  { label: "السطوع", value: brightness, min: 50, max: 150, set: setBrightness },
                  { label: "التباين", value: contrast, min: 50, max: 150, set: setContrast },
                  { label: "تشبع الألوان", value: saturation, min: 0, max: 200, set: setSaturation },
                ] as const
              ).map((s) => (
                <label key={s.label} className="block">
                  <span className="mb-1 flex items-center justify-between text-sm font-bold text-[var(--text)]">
                    {t(s.label)}
                    <span className="text-xs font-extrabold text-[var(--dim)]">{s.value}%</span>
                  </span>
                  <input
                    type="range"
                    aria-label={t(s.label)}
                    className={sliderCls}
                    min={s.min}
                    max={s.max}
                    value={s.value}
                    onChange={(e) => s.set(Number(e.target.value))}
                  />
                </label>
              ))}
            </div>
          </>
        )}

        <div className="mt-5 space-y-2">
          <button
            type="button"
            disabled={!bitmap || applying}
            className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[var(--accent)] px-5 py-3 text-base font-extrabold text-[var(--on-accent)] disabled:opacity-50"
            onClick={apply}
          >
            <Check size={18} /> {applying ? t("جارٍ الحفظ…") : t("تطبيق التعديلات")}
          </button>
          <div className="flex flex-wrap gap-2">
            <button type="button" className={`${toolBtn} flex-1`} onClick={onUseOriginal}>
              <ImageOff size={16} /> {t("استعمال الصورة دون تعديل")}
            </button>
            <button
              type="button"
              className="inline-flex flex-1 items-center justify-center gap-2 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 py-2.5 text-sm font-bold text-[var(--red)]"
              onClick={onRemove}
            >
              <Trash2 size={16} /> {t("إزالة الصورة")}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

/** Brightness/contrast/saturation fallback where ctx.filter is missing. */
function adjustPixels(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  brightness: number,
  contrast: number,
  saturation: number,
) {
  const img = ctx.getImageData(0, 0, width, height);
  const d = img.data;
  const b = brightness / 100;
  const c = contrast / 100;
  const s = saturation / 100;
  for (let i = 0; i < d.length; i += 4) {
    let r = (d[i] ?? 0) * b;
    let g = (d[i + 1] ?? 0) * b;
    let bl = (d[i + 2] ?? 0) * b;
    r = (r - 127.5) * c + 127.5;
    g = (g - 127.5) * c + 127.5;
    bl = (bl - 127.5) * c + 127.5;
    const gray = 0.2126 * r + 0.7152 * g + 0.0722 * bl;
    d[i] = gray + (r - gray) * s;
    d[i + 1] = gray + (g - gray) * s;
    d[i + 2] = gray + (bl - gray) * s;
  }
  ctx.putImageData(img, 0, 0);
}
