import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { ClipboardList } from "lucide-react";
import { api } from "./api";
import { t } from "./i18n";

const statuses = { pending: "بانتظار التأكيد", confirmed: "مؤكد", cancelled: "ملغي", completed: "مكتمل" } as const;
export function GuestTracking({ initialCode = "" }: { initialCode?: string }) {
  const [code, setCode] = useState(initialCode);
  const [active, setActive] = useState(initialCode);
  const [copyMessage, setCopyMessage] = useState("");
  const valid = /^[a-f0-9-]{36}\.[a-f0-9-]{36}$/i.test(code.trim());
  const status = useQuery({
    queryKey: ["guestBookingStatus", active],
    queryFn: () => api.getBookingStatus({ trackingCode: active }),
    enabled: active.length === 73,
    refetchInterval: 15000,
  });
  return (
    <section className="space-y-3 rounded-3xl border border-[var(--border)] bg-[var(--surface)] p-4">
      <h2 className="flex items-center gap-2 text-lg font-black"><ClipboardList size={20} />{t("تابع حالة حجزك")}</h2>
      {initialCode && <p className="text-sm text-[var(--dim)]">{t("احتفظ برمز المتابعة السري؛ يمكنك معرفة حالة حجزك دون حساب. لا تشاركه مع الآخرين.")}</p>}
      <form className="flex flex-wrap items-end gap-2" onSubmit={(event) => { event.preventDefault(); if (valid) { if (active === code.trim()) void status.refetch(); else setActive(code.trim()); } }}>
        <label className="min-w-0 flex-1 space-y-1 text-sm font-bold">{t("رمز المتابعة")}
          <input value={code} onChange={(e) => setCode(e.target.value)} maxLength={73} autoComplete="off" spellCheck={false}
            dir="ltr" className="block w-full rounded-xl border border-[var(--border)] bg-[var(--surface-alt)] px-3 py-2 text-sm" />
        </label>
        <button type="submit" disabled={!valid || status.isFetching} className="rounded-xl bg-[var(--navy)] px-4 py-2 font-bold text-[var(--on-navy)] disabled:opacity-50">{t("تحقق")}</button>
        {initialCode && <button type="button" className="rounded-xl border border-[var(--border)] px-3 py-2 text-sm font-bold" onClick={() => {
          if (!navigator.clipboard) { setCopyMessage(t("حدد الرمز وانسخه يدوياً")); return; }
          void navigator.clipboard.writeText(initialCode).then(() => setCopyMessage(t("تم نسخ الرمز"))).catch(() => setCopyMessage(t("حدد الرمز وانسخه يدوياً")));
        }}>{t("نسخ الرمز")}</button>}
      </form>
      {copyMessage && <p role="status" className="text-sm">{copyMessage}</p>}
      {active && <div aria-live="polite" className="rounded-xl bg-[var(--surface-alt)] p-3 text-sm">
        {status.isPending ? t("جارٍ التحقق…") : status.isError ? t("تعذر التحقق من حالة الحجز، حاول مجدداً") : !status.data?.booking
          ? t("لم نجد حجزاً بهذا الرمز")
          : <><p className="font-bold">#{status.data.booking.id} · {status.data.booking.carName} · {status.data.booking.companyName}</p><p className="mt-1 text-base font-black">{t(statuses[status.data.booking.status])}</p></>}
      </div>}
    </section>
  );
}
