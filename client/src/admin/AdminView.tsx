import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";


import { Banknote, Car, CheckCircle2, ClipboardList, Crown, Eye, EyeOff, LayoutDashboard, MessageCircle, Phone, Store, Trash2, XCircle } from "lucide-react";


import { api } from "../api";
import { currencyName, money, num, t } from "../i18n";
import { type State, type CarT, type AdminCompanyT, type BookingT, COMPANY_STATUS, fmtDateTime, waLink, errMsg, inputCls, primaryBtn, navyBtn, ghostBtn, Field, locationLabel, CurrencySelect, PhoneField, Notice, Badge, PlanBadge, MAJOR_CURRENCIES, Stars, BookingCard, reasonLabel, FIELDS } from "../App";

const REPORT_STATUS: Record<string, string> = {
  open: "جديد",
  kept: "التعليق مستمر",
  resolved: "تم الحل",
  rejected: "مرفوض",
};

export function AdminView({ state }: { state: State }) {
  const queryClient = useQueryClient();
  const [error, setError] = useState("");
  const report = useMutation({
    mutationFn: (args: { reportId: number; decision: "resolved" | "kept" | "rejected" }) => api.adminResolveReport(args),
    onSuccess: () => { queryClient.invalidateQueries({ queryKey: ["state"] }); setNotice(t("تم تحديث البلاغ")); },
    onError: (e) => setError(errMsg(e)),
  });
  const [notice, setNotice] = useState("");
  const [deleteCompanyId, setDeleteCompanyId] = useState<number | null>(null);
  const [section, setSection] = useState<"companies" | "bookings" | "cars" | "reviews" | "recoveries" | "reports" | "settings">("companies");
  const [issuedCodes, setIssuedCodes] = useState<Record<number, { code: string; expiresAt: string }>>({});

  const invalidate = () => { queryClient.invalidateQueries({ queryKey: ["state"] }); queryClient.invalidateQueries({ queryKey: ["availability"] }); };

  const companyAction = useMutation({
    mutationFn: (args: { companyId: number; action: "approve" | "reject" | "suspend" | "extend" | "expire" }) =>
      api.adminSetCompanyStatus(args),
    onSuccess: () => { invalidate(); setNotice(t("تم تحديث حالة الشركة")); },
    onError: (e) => setError(errMsg(e)),
  });
  const verification = useMutation({
    mutationFn: (args: {companyId: number; businessRegistration: string; verified: boolean}) => api.adminSetCompanyVerification(args),
    onSuccess: () => { invalidate(); setNotice(t("تم تحديث توثيق الشركة")); },
    onError: (e) => setError(errMsg(e)),
  });
  const deleteCompany = useMutation({
    mutationFn: (companyId: number) => api.adminDeleteCompany({ companyId }),
    onSuccess: () => { invalidate(); setDeleteCompanyId(null); setNotice(t("حُذفت الشركة وسياراتها وحجوزاتها")); },
    onError: (e) => setError(errMsg(e)),
  });
  const bookingAction = useMutation({
    mutationFn: async (args: { bookingId: number; status?: BookingT["status"]; del?: boolean }) => {
      if (args.del) {
        return api.deleteBooking({ companyPhone: "", companyPassword: "", bookingId: args.bookingId });
      }
      return api.updateBookingStatus({
        companyPhone: "",
        companyPassword: "",
        bookingId: args.bookingId,
        status: args.status ?? "pending",
      });
    },
    onSuccess: () => { invalidate(); setNotice(t("تم تحديث الحجز")); },
    onError: (e) => setError(errMsg(e)),
  });
  const deleteCar = useMutation({
    mutationFn: (car: CarT) =>
      api.deleteCar({ companyPhone: "", companyPassword: "", companyId: car.companyId, carId: car.id }),
    onSuccess: () => { invalidate(); setNotice(t("حُذفت السيارة")); },
    onError: (e) => setError(errMsg(e)),
  });
  const issueRecovery = useMutation({
    mutationFn: (recoveryId: number) => api.adminIssueRecoveryCode({ recoveryId }),
    onSuccess: (res, recoveryId) => {
      setIssuedCodes((prev) => ({
        ...prev,
        [recoveryId]: { code: res.code, expiresAt: res.expiresAt },
      }));
      invalidate();
      setNotice(t("أُصدر رمز الاستعادة — أرسله الآن عبر واتساب، صلاحيته 15 دقيقة."));
    },
    onError: (e) => setError(errMsg(e)),
  });
  const dismissRecovery = useMutation({
    mutationFn: (recoveryId: number) => api.adminDismissRecovery({ recoveryId }),
    onSuccess: () => { invalidate(); setNotice(t("أُلغي طلب الاستعادة")); },
    onError: (e) => setError(errMsg(e)),
  });
  const moderateReview = useMutation({
    mutationFn: (args: { reviewId: number; action: "hide" | "show" | "delete" }) =>
      api.adminModerateReview(args),
    onSuccess: () => { invalidate(); setNotice(t("تم تحديث التقييم")); },
    onError: (e) => setError(errMsg(e)),
  });

  const pending = state.adminCompanies.filter((c) => c.status === "pending");
  const approved = state.adminCompanies.filter((c) => c.status === "approved");
  const pendingBookings = state.adminBookings.filter((b) => b.status === "pending").length;
  const revenueByCurrency = new Map<string, number>();
  for (const b of state.adminBookings) {
    if (b.status === "confirmed" || b.status === "completed") {
      revenueByCurrency.set(b.currency, (revenueByCurrency.get(b.currency) ?? 0) + b.total);
    }
  }
  const revenueLabel =
    revenueByCurrency.size === 0
      ? money(0, state.settings.subscriptionCurrency)
      : Array.from(revenueByCurrency.entries())
          .map(([currency, total]) => money(total, currency))
          .join(" · ");

  const renderCompany = (c: AdminCompanyT) => {
              const st = COMPANY_STATUS[c.status] ?? COMPANY_STATUS.pending!;
              const expired =
                c.status === "approved" &&
                c.subscriptionExpiresAt !== null &&
                new Date(c.subscriptionExpiresAt).getTime() < Date.now();
              return (
                <article key={c.id} className="space-y-3 rounded-3xl border border-[var(--border)] bg-[var(--surface)] p-4 shadow-sm">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <h2 className="text-lg font-extrabold text-[var(--text)]">{c.name}</h2>
                      <p className="text-sm font-semibold text-[var(--dim)]">
                        {c.ownerName} · {locationLabel(c.city, c.country)} {" "}{t("· سجلت")}{" "}{fmtDateTime(c.createdAt)}
                      </p>
                    </div>
                    <div className="flex flex-col items-end gap-1.5">
                      <span className={`rounded-full px-3 py-1 text-xs font-extrabold ${expired ? "bg-red-100 text-red-700" : st.cls}`}>
                        {expired ? t("اشتراك مدفوع منتهٍ (مجاني الآن)") : t(st.label)}
                      </span>
                      <PlanBadge plan={c.plan} />
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-x-4 gap-y-1.5 text-sm font-semibold text-[var(--dim)]">
                    <span>{t("الهاتف:")}{" "}{c.phone}</span>
                    <span>{t("السيارات:")}{" "}{c.publishedCarCount} {" "}{t("منشورة /")}{" "}{c.carCount} {" "}{t("كلها")}</span>
                    <span>{t("حجوزات مكتملة:")}{" "}{c.completedBookings}</span>
                    <span>
                      {t("الاشتراك حتى:")}{" "}
                      {c.subscriptionExpiresAt ? fmtDateTime(c.subscriptionExpiresAt) : t("غير مفعّل")}
                    </span>
                    {c.email && <span>{t("البريد:")}{" "}{c.email}</span>}
                    <span>{t("رقم السجل التجاري (خاص بالإدارة)")}: {c.businessRegistration || "—"}</span>
                    <span>{t("عنوان الاستلام العام للوكالة")}: {c.pickupAddress || "—"}</span>
                    <span className={c.paymentReference ? "text-[var(--green)]" : ""}>
                      {t("مرجع الدفع:")}{" "}{c.paymentReference || t("لم يُدخل بعد")}
                    </span>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <a className={ghostBtn} href={`tel:${c.phone}`} aria-label={t("الاتصال بـ{0}", c.name)}>
                      <Phone size={16} /> {" "}{t("اتصال")}{" "}</a>
                    <a
                      className={ghostBtn}
                      href={waLink(c.whatsapp || c.phone, t("مرحباً {0}، بخصوص اشتراككم في منصة تأجير السيارات", c.name))}
                      target="_blank"
                      rel="noreferrer"
                      aria-label={t("مراسلة {0} واتساب", c.name)}
                    >
                      <MessageCircle size={16} /> {" "}{t("واتساب")}{" "}</a>
                  </div>
                  <div className="space-y-2 rounded-xl bg-[var(--surface-alt)] p-3 text-sm">
                    <p className="font-bold">{c.verifiedAt ? t("تم توثيق هوية الشركة") : t("لم يتم توثيق الهوية بعد")}</p>
                    {c.status === "approved" && !c.verifiedAt && <button type="button" className={ghostBtn}
                      disabled={!c.businessRegistration || !c.ownerName || !c.country || !c.pickupAddress || verification.isPending}
                      onClick={() => { if (window.confirm(t("هل تحققت فعلاً من السجل التجاري وهوية الشركة وعنوانها باستخدام مصدر موثوق؟"))) verification.mutate({companyId: c.id, businessRegistration: c.businessRegistration, verified: true}); }}>
                      {t("تأكيد مراجعة الهوية والسجل")}
                    </button>}
                    {c.verifiedAt && <button type="button" className={ghostBtn} disabled={verification.isPending} onClick={() => verification.mutate({companyId:c.id,businessRegistration:c.businessRegistration,verified:false})}>{t("إلغاء التوثيق")}</button>}
                  </div>
                  <div className="flex flex-wrap gap-2 border-t border-[var(--border)] pt-3">
                    {c.status === "pending" && (
                      <>
                        <button
                          type="button"
                          className={primaryBtn}
                          disabled={companyAction.isPending}
                          onClick={() => companyAction.mutate({ companyId: c.id, action: "approve" })}
                        >
                          <CheckCircle2 size={18} /> {" "}{t("اعتماد بالباقة المجانية")}{" "}</button>
                        <button
                          type="button"
                          className={navyBtn}
                          disabled={companyAction.isPending}
                          onClick={() => companyAction.mutate({ companyId: c.id, action: "extend" })}
                        >
                          <Crown size={18} /> {" "}{t("اعتماد + تفعيل المدفوعة")}{" "}{state.settings.subscriptionDays} {" "}{t("يوماً")}{" "}</button>
                        <button
                          type="button"
                          className={ghostBtn}
                          disabled={companyAction.isPending}
                          onClick={() => companyAction.mutate({ companyId: c.id, action: "reject" })}
                        >
                          <XCircle size={16} /> {" "}{t("رفض")}{" "}</button>
                      </>
                    )}
                    {c.status === "approved" && (
                      <>
                        <button
                          type="button"
                          className={primaryBtn}
                          disabled={companyAction.isPending}
                          onClick={() => companyAction.mutate({ companyId: c.id, action: "extend" })}
                        >
                          <Banknote size={18} />{" "}
                          {c.plan === "paid"
                            ? t("تمديد المدفوعة {0} يوماً", state.settings.subscriptionDays)
                            : t("تفعيل المدفوعة {0} يوماً", state.settings.subscriptionDays)}
                        </button>
                        {c.plan === "paid" && (
                          <button
                            type="button"
                            className={ghostBtn}
                            disabled={companyAction.isPending}
                            onClick={() => companyAction.mutate({ companyId: c.id, action: "expire" })}
                          >
                            {t("إنهاء المدفوعة (رجوع للمجانية)")}{" "}</button>
                        )}
                        <button
                          type="button"
                          className={ghostBtn}
                          disabled={companyAction.isPending}
                          onClick={() => companyAction.mutate({ companyId: c.id, action: "suspend" })}
                        >
                          {t("إيقاف")}{" "}</button>
                      </>
                    )}
                    {(c.status === "suspended" || c.status === "rejected") && (
                      <button
                        type="button"
                        className={primaryBtn}
                        disabled={companyAction.isPending}
                        onClick={() => companyAction.mutate({ companyId: c.id, action: "approve" })}
                      >
                        <CheckCircle2 size={18} /> {" "}{t("إعادة تفعيل بالباقة المجانية")}{" "}</button>
                    )}
                    {deleteCompanyId === c.id ? (
                      <>
                        <button
                          type="button"
                          className="inline-flex items-center gap-2 rounded-xl bg-[var(--red)] px-4 py-2.5 text-sm font-extrabold text-white disabled:opacity-50"
                          disabled={deleteCompany.isPending}
                          onClick={() => deleteCompany.mutate(c.id)}
                        >
                          {t("تأكيد حذف الشركة نهائياً")}{" "}</button>
                        <button type="button" className={ghostBtn} onClick={() => setDeleteCompanyId(null)}>
                          {t("تراجع")}{" "}</button>
                      </>
                    ) : (
                      <button type="button" className={ghostBtn} onClick={() => setDeleteCompanyId(c.id)}>
                        <Trash2 size={16} /> {" "}{t("حذف")}{" "}</button>
                    )}
                  </div>
                </article>
              );
  };

  return (
    <div className="mx-auto max-w-5xl space-y-4 px-4 pt-5">
      <h1 className="flex items-center gap-2 text-2xl font-black text-[var(--text)]">
        <LayoutDashboard size={26} /> {" "}{t("إدارة المنصة")}{" "}</h1>
      {error && <Notice kind="error">{error}</Notice>}
      {notice && <Notice kind="success">{notice}</Notice>}
      <section
        aria-label={t("طلبات بانتظار الموافقة")}
        className={`space-y-3 rounded-3xl border-2 p-4 ${
          pending.length > 0
            ? "border-[var(--accent)] bg-amber-50 dark:bg-amber-950/50"
            : "border-[var(--border)] bg-[var(--surface)]"
        }`}
      >
        <h2 className="flex flex-wrap items-center gap-2 text-xl font-black text-[var(--text)]">
          <ClipboardList size={24} />
          {t("طلبات بانتظار الموافقة")}
          <span
            aria-label={t("{0} طلب بانتظار الموافقة", pending.length)}
            className={`rounded-full px-3 py-0.5 text-base font-black ${
              pending.length > 0
                ? "bg-[var(--red)] text-white"
                : "bg-[var(--surface-alt)] text-[var(--dim)]"
            }`}
          >
            {num(pending.length)}
          </span>
        </h2>
        {pending.length === 0 ? (
          <p className="text-sm font-bold text-[var(--dim)]">
            {t("لا طلبات شركات بانتظار الموافقة الآن. طلبات الشركات الجديدة ستظهر هنا فور تسجيلها.")}
          </p>
        ) : (
          <>
            <p className="text-sm font-bold leading-7 text-[var(--dim)]">
              {t("اعتمد كل شركة بالباقة المجانية، أو تحقق من مرجع الدفع وفعّل باقتها المدفوعة، أو ارفض الطلب.")}
            </p>
            {pending.map(renderCompany)}
          </>
        )}
        <p className="border-t border-[var(--border)] pt-3 text-sm font-semibold leading-7 text-[var(--dim)]">
          {t("الزوار لا يحتاجون حساباً ولا موافقة: يتصفحون ويحجزون كضيوف بالاسم ورقم الهاتف. الموافقة للشركات فقط.")}
        </p>
      </section>
      <div className="grid grid-cols-2 gap-2 text-center md:grid-cols-5">
        {[
          [num(state.adminCompanies.length), t("شركة مسجلة")],
          [num(approved.length), t("شركة معتمدة")],
          [num(state.adminCars.length), t("سيارة")],
          [num(pendingBookings), t("طلب حجز جديد")],
          [revenueLabel, t("قيمة حجوزات مؤكدة")],
        ].map(([v, l]) => (
          <div key={l} className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] px-2 py-3">
            <div className="text-xl font-black text-[var(--text)]">{v}</div>
            <div className="text-xs font-bold text-[var(--dim)]">{l}</div>
          </div>
        ))}
      </div>

      <div className="grid grid-cols-4 gap-2 rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-1.5 sm:grid-cols-7">
        {(
          [
            ["companies", t("الشركات")],
            ["bookings", t("الحجوزات")],
            ["cars", t("السيارات")],
            ["reviews", t("التقييمات")],
            ["recoveries", t("استعادة الحساب")],
            ["reports", t("البلاغات")],
            ["settings", t("الإعدادات")],
          ] as const
        ).map(([v, l]) => (
          <button
            key={v}
            type="button"
            aria-pressed={section === v}
            onClick={() => setSection(v)}
            className={`rounded-xl px-1 py-2.5 text-sm font-extrabold ${section === v ? "bg-[var(--navy)] text-[var(--on-navy)]" : "text-[var(--dim)]"}`}
          >
            {l}
          </button>
        ))}
      </div>

      {section === "companies" && (
        <div className="space-y-4">
          {state.adminCompanies.length === 0 ? (
            <div className="space-y-3 rounded-3xl border border-dashed border-[var(--border)] bg-[var(--surface)] px-5 py-10 text-center">
              <Store size={52} className="mx-auto text-[var(--dim)]" strokeWidth={1.2} />
              <h2 className="text-lg font-extrabold text-[var(--text)]">{t("لا شركات مسجلة بعد")}</h2>
              <p className="text-sm font-semibold leading-7 text-[var(--dim)]">
                {t("شارك رابط المنصة مع شركات الكراء لينشئوا حساب شركة من زر «سجّل شركتك» (مجاني حتى")}{" "}{state.settings.freeCarLimit} {" "}{t("سيارات، أو مدفوع")}{" "}
                {money(state.settings.subscriptionFee, state.settings.subscriptionCurrency)} / {state.settings.subscriptionDays} {" "}{t("يوماً)، وستظهر طلباتهم هنا للاعتماد وتفعيل الاشتراك بعد التحقق من الدفع.")}{" "}</p>
            </div>
          ) : (
            state.adminCompanies
              .filter((c) => c.status !== "pending")
              .map(renderCompany)          )}
        </div>
      )}

      {section === "bookings" && (
        <div className="space-y-4">
          {state.adminBookings.length === 0 ? (
            <p className="rounded-3xl border border-dashed border-[var(--border)] bg-[var(--surface)] px-5 py-10 text-center text-sm font-bold text-[var(--dim)]">
              {t("لا حجوزات على المنصة بعد.")}{" "}</p>
          ) : (
            state.adminBookings.map((b) => (
              <BookingCard
                key={b.id}
                booking={b}
                canManage
                busy={bookingAction.isPending}
                onStatus={(status) => bookingAction.mutate({ bookingId: b.id, status })}
                onDelete={() => bookingAction.mutate({ bookingId: b.id, del: true })}
              />
            ))
          )}
        </div>
      )}

      {section === "cars" && (
        <div className="space-y-3">
          {state.adminCars.length === 0 ? (
            <p className="rounded-3xl border border-dashed border-[var(--border)] bg-[var(--surface)] px-5 py-10 text-center text-sm font-bold text-[var(--dim)]">
              {t("لا سيارات على المنصة بعد.")}{" "}</p>
          ) : (
            state.adminCars.map((car) => (
              <article key={car.id} className="flex items-center gap-3 rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-3 shadow-sm">
                {car.image ? (
                  <img src={car.image} alt={car.name} className="h-16 w-24 shrink-0 rounded-xl object-cover" />
                ) : (
                  <div className="flex h-16 w-24 shrink-0 items-center justify-center rounded-xl bg-[var(--navy)] text-[var(--accent)]">
                    <Car size={30} />
                  </div>
                )}
                <div className="min-w-0 flex-1">
                  <h3 className="truncate text-base font-extrabold text-[var(--text)]">{car.name}</h3>
                  <p className="text-sm font-semibold text-[var(--dim)]">
                    {car.companyName} · {locationLabel(car.city, car.companyCountry)} · {money(car.dailyPrice, car.companyCurrency)}{t("/يوم ·")}{" "}
                    {car.available ? t("متاحة") : t("غير متاحة")}
                  </p>
                </div>
                <button
                  type="button"
                  className={ghostBtn}
                  aria-label={t("حذف سيارة {0}", car.name)}
                  disabled={deleteCar.isPending}
                  onClick={() => deleteCar.mutate(car)}
                >
                  <Trash2 size={16} /> {" "}{t("حذف")}{" "}</button>
              </article>
            ))
          )}
        </div>
      )}

      {section === "reviews" && (
        <div className="space-y-3">
          {state.adminReviews.length === 0 ? (
            <p className="rounded-3xl border border-dashed border-[var(--border)] bg-[var(--surface)] px-5 py-10 text-center text-sm font-bold text-[var(--dim)]">
              {t("لا تقييمات على المنصة بعد. تظهر هنا تقييمات الزبائن بعد إتمام حجوزاتهم، ويمكنك إخفاء أو حذف أي تقييم مسيء.")}{" "}
            </p>
          ) : (
            state.adminReviews.map((r) => (
              <article
                key={r.id}
                className={`space-y-2 rounded-3xl border border-[var(--border)] bg-[var(--surface)] p-4 shadow-sm ${r.hidden ? "opacity-60" : ""}`}
              >
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-extrabold text-[var(--text)]">{r.customerName}</span>
                  <Stars value={r.stars} size={14} />
                  {r.hidden && <Badge tone="red">{t("مخفي")}</Badge>}
                  <span className="text-xs font-semibold text-[var(--dim)]">
                    {r.companyName} · {r.carName} · {t("حجز #{0}", r.bookingId)} ·{" "}
                    {fmtDateTime(r.createdAt)}
                  </span>
                </div>
                {r.comment && (
                  <p className="text-sm font-semibold leading-6 text-[var(--dim)]">{r.comment}</p>
                )}
                <div className="flex flex-wrap gap-2 border-t border-[var(--border)] pt-3">
                  {r.hidden ? (
                    <button
                      type="button"
                      className={ghostBtn}
                      disabled={moderateReview.isPending}
                      onClick={() => moderateReview.mutate({ reviewId: r.id, action: "show" })}
                    >
                      <Eye size={16} /> {t("إظهار التقييم")}
                    </button>
                  ) : (
                    <button
                      type="button"
                      className={ghostBtn}
                      disabled={moderateReview.isPending}
                      onClick={() => moderateReview.mutate({ reviewId: r.id, action: "hide" })}
                    >
                      <EyeOff size={16} /> {t("إخفاء التقييم")}
                    </button>
                  )}
                  <button
                    type="button"
                    className={ghostBtn}
                    disabled={moderateReview.isPending}
                    onClick={() => moderateReview.mutate({ reviewId: r.id, action: "delete" })}
                  >
                    <Trash2 size={16} /> {t("حذف التقييم")}
                  </button>
                </div>
              </article>
            ))
          )}
        </div>
      )}

      {section === "reports" && (
        <div className="space-y-3">
          {state.adminReports.length === 0 && <p className="rounded-3xl border border-dashed border-[var(--border)] bg-[var(--surface)] px-5 py-10 text-center text-sm font-bold text-[var(--dim)]">{t("لا توجد بلاغات")}</p>}
          {state.adminReports.map((r) => (
            <article key={r.id} className="space-y-2 rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4">
              <h3 className="font-bold">{r.companyName} · {reasonLabel(r.reason)}</h3>
              <p className="whitespace-pre-wrap">{r.details}</p>
              <p>{r.reporterName} · <span dir="ltr">{r.reporterPhone}</span></p>
              <p>{r.bookingId ? `#${r.bookingId} · ` : ""}{fmtDateTime(r.createdAt)} · {t(REPORT_STATUS[r.status] ?? r.status)}</p>
              {(r.status === "open" || r.status === "kept") &&
                ([
                  ["resolved", "حلّ المشكلة وإعادة الاعتماد"],
                  ["kept", "إبقاء التعليق"],
                  ["rejected", "رفض البلاغ وإعادة الاعتماد"],
                ] as const).map(([decision, label]) => (
                  <button key={decision} type="button" className={`${ghostBtn} w-full`} disabled={report.isPending}
                    onClick={() => report.mutate({ reportId: r.id, decision })}>
                    {t(label)}
                  </button>
                ))}
            </article>
          ))}
        </div>
      )}
      {section === "recoveries" && (
        <div className="space-y-3">
          <p className="text-sm font-semibold leading-7 text-[var(--dim)]">
            {t("طلبات استعادة حساب الشركات برقم الهاتف. لا توجد رسائل SMS تلقائية: أصدر الرمز هنا ثم أرسله إلى الشركة عبر واتساب. الرمز صالح 15 دقيقة ولا يظهر لطالب الاستعادة على الشاشة.")}
          </p>
          {state.adminRecoveries.length === 0 ? (
            <p className="rounded-3xl border border-dashed border-[var(--border)] bg-[var(--surface)] px-5 py-10 text-center text-sm font-bold text-[var(--dim)]">
              {t("لا طلبات استعادة حساب معلقة.")}
            </p>
          ) : (
            state.adminRecoveries.map((r) => {
              const issued = issuedCodes[r.id];
              return (
                <article
                  key={r.id}
                  className="space-y-2 rounded-3xl border border-[var(--border)] bg-[var(--surface)] p-4 shadow-sm"
                >
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-extrabold text-[var(--text)]">{r.companyName}</span>
                    <span className="text-sm font-semibold text-[var(--dim)]" dir="ltr">{r.phone}</span>
                    <span className="text-xs font-semibold text-[var(--dim)]">
                      {fmtDateTime(r.createdAt)}
                      {r.issued
                        ? ` · ${t("أُصدر رمز، ينتهي {0}", r.expiresAt ? fmtDateTime(r.expiresAt) : "")}`
                        : ` · ${t("بانتظار إصدار الرمز")}`}
                    </span>
                  </div>
                  {issued && (
                    <p className="rounded-2xl bg-[var(--surface-alt)] px-3 py-2 text-sm font-extrabold text-[var(--text)]">
                      {t("رمز الاستعادة:")} <span dir="ltr">{issued.code}</span>
                      {" · "}
                      {t("ينتهي {0}", fmtDateTime(issued.expiresAt))}
                    </p>
                  )}
                  <div className="flex flex-wrap gap-2 border-t border-[var(--border)] pt-3">
                    <button
                      type="button"
                      className={primaryBtn}
                      disabled={issueRecovery.isPending}
                      onClick={() => issueRecovery.mutate(r.id)}
                    >
                      {r.issued ? t("إصدار رمز جديد") : t("إصدار رمز الاستعادة")}
                    </button>
                    {issued && (
                      <a
                        className={navyBtn}
                        href={waLink(
                          r.whatsapp || r.phone,
                          t(
                            "مرحباً {0}، رمز استعادة حساب شركتكم في منصة كراء كار هو {1}. صالح 15 دقيقة. أدخلوه في شاشة «نسيت كلمة المرور؟» مع كلمة سر جديدة، ولا تشاركوه مع أي شخص.",
                            r.companyName,
                            issued.code,
                          ),
                        )}
                        target="_blank"
                        rel="noreferrer"
                        aria-label={t("إرسال رمز الاستعادة إلى {0} عبر واتساب", r.companyName)}
                      >
                        <MessageCircle size={16} /> {t("إرسال الرمز عبر واتساب")}
                      </a>
                    )}
                    <button
                      type="button"
                      className={ghostBtn}
                      disabled={dismissRecovery.isPending}
                      onClick={() => dismissRecovery.mutate(r.id)}
                    >
                      {t("إلغاء الطلب")}
                    </button>
                  </div>
                </article>
              );
            })
          )}
        </div>
      )}

      {section === "settings" && (
        <AdminSettingsForm
          key={JSON.stringify(state.settings)}
          state={state}
          onSaved={() => { invalidate(); setNotice(t("حُفظت إعدادات المنصة")); }}
        />
      )}
    </div>
  );
}

function AdminSettingsForm({ state, onSaved }: { state: State; onSaved: () => void }) {
  const [fee, setFee] = useState(String(state.settings.subscriptionFee));
  const [feeCurrency, setFeeCurrency] = useState(state.settings.subscriptionCurrency);
  const [days, setDays] = useState(String(state.settings.subscriptionDays));
  const [instructions, setInstructions] = useState(state.settings.paymentInstructions);
  const [discount, setDiscount] = useState(String(state.settings.firstBookingDiscountPercent));
  const [freeCarLimit, setFreeCarLimit] = useState(String(state.settings.freeCarLimit));
  const [freeImageDim, setFreeImageDim] = useState(String(state.settings.freeImageMaxDimension));
  const [freeImageMb, setFreeImageMb] = useState(String(state.settings.freeImageMaxBytes / 1024 / 1024));
  const [paidImageDim, setPaidImageDim] = useState(String(state.settings.paidImageMaxDimension));
  const [paidImageMb, setPaidImageMb] = useState(String(state.settings.paidImageMaxBytes / 1024 / 1024));
  const [brandName, setBrandName] = useState(state.settings.brandName);
  const [brandLatin, setBrandLatin] = useState(state.settings.brandLatin);
  const [supportWhatsapp, setSupportWhatsapp] = useState(state.settings.supportWhatsapp);
  const [statsMinCompanies, setStatsMinCompanies] = useState(String(state.settings.statsMinCompanies));
  const [statsMinCars, setStatsMinCars] = useState(String(state.settings.statsMinCars));
  const [statsMinCities, setStatsMinCities] = useState(String(state.settings.statsMinCities));
  const [rates, setRates] = useState<Record<string, string>>(() =>
    Object.fromEntries(
      MAJOR_CURRENCIES.map((code) => [code, String(state.settings.exchangeRates[code] ?? "")]),
    ),
  );
  const [videoSeconds, setVideoSeconds] = useState(String(state.settings.videoMaxSeconds));
  const [videoMb, setVideoMb] = useState(String(state.settings.videoMaxBytes / 1024 / 1024));
  const [error, setError] = useState("");

  const save = useMutation({
    mutationFn: () =>
      api.adminSaveSettings({
        brandName: brandName.trim(),
        brandLatin: brandLatin.trim(),
        supportWhatsapp: supportWhatsapp.trim(),
        statsMinCompanies: Number(statsMinCompanies) || 0,
        statsMinCars: Number(statsMinCars) || 0,
        statsMinCities: Number(statsMinCities) || 0,
        exchangeRates: Object.fromEntries(
          Object.entries(rates)
            .map(([code, value]) => [code, Number(value)] as const)
            .filter(([, value]) => Number.isFinite(value) && value > 0),
        ),
        subscriptionFee: Number(fee) || 0,
        subscriptionCurrency: feeCurrency,
        subscriptionDays: Number(days) || 30,
        paymentInstructions: instructions.trim(),
        firstBookingDiscountPercent: Number(discount) || 0,
        freeCarLimit: Number(freeCarLimit) || 0,
        freeImageMaxDimension: Number(freeImageDim) || 1280,
        freeImageMaxBytes: Math.round((Number(freeImageMb) || 1) * 1024 * 1024),
        paidImageMaxDimension: Number(paidImageDim) || 2560,
        paidImageMaxBytes: Math.round((Number(paidImageMb) || 5) * 1024 * 1024),
        videoMaxSeconds: Number(videoSeconds) || 60,
        videoMaxBytes: Math.round((Number(videoMb) || 100) * 1024 * 1024),
      }),
    onSuccess: onSaved,
    onError: (e) => setError(errMsg(e)),
  });

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (brandName.trim().length < 1) return setError(t("اكتب اسم المنصة"));
        if (!feeCurrency) return setError(t("اختر عملة الاشتراك — يجب أن يظهر السعر دائماً بعملته"));
        if (!Number(days) || Number(days) < 1) return setError(t("اكتب مدة الاشتراك بالأيام"));
        setError("");
        save.mutate();
      }}
      className="space-y-4 rounded-3xl border border-[var(--border)] bg-[var(--surface)] p-5 shadow-sm"
    >
      <h2 className="text-lg font-extrabold text-[var(--text)]">{t("إعدادات الاشتراك والباقات والدفع")}</h2>
      <p className="text-sm font-semibold leading-7 text-[var(--dim)]">
        {t("كل حدود الباقتين المجانية والمدفوعة من مكان واحد هنا، وتُفرض على الخادم. عدّل سعر الاشتراك الرمزي وعملته ومدته وتعليمات الدفع وحدود السيارات والصور والفيديو كما يناسبك.")}{" "}</p>
      <h3 className="text-base font-extrabold text-[var(--text)]">{t("هوية المنصة والدعم")}</h3>
      <div className="grid gap-3 md:grid-cols-2">
        <Field label={t("اسم المنصة")}>
          <input {...FIELDS.adminSaveSettings.brandName} aria-label={t("اسم المنصة")} className={inputCls} value={brandName} onChange={(e) => setBrandName(e.target.value)} placeholder="كراء كار" />
        </Field>
        <Field label={t("الاسم بالأحرف اللاتينية")}>
          <input {...FIELDS.adminSaveSettings.brandLatin} aria-label={t("اسم المنصة بالأحرف اللاتينية")} className={inputCls} dir="ltr" value={brandLatin} onChange={(e) => setBrandLatin(e.target.value)} placeholder="KRAA CAR" />
        </Field>
      </div>
      <PhoneField
        label={t("واتساب دعم المنصة (اتركه فارغاً لإخفاء زر الدعم)")}
        ariaLabel={t("رقم واتساب دعم المنصة")}
        value={supportWhatsapp}
        onChange={setSupportWhatsapp}
      />
      <h3 className="text-base font-extrabold text-[var(--text)]">{t("إظهار أرقام الصفحة الرئيسية")}</h3>
      <p className="text-xs font-semibold leading-6 text-[var(--dim)]">
        {t("تبقى عدّادات الشركات والسيارات والمدن مخفية حتى تصل إلى هذه الحدود، حتى لا تظهر أرقام صغيرة أو صفرية للزوار. حدّ المدن يسري أيضاً على عدّاد البلدان.")}
      </p>
      <div className="grid gap-3 md:grid-cols-3">
        <Field label={t("أقل عدد شركات للإظهار")}>
          <input {...FIELDS.adminSaveSettings.statsMinCompanies} aria-label={t("أقل عدد شركات لإظهار العدّاد")} className={inputCls} inputMode="numeric" value={statsMinCompanies} onChange={(e) => setStatsMinCompanies(e.target.value)} />
        </Field>
        <Field label={t("أقل عدد سيارات للإظهار")}>
          <input {...FIELDS.adminSaveSettings.statsMinCars} aria-label={t("أقل عدد سيارات لإظهار العدّاد")} className={inputCls} inputMode="numeric" value={statsMinCars} onChange={(e) => setStatsMinCars(e.target.value)} />
        </Field>
        <Field label={t("أقل عدد مدن للإظهار")}>
          <input {...FIELDS.adminSaveSettings.statsMinCities} aria-label={t("أقل عدد مدن لإظهار العدّاد")} className={inputCls} inputMode="numeric" value={statsMinCities} onChange={(e) => setStatsMinCities(e.target.value)} />
        </Field>
      </div>
      <h3 className="text-base font-extrabold text-[var(--text)]">{t("أسعار صرف العملات (تقريبية)")}</h3>
      <p className="text-xs font-semibold leading-6 text-[var(--dim)]">
        {t("تُستخدم لعرض أسعار الشركات محوّلة تقريبياً بعملة الزبون (علامة ≈)، والسعر الأصلي بعملة الشركة هو المعتمد دائماً. اكتب كم وحدة من كل عملة تساوي 1 دولار أمريكي، وحدّثها بنفسك — ليست أسعاراً لحظية.")}
      </p>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3">
        {MAJOR_CURRENCIES.filter((code) => code !== "USD").map((code) => (
          <Field key={code} label={`${code} — ${currencyName(code)}`}>
            <input
              aria-label={t("سعر صرف {0} مقابل الدولار", code)}
              className={inputCls}
              inputMode="decimal"
              dir="ltr"
              value={rates[code] ?? ""}
              onChange={(e) => setRates({ ...rates, [code]: e.target.value })}
            />
          </Field>
        ))}
      </div>
      <div className="grid gap-3 md:grid-cols-2">
        <Field label={t("رسم الاشتراك ({0})", feeCurrency || t("اختر العملة"))}>
          <input {...FIELDS.adminSaveSettings.subscriptionFee} aria-label={t("رسم الاشتراك")} className={inputCls} inputMode="numeric" value={fee} onChange={(e) => setFee(e.target.value)} />
        </Field>
        <Field label={t("عملة الاشتراك")}>
          <CurrencySelect
            ariaLabel={t("عملة رسم الاشتراك")}
            value={feeCurrency}
            onChange={setFeeCurrency}
          />
        </Field>
      </div>
      <div className="grid gap-3 md:grid-cols-2">
        <Field label={t("مدة الاشتراك (يوم)")}>
          <input {...FIELDS.adminSaveSettings.subscriptionDays} aria-label={t("مدة الاشتراك بالأيام")} className={inputCls} inputMode="numeric" value={days} onChange={(e) => setDays(e.target.value)} />
        </Field>
        <Field label={t("خصم أول حجز للزبون (%)")}>
          <input {...FIELDS.adminSaveSettings.firstBookingDiscountPercent} aria-label={t("نسبة خصم أول حجز")} className={inputCls} inputMode="numeric" value={discount} onChange={(e) => setDiscount(e.target.value)} placeholder={t("0 = بلا خصم")} />
        </Field>
      </div>
      <h3 className="text-base font-extrabold text-[var(--text)]">{t("حدود الباقة المجانية")}</h3>
      <div className="grid gap-3 md:grid-cols-3">
        <Field label={t("أقصى سيارات منشورة (مجاني)")}>
          <input {...FIELDS.adminSaveSettings.freeCarLimit} aria-label={t("أقصى سيارات منشورة في الباقة المجانية")} className={inputCls} inputMode="numeric" value={freeCarLimit} onChange={(e) => setFreeCarLimit(e.target.value)} />
        </Field>
        <Field label={t("أقصى بُعد للصورة (بكسل، مجاني)")}>
          <input {...FIELDS.adminSaveSettings.freeImageMaxDimension} aria-label={t("أقصى بُعد لصورة الباقة المجانية بالبكسل")} className={inputCls} inputMode="numeric" value={freeImageDim} onChange={(e) => setFreeImageDim(e.target.value)} />
        </Field>
        <Field label={t("أقصى حجم للصورة (ميغابايت، مجاني)")}>
          <input aria-label={t("أقصى حجم لصورة الباقة المجانية بالميغابايت")} className={inputCls} inputMode="decimal" value={freeImageMb} onChange={(e) => setFreeImageMb(e.target.value)} />
        </Field>
      </div>
      <h3 className="text-base font-extrabold text-[var(--text)]">{t("حدود الباقة المدفوعة والفيديو")}</h3>
      <div className="grid gap-3 md:grid-cols-2">
        <Field label={t("أقصى بُعد للصورة (بكسل، مدفوع)")}>
          <input {...FIELDS.adminSaveSettings.paidImageMaxDimension} aria-label={t("أقصى بُعد لصورة الباقة المدفوعة بالبكسل")} className={inputCls} inputMode="numeric" value={paidImageDim} onChange={(e) => setPaidImageDim(e.target.value)} />
        </Field>
        <Field label={t("أقصى حجم للصورة (ميغابايت، مدفوع)")}>
          <input aria-label={t("أقصى حجم لصورة الباقة المدفوعة بالميغابايت")} className={inputCls} inputMode="decimal" value={paidImageMb} onChange={(e) => setPaidImageMb(e.target.value)} />
        </Field>
        <Field label={t("أقصى مدة للفيديو (ثانية)")}>
          <input {...FIELDS.adminSaveSettings.videoMaxSeconds} aria-label={t("أقصى مدة لفيديو السيارة بالثواني")} className={inputCls} inputMode="numeric" value={videoSeconds} onChange={(e) => setVideoSeconds(e.target.value)} />
        </Field>
        <Field label={t("أقصى حجم للفيديو (ميغابايت)")}>
          <input aria-label={t("أقصى حجم لفيديو السيارة بالميغابايت")} className={inputCls} inputMode="decimal" value={videoMb} onChange={(e) => setVideoMb(e.target.value)} />
        </Field>
      </div>
      <p className="text-xs font-semibold leading-6 text-[var(--dim)]">
        {t("الباقة المدفوعة: سيارات منشورة بلا حد وفيديو واحد لكل سيارة (MP4/MOV). عند انتهاء الاشتراك لا يُحذف شيء: تبقى السيارات منشورة، تُخفى الفيديوهات، ويُمنع النشر فوق حد الباقة المجانية حتى التجديد.")}{" "}</p>
      <Field label={t("تعليمات دفع الاشتراك")}>
        <textarea
          {...FIELDS.adminSaveSettings.paymentInstructions}
          aria-label={t("تعليمات دفع الاشتراك")}
          className={inputCls}
          rows={5}
          value={instructions}
          onChange={(e) => setInstructions(e.target.value)}
          placeholder={t("مثال: حوّل مبلغ الاشتراك إلى الحساب البنكي رقم … باسم … أو عبر وسيلة الدفع المتاحة في بلدك، ثم اكتب مرجع التحويل عند التسجيل.")}
        />
      </Field>
      {error && <Notice kind="error">{error}</Notice>}
      <button type="submit" className={`${primaryBtn} w-full`} disabled={save.isPending}>
        {save.isPending ? t("جارٍ الحفظ…") : t("حفظ الإعدادات")}
      </button>
    </form>
  );
}

