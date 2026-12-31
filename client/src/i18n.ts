import { DICT } from "./dict";

export type Lang = "ar" | "en" | "fr" | "es";

export const LANGS: { code: Lang; name: string }[] = [
  { code: "ar", name: "العربية" },
  { code: "en", name: "English" },
  { code: "fr", name: "Français" },
  { code: "es", name: "Español" },
];

const LOCALES: Record<Lang, string> = {
  ar: "ar-u-nu-latn",
  en: "en",
  fr: "fr",
  es: "es",
};

let current: Lang = "ar";

export function getLang(): Lang {
  return current;
}

export function setLang(lang: Lang) {
  current = lang;
}

export function locale(): string {
  return LOCALES[current];
}

export function isRtl(): boolean {
  return current === "ar";
}

/** Arabic (RTL) is the default on first visit; a saved choice wins after that. */
export function detectLang(): Lang {
  try {
    const saved = localStorage.getItem("platformLang");
    if (saved === "ar" || saved === "en" || saved === "fr" || saved === "es") {
      return saved;
    }
  } catch {
    /* storage unavailable */
  }
  return "ar";
}

/** Region subtag of the browser locale (e.g. "fr-FR" -> "FR"), when known. */
export function browserCountry(): string {
  try {
    for (const candidate of navigator.languages ?? [navigator.language]) {
      const region = new Intl.Locale(candidate).region;
      if (region && COUNTRY_INFO[region]) return region;
    }
  } catch {
    /* ignore */
  }
  return "";
}

export function num(n: number): string {
  return new Intl.NumberFormat(locale()).format(n);
}

/**
 * Translate an Arabic source string. `{0}`, `{1}`… are replaced by the
 * arguments (numbers are formatted for the current locale). Unknown strings
 * fall back to the Arabic source so nothing ever renders blank.
 */
export function t(source: string, ...args: (string | number)[]): string {
  let text = source;
  if (current !== "ar") {
    const entry = DICT[source];
    const index = current === "en" ? 0 : current === "fr" ? 1 : 2;
    if (entry) text = entry[index];
  }
  return text.replace(/\{(\d+)\}/g, (match, i: string) => {
    const arg = args[Number(i)];
    if (arg === undefined) return match;
    return typeof arg === "number" ? num(arg) : arg;
  });
}

/**
 * Server messages are Arabic; translate the known ones (exact matches go
 * through the dictionary, parameterized ones through patterns) so plan-limit
 * and validation errors follow the chosen language.
 */
export function translateServerError(message: string): string {
  if (current === "ar") return message;
  const patterns: [RegExp, string][] = [
    [
      /^وصلت إلى حد الباقة المجانية: (\d+) من (\d+) سيارات منشورة\. اشترك في الباقة المدفوعة \((\d+)(?: ([A-Z]{3}))? \/ (\d+) يوماً\) لنشر سيارات بلا حد وإضافة فيديو لكل سيارة\.$/,
      "وصلت إلى حد الباقة المجانية: {0} من {1} سيارات منشورة. اشترك في الباقة المدفوعة ({2} / {3} يوماً) لنشر سيارات بلا حد وإضافة فيديو لكل سيارة.",
    ],
    [
      /^إضافة فيديو للسيارة متاحة في الباقة المدفوعة فقط \((\d+)(?: ([A-Z]{3}))? \/ (\d+) يوماً\)\. اشترك الآن لتفعيل الفيديو وسيارات بلا حد\.$/,
      "إضافة فيديو للسيارة متاحة في الباقة المدفوعة فقط ({0} / {1} يوماً). اشترك الآن لتفعيل الفيديو وسيارات بلا حد.",
    ],
    [
      /^حجم الصورة أكبر من الحد المسموح لباقتك \((\d+) كيلوبايت\)\. صغّر الصورة أو اشترك في الباقة المدفوعة\.$/,
      "حجم الصورة أكبر من الحد المسموح لباقتك ({0} كيلوبايت). صغّر الصورة أو اشترك في الباقة المدفوعة.",
    ],
    [
      /^حجم الصورة في الرابط أكبر من حد باقتك \((\d+) كيلوبايت\)\. ارفعها من جهازك لتُصغَّر تلقائياً، أو اشترك في الباقة المدفوعة\.$/,
      "حجم الصورة في الرابط أكبر من حد باقتك ({0} كيلوبايت). ارفعها من جهازك لتُصغَّر تلقائياً، أو اشترك في الباقة المدفوعة.",
    ],
    [
      /^أبعاد الصورة (\d+)×(\d+) أكبر من حد باقتك \((\d+) بكسل\)\. تُصغَّر الصور تلقائياً عند الرفع من التطبيق، أو اشترك في الباقة المدفوعة لصور حتى (\d+) بكسل\.$/,
      "أبعاد الصورة {0}×{1} أكبر من حد باقتك ({2} بكسل). تُصغَّر الصور تلقائياً عند الرفع من التطبيق، أو اشترك في الباقة المدفوعة لصور حتى {3} بكسل.",
    ],
    [
      /^حجم الفيديو أكبر من الحد المسموح \((\d+) ميغابايت\)$/,
      "حجم الفيديو أكبر من الحد المسموح ({0} ميغابايت)",
    ],
    [
      /^حجم الفيديو غير مطابق أو أكبر من الحد المسموح \((\d+) ميغابايت\)$/,
      "حجم الفيديو غير مطابق أو أكبر من الحد المسموح ({0} ميغابايت)",
    ],
    [
      /^مدة الفيديو أطول من الحد المسموح \((\d+) ثانية\)$/,
      "مدة الفيديو أطول من الحد المسموح ({0} ثانية)",
    ],
  ];
  for (const [regex, template] of patterns) {
    const match = message.match(regex);
    if (match) {
      const groups = match.slice(1);
      // The fee patterns capture an optional currency code separately.
      const args = groups
        .filter((g) => g !== undefined)
        .map((g) => (/^\d+$/.test(g) ? Number(g) : g));
      if (template.includes("({2} /") && args.length === 5) {
        return t(template, args[0]!, args[1]!, `${num(Number(args[2]))} ${args[3]}`, args[4]!);
      }
      if (template.includes("({0} /") && args.length === 3) {
        return t(template, `${num(Number(args[0]))} ${args[1]}`, args[2]!);
      }
      return t(template, ...args);
    }
  }
  return t(message);
}

// ---------- countries, dial codes, currencies ----------
// "CODE:dial:currency" for every ISO country/territory. Names come from
// Intl.DisplayNames in the selected language, so this table only carries
// the calling code and the usual currency (a default the company can change).
const COUNTRY_DATA =
  "AF:93:AFN AL:355:ALL DZ:213:DZD AD:376:EUR AO:244:AOA AI:1264:XCD AG:1268:XCD AR:54:ARS AM:374:AMD AW:297:AWG AU:61:AUD AT:43:EUR AZ:994:AZN " +
  "BS:1242:BSD BH:973:BHD BD:880:BDT BB:1246:BBD BY:375:BYN BE:32:EUR BZ:501:BZD BJ:229:XOF BM:1441:BMD BT:975:BTN BO:591:BOB BQ:599:USD BA:387:BAM BW:267:BWP BR:55:BRL IO:246:USD BN:673:BND BG:359:BGN BF:226:XOF BI:257:BIF " +
  "CV:238:CVE KH:855:KHR CM:237:XAF CA:1:CAD KY:1345:KYD CF:236:XAF TD:235:XAF CL:56:CLP CN:86:CNY CX:61:AUD CC:61:AUD CO:57:COP KM:269:KMF CG:242:XAF CD:243:CDF CK:682:NZD CR:506:CRC CI:225:XOF HR:385:EUR CU:53:CUP CW:599:ANG CY:357:EUR CZ:420:CZK " +
  "DK:45:DKK DJ:253:DJF DM:1767:XCD DO:1809:DOP " +
  "EC:593:USD EG:20:EGP SV:503:USD GQ:240:XAF ER:291:ERN EE:372:EUR SZ:268:SZL ET:251:ETB " +
  "FK:500:FKP FO:298:DKK FJ:679:FJD FI:358:EUR FR:33:EUR GF:594:EUR PF:689:XPF " +
  "GA:241:XAF GM:220:GMD GE:995:GEL DE:49:EUR GH:233:GHS GI:350:GIP GR:30:EUR GL:299:DKK GD:1473:XCD GP:590:EUR GU:1671:USD GT:502:GTQ GG:44:GBP GN:224:GNF GW:245:XOF GY:592:GYD " +
  "HT:509:HTG HN:504:HNL HK:852:HKD HU:36:HUF " +
  "IS:354:ISK IN:91:INR ID:62:IDR IR:98:IRR IQ:964:IQD IE:353:EUR IM:44:GBP IL:972:ILS IT:39:EUR " +
  "JM:1876:JMD JP:81:JPY JE:44:GBP JO:962:JOD " +
  "KZ:7:KZT KE:254:KES KI:686:AUD KW:965:KWD KG:996:KGS " +
  "LA:856:LAK LV:371:EUR LB:961:LBP LS:266:LSL LR:231:LRD LY:218:LYD LI:423:CHF LT:370:EUR LU:352:EUR " +
  "MO:853:MOP MG:261:MGA MW:265:MWK MY:60:MYR MV:960:MVR ML:223:XOF MT:356:EUR MH:692:USD MQ:596:EUR MR:222:MRU MU:230:MUR YT:262:EUR MX:52:MXN FM:691:USD MD:373:MDL MC:377:EUR MN:976:MNT ME:382:EUR MS:1664:XCD MA:212:MAD MZ:258:MZN MM:95:MMK " +
  "NA:264:NAD NR:674:AUD NP:977:NPR NL:31:EUR NC:687:XPF NZ:64:NZD NI:505:NIO NE:227:XOF NG:234:NGN NU:683:NZD NF:672:AUD KP:850:KPW MK:389:MKD MP:1670:USD NO:47:NOK " +
  "OM:968:OMR " +
  "PK:92:PKR PW:680:USD PS:970:ILS PA:507:PAB PG:675:PGK PY:595:PYG PE:51:PEN PH:63:PHP PL:48:PLN PT:351:EUR PR:1787:USD " +
  "QA:974:QAR " +
  "RE:262:EUR RO:40:RON RU:7:RUB RW:250:RWF " +
  "BL:590:EUR SH:290:SHP KN:1869:XCD LC:1758:XCD MF:590:EUR PM:508:EUR VC:1784:XCD WS:685:WST SM:378:EUR ST:239:STN SA:966:SAR SN:221:XOF RS:381:RSD SC:248:SCR SL:232:SLE SG:65:SGD SX:1721:ANG SK:421:EUR SI:386:EUR SB:677:SBD SO:252:SOS ZA:27:ZAR KR:82:KRW SS:211:SSP ES:34:EUR LK:94:LKR SD:249:SDG SR:597:SRD SJ:47:NOK SE:46:SEK CH:41:CHF SY:963:SYP " +
  "TW:886:TWD TJ:992:TJS TZ:255:TZS TH:66:THB TL:670:USD TG:228:XOF TK:690:NZD TO:676:TOP TT:1868:TTD TN:216:TND TR:90:TRY TM:993:TMT TC:1649:USD TV:688:AUD " +
  "UG:256:UGX UA:380:UAH AE:971:AED GB:44:GBP US:1:USD UM:1:USD UY:598:UYU UZ:998:UZS " +
  "VU:678:VUV VA:379:EUR VE:58:VES VN:84:VND VG:1284:USD VI:1340:USD " +
  "WF:681:XPF EH:212:MAD " +
  "YE:967:YER " +
  "ZM:260:ZMW ZW:263:ZWG AX:358:EUR AS:1684:USD AQ:672:USD BV:47:NOK GS:500:GBP TF:262:EUR";

export interface CountryInfo {
  code: string;
  dial: string;
  currency: string;
}

export const COUNTRY_INFO: Record<string, CountryInfo> = Object.fromEntries(
  COUNTRY_DATA.split(" ").map((entry) => {
    const [code = "", dial = "", currency = ""] = entry.split(":");
    return [code, { code, dial, currency }];
  }),
);

export const COUNTRY_CODES = Object.keys(COUNTRY_INFO);

const regionNamesCache = new Map<string, Intl.DisplayNames>();
const currencyNamesCache = new Map<string, Intl.DisplayNames>();

function displayNames(
  cache: Map<string, Intl.DisplayNames>,
  type: "region" | "currency",
): Intl.DisplayNames | null {
  const key = `${locale()}:${type}`;
  let names = cache.get(key);
  if (!names) {
    try {
      names = new Intl.DisplayNames([locale()], { type });
    } catch {
      return null;
    }
    cache.set(key, names);
  }
  return names;
}

export function countryName(code: string): string {
  if (!code) return "";
  try {
    return displayNames(regionNamesCache, "region")?.of(code) ?? code;
  } catch {
    return code;
  }
}

/** All countries, sorted by their name in the current language. */
export function sortedCountries(): CountryInfo[] {
  return COUNTRY_CODES.map((code) => COUNTRY_INFO[code]!)
    .filter(Boolean)
    .sort((a, b) => countryName(a.code).localeCompare(countryName(b.code), locale()));
}

export function dialCodeForCountry(code: string): string {
  return COUNTRY_INFO[code]?.dial ?? "";
}

export function defaultCurrencyForCountry(code: string): string {
  return COUNTRY_INFO[code]?.currency ?? "";
}

const FALLBACK_CURRENCIES =
  "AED AFN ALL AMD ANG AOA ARS AUD AWG AZN BAM BBD BDT BGN BHD BIF BMD BND BOB BRL BSD BTN BWP BYN BZD CAD CDF CHF CLP CNY COP CRC CUP CVE CZK DJF DKK DOP DZD EGP ERN ETB EUR FJD FKP GBP GEL GHS GIP GMD GNF GTQ GYD HKD HNL HTG HUF IDR ILS INR IQD IRR ISK JMD JOD JPY KES KGS KHR KMF KPW KRW KWD KYD KZT LAK LBP LKR LRD LSL LYD MAD MDL MGA MKD MMK MNT MOP MRU MUR MVR MWK MXN MYR MZN NAD NGN NIO NOK NPR NZD OMR PAB PEN PGK PHP PKR PLN PYG QAR RON RSD RUB RWF SAR SBD SCR SDG SEK SGD SHP SLE SOS SRD SSP STN SVC SYP SZL THB TJS TMT TND TOP TRY TTD TWD TZS UAH UGX USD UYU UZS VES VND VUV WST XAF XCD XOF XPF YER ZAR ZMW ZWG";

export function currencyCodes(): string[] {
  try {
    const supported = (
      Intl as unknown as { supportedValuesOf?: (key: string) => string[] }
    ).supportedValuesOf?.("currency");
    if (supported && supported.length > 50) return supported;
  } catch {
    /* fall through */
  }
  return FALLBACK_CURRENCIES.split(" ");
}

export function currencyName(code: string): string {
  if (!code) return "";
  try {
    return displayNames(currencyNamesCache, "currency")?.of(code) ?? code;
  } catch {
    return code;
  }
}

/**
 * Format an amount in a company's (or the subscription) currency for the
 * current locale. With no currency set yet, the plain localized number is
 * shown — a currency is never assumed.
 */
export function money(amount: number, currency?: string): string {
  if (currency) {
    try {
      return new Intl.NumberFormat(locale(), {
        style: "currency",
        currency,
        maximumFractionDigits: amount % 1 === 0 ? 0 : 2,
      }).format(amount);
    } catch {
      return `${num(amount)} ${currency}`;
    }
  }
  return num(amount);
}
