var __create = Object.create;
var __defProp = Object.defineProperty;
var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
var __getOwnPropNames = Object.getOwnPropertyNames;
var __getProtoOf = Object.getPrototypeOf;
var __hasOwnProp = Object.prototype.hasOwnProperty;
var __name = (target, value) => __defProp(target, "name", { value, configurable: true });
var __commonJS = (cb, mod) => function __require() {
  return mod || (0, cb[__getOwnPropNames(cb)[0]])((mod = { exports: {} }).exports, mod), mod.exports;
};
var __copyProps = (to, from, except, desc) => {
  if (from && typeof from === "object" || typeof from === "function") {
    for (let key of __getOwnPropNames(from))
      if (!__hasOwnProp.call(to, key) && key !== except)
        __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
  }
  return to;
};
var __toESM = (mod, isNodeMode, target) => (target = mod != null ? __create(__getProtoOf(mod)) : {}, __copyProps(
  // If the importer is in node compatibility mode or this is not an ESM
  // file that has been converted to a CommonJS file using a Babel-
  // compatible transform (i.e. "__esModule" has not been set), then set
  // "default" to the CommonJS "module.exports" for node compatibility.
  isNodeMode || !mod || !mod.__esModule ? __defProp(target, "default", { value: mod, enumerable: true }) : target,
  mod
));

// node_modules/jalaali-js/index.js
var require_jalaali_js = __commonJS({
  "node_modules/jalaali-js/index.js"(exports, module) {
    module.exports = {
      toJalaali: toJalaali2,
      toGregorian: toGregorian2,
      isValidJalaaliDate: isValidJalaaliDate2,
      isLeapJalaaliYear: isLeapJalaaliYear2,
      jalaaliMonthLength: jalaaliMonthLength2,
      jalCal,
      j2d,
      d2j,
      g2d,
      d2g,
      jalaaliToDateObject,
      jalaaliWeek
    };
    var breaks = [
      -61,
      9,
      38,
      199,
      426,
      686,
      756,
      818,
      1111,
      1181,
      1210,
      1635,
      2060,
      2097,
      2192,
      2262,
      2324,
      2394,
      2456,
      3178
    ];
    function toJalaali2(gy, gm, gd) {
      if (Object.prototype.toString.call(gy) === "[object Date]") {
        gd = gy.getDate();
        gm = gy.getMonth() + 1;
        gy = gy.getFullYear();
      }
      return d2j(g2d(gy, gm, gd));
    }
    __name(toJalaali2, "toJalaali");
    function toGregorian2(jy, jm, jd) {
      return d2g(j2d(jy, jm, jd));
    }
    __name(toGregorian2, "toGregorian");
    function isValidJalaaliDate2(jy, jm, jd) {
      return jy >= -61 && jy <= 3177 && jm >= 1 && jm <= 12 && jd >= 1 && jd <= jalaaliMonthLength2(jy, jm);
    }
    __name(isValidJalaaliDate2, "isValidJalaaliDate");
    function isLeapJalaaliYear2(jy) {
      return jalCalLeap(jy) === 0;
    }
    __name(isLeapJalaaliYear2, "isLeapJalaaliYear");
    function jalaaliMonthLength2(jy, jm) {
      if (jm <= 6)
        return 31;
      if (jm <= 11)
        return 30;
      if (isLeapJalaaliYear2(jy))
        return 30;
      return 29;
    }
    __name(jalaaliMonthLength2, "jalaaliMonthLength");
    function jalCalLeap(jy) {
      var bl = breaks.length, jp = breaks[0], jm, jump, leap, n, i;
      if (jy < jp || jy >= breaks[bl - 1])
        throw new Error("Invalid Jalaali year " + jy);
      for (i = 1; i < bl; i += 1) {
        jm = breaks[i];
        jump = jm - jp;
        if (jy < jm)
          break;
        jp = jm;
      }
      n = jy - jp;
      if (jump - n < 6)
        n = n - jump + div(jump + 4, 33) * 33;
      leap = mod(mod(n + 1, 33) - 1, 4);
      if (leap === -1) {
        leap = 4;
      }
      return leap;
    }
    __name(jalCalLeap, "jalCalLeap");
    function jalCal(jy, withoutLeap) {
      var bl = breaks.length, gy = jy + 621, leapJ = -14, jp = breaks[0], jm, jump, leap, leapG, march, n, i;
      if (jy < jp || jy >= breaks[bl - 1])
        throw new Error("Invalid Jalaali year " + jy);
      for (i = 1; i < bl; i += 1) {
        jm = breaks[i];
        jump = jm - jp;
        if (jy < jm)
          break;
        leapJ = leapJ + div(jump, 33) * 8 + div(mod(jump, 33), 4);
        jp = jm;
      }
      n = jy - jp;
      leapJ = leapJ + div(n, 33) * 8 + div(mod(n, 33) + 3, 4);
      if (mod(jump, 33) === 4 && jump - n === 4)
        leapJ += 1;
      leapG = div(gy, 4) - div((div(gy, 100) + 1) * 3, 4) - 150;
      march = 20 + leapJ - leapG;
      if (withoutLeap)
        return { gy, march };
      if (jump - n < 6)
        n = n - jump + div(jump + 4, 33) * 33;
      leap = mod(mod(n + 1, 33) - 1, 4);
      if (leap === -1) {
        leap = 4;
      }
      return {
        leap,
        gy,
        march
      };
    }
    __name(jalCal, "jalCal");
    function j2d(jy, jm, jd) {
      var r = jalCal(jy, true);
      return g2d(r.gy, 3, r.march) + (jm - 1) * 31 - div(jm, 7) * (jm - 7) + jd - 1;
    }
    __name(j2d, "j2d");
    function d2j(jdn) {
      var gy = d2g(jdn).gy, jy = gy - 621, r = jalCal(jy, false), jdn1f = g2d(gy, 3, r.march), jd, jm, k;
      k = jdn - jdn1f;
      if (k >= 0) {
        if (k <= 185) {
          jm = 1 + div(k, 31);
          jd = mod(k, 31) + 1;
          return {
            jy,
            jm,
            jd
          };
        } else {
          k -= 186;
        }
      } else {
        jy -= 1;
        k += 179;
        if (r.leap === 1)
          k += 1;
      }
      jm = 7 + div(k, 30);
      jd = mod(k, 30) + 1;
      return {
        jy,
        jm,
        jd
      };
    }
    __name(d2j, "d2j");
    function g2d(gy, gm, gd) {
      var d = div((gy + div(gm - 8, 6) + 100100) * 1461, 4) + div(153 * mod(gm + 9, 12) + 2, 5) + gd - 34840408;
      d = d - div(div(gy + 100100 + div(gm - 8, 6), 100) * 3, 4) + 752;
      return d;
    }
    __name(g2d, "g2d");
    function d2g(jdn) {
      var j, i, gd, gm, gy;
      j = 4 * jdn + 139361631;
      j = j + div(div(4 * jdn + 183187720, 146097) * 3, 4) * 4 - 3908;
      i = div(mod(j, 1461), 4) * 5 + 308;
      gd = div(mod(i, 153), 5) + 1;
      gm = mod(div(i, 153), 12) + 1;
      gy = div(j, 1461) - 100100 + div(8 - gm, 6);
      return {
        gy,
        gm,
        gd
      };
    }
    __name(d2g, "d2g");
    function jalaaliWeek(jy, jm, jd) {
      var dayOfWeek = jalaaliToDateObject(jy, jm, jd).getDay();
      var startDayDifference = dayOfWeek == 6 ? 0 : -(dayOfWeek + 1);
      var endDayDifference = 6 + startDayDifference;
      return {
        saturday: d2j(j2d(jy, jm, jd + startDayDifference)),
        friday: d2j(j2d(jy, jm, jd + endDayDifference))
      };
    }
    __name(jalaaliWeek, "jalaaliWeek");
    function jalaaliToDateObject(jy, jm, jd, h, m, s, ms) {
      var gregorianCalenderDate = toGregorian2(jy, jm, jd);
      return new Date(
        gregorianCalenderDate.gy,
        gregorianCalenderDate.gm - 1,
        gregorianCalenderDate.gd,
        h || 0,
        m || 0,
        s || 0,
        ms || 0
      );
    }
    __name(jalaaliToDateObject, "jalaaliToDateObject");
    function div(a, b) {
      return ~~(a / b);
    }
    __name(div, "div");
    function mod(a, b) {
      return a - ~~(a / b) * b;
    }
    __name(mod, "mod");
  }
});

// src/shared/jalali.ts
var import_jalaali_js = __toESM(require_jalaali_js(), 1);

// src/shared/persian.ts
var PERSIAN_DIGITS = ["\u06F0", "\u06F1", "\u06F2", "\u06F3", "\u06F4", "\u06F5", "\u06F6", "\u06F7", "\u06F8", "\u06F9"];
function toPersianDigits(input) {
  return String(input).replace(/\d/g, (d) => PERSIAN_DIGITS[Number(d)]);
}
__name(toPersianDigits, "toPersianDigits");
function toEnglishDigits(input) {
  return input.replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 1776)).replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 1632));
}
__name(toEnglishDigits, "toEnglishDigits");
function formatNumberFa(value) {
  const rounded = Math.round(value);
  const formatted = rounded.toLocaleString("en-US");
  return toPersianDigits(formatted);
}
__name(formatNumberFa, "formatNumberFa");
function formatToman(value, masked = false) {
  if (masked) {
    return "\u2022\u2022\u2022,\u2022\u2022\u2022 \u062A\u0648\u0645\u0627\u0646";
  }
  return `${formatNumberFa(value)} \u062A\u0648\u0645\u0627\u0646`;
}
__name(formatToman, "formatToman");
var THEME_LIST = [
  {
    id: "navy",
    label: "\u0633\u0631\u0645\u0647\u200C\u0627\u06CC",
    swatch: "#2A4365",
    lightBg: "#F5F3EE",
    lightPrimary: "#2A4365",
    darkBg: "#12161D",
    darkPrimary: "#7FA3D1"
  },
  {
    id: "green",
    label: "\u0633\u0628\u0632",
    swatch: "#1F6F5C",
    lightBg: "#F5F2EC",
    lightPrimary: "#1F6F5C",
    darkBg: "#171816",
    darkPrimary: "#45A088"
  },
  {
    id: "teal",
    label: "\u0641\u06CC\u0631\u0648\u0632\u0647\u200C\u0627\u06CC",
    swatch: "#1B6B73",
    lightBg: "#F4F2ED",
    lightPrimary: "#1B6B73",
    darkBg: "#141A1B",
    darkPrimary: "#4DB0B8"
  },
  {
    id: "graphite",
    label: "\u06AF\u0631\u0627\u0641\u06CC\u062A",
    swatch: "#2C3033",
    lightBg: "#F3F2EF",
    lightPrimary: "#2C3033",
    darkBg: "#121314",
    darkPrimary: "#E8E6E1"
  }
];
var THEME_MAP = {
  navy: THEME_LIST[0],
  green: THEME_LIST[1],
  teal: THEME_LIST[2],
  graphite: THEME_LIST[3]
};
var PROVIDER_TEMPLATES = {
  bank_loan: {
    id: "bank_loan",
    label: "\u0648\u0627\u0645 \u0628\u0627\u0646\u06A9\u06CC",
    defaultTitle: "\u0648\u0627\u0645 \u0628\u0627\u0646\u06A9\u06CC",
    defaultCount: 12,
    defaultAmount: 5e6,
    defaultInterval: 1,
    badgeColor: "bg-[var(--info-soft)] text-[var(--info)] border-transparent"
  },
  store: {
    id: "store",
    label: "\u06AF\u0648\u0634\u06CC / \u0644\u067E\u200C\u062A\u0627\u067E",
    defaultTitle: "\u062E\u0631\u06CC\u062F \u0642\u0633\u0637\u06CC \u06AF\u0648\u0634\u06CC/\u0644\u067E\u200C\u062A\u0627\u067E",
    defaultCount: 12,
    defaultAmount: 35e5,
    defaultInterval: 1,
    badgeColor: "bg-[var(--surface-muted)] text-[var(--text-muted)] border-[var(--border)]"
  },
  digipay: {
    id: "digipay",
    label: "\u062F\u06CC\u062C\u06CC\u200C\u067E\u06CC",
    defaultTitle: "\u0642\u0633\u0637 \u062F\u06CC\u062C\u06CC\u200C\u067E\u06CC",
    defaultCount: 4,
    defaultAmount: 2e6,
    defaultInterval: 1,
    badgeColor: "bg-[var(--danger-soft)] text-[var(--danger)] border-transparent"
  },
  snapppay: {
    id: "snapppay",
    label: "\u0627\u0633\u0646\u067E\u200C\u067E\u06CC",
    defaultTitle: "\u0642\u0633\u0637 \u0627\u0633\u0646\u067E\u200C\u067E\u06CC",
    defaultCount: 4,
    defaultAmount: 1e6,
    defaultInterval: 1,
    badgeColor: "bg-[var(--success-soft)] text-[var(--success)] border-transparent"
  },
  car: {
    id: "car",
    label: "\u0645\u0627\u0634\u06CC\u0646",
    defaultTitle: "\u0642\u0633\u0637 \u062E\u0648\u062F\u0631\u0648",
    defaultCount: 24,
    defaultAmount: 12e6,
    defaultInterval: 1,
    badgeColor: "bg-[var(--accent-soft)] text-[var(--accent)] border-transparent"
  },
  other: {
    id: "other",
    label: "\u0633\u0627\u06CC\u0631",
    defaultTitle: "\u0642\u0633\u0637 \u062C\u062F\u06CC\u062F",
    defaultCount: 6,
    defaultAmount: 15e5,
    defaultInterval: 1,
    badgeColor: "bg-[var(--surface-muted)] text-[var(--text-muted)] border-[var(--border)]"
  }
};
var PROVIDER_LIST = [
  PROVIDER_TEMPLATES.bank_loan,
  PROVIDER_TEMPLATES.store,
  PROVIDER_TEMPLATES.digipay,
  PROVIDER_TEMPLATES.snapppay,
  PROVIDER_TEMPLATES.car,
  PROVIDER_TEMPLATES.other
];

// src/shared/jalali.ts
var JALALI_MONTH_NAMES = [
  "\u0641\u0631\u0648\u0631\u062F\u06CC\u0646",
  "\u0627\u0631\u062F\u06CC\u0628\u0647\u0634\u062A",
  "\u062E\u0631\u062F\u0627\u062F",
  "\u062A\u06CC\u0631",
  "\u0645\u0631\u062F\u0627\u062F",
  "\u0634\u0647\u0631\u06CC\u0648\u0631",
  "\u0645\u0647\u0631",
  "\u0622\u0628\u0627\u0646",
  "\u0622\u0630\u0631",
  "\u062F\u06CC",
  "\u0628\u0647\u0645\u0646",
  "\u0627\u0633\u0641\u0646\u062F"
];
function pad2(n) {
  return String(n).padStart(2, "0");
}
__name(pad2, "pad2");
function parseIsoDate(iso) {
  const [y, m, d] = iso.slice(0, 10).split("-").map(Number);
  return { gy: y, gm: m, gd: d };
}
__name(parseIsoDate, "parseIsoDate");
function isValidIsoDate(iso) {
  if (typeof iso !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(iso))
    return false;
  const { gy, gm, gd } = parseIsoDate(iso);
  if (gm < 1 || gm > 12 || gd < 1 || gd > 31)
    return false;
  const d = new Date(Date.UTC(gy, gm - 1, gd));
  return d.getUTCFullYear() === gy && d.getUTCMonth() + 1 === gm && d.getUTCDate() === gd;
}
__name(isValidIsoDate, "isValidIsoDate");
function toIsoDate(gy, gm, gd) {
  return `${gy}-${pad2(gm)}-${pad2(gd)}`;
}
__name(toIsoDate, "toIsoDate");
function gregorianToJalali(iso) {
  const { gy, gm, gd } = parseIsoDate(iso);
  return (0, import_jalaali_js.toJalaali)(gy, gm, gd);
}
__name(gregorianToJalali, "gregorianToJalali");
function jalaliToGregorianIso(jy, jm, jd) {
  const maxDay = (0, import_jalaali_js.jalaaliMonthLength)(jy, jm);
  const clampedDay = Math.min(Math.max(1, jd), maxDay);
  const { gy, gm, gd } = (0, import_jalaali_js.toGregorian)(jy, jm, clampedDay);
  return toIsoDate(gy, gm, gd);
}
__name(jalaliToGregorianIso, "jalaliToGregorianIso");
function shiftJalaliYearMonth(jy, jm, deltaMonths) {
  const totalMonths = jy * 12 + (jm - 1) + deltaMonths;
  const nextJy = Math.floor(totalMonths / 12);
  const nextJm = (totalMonths % 12 + 12) % 12 + 1;
  return { jy: nextJy, jm: nextJm };
}
__name(shiftJalaliYearMonth, "shiftJalaliYearMonth");
function addJalaliMonths(startIso, monthsToAdd, anchorDay) {
  const start = gregorianToJalali(startIso);
  const desiredDay = anchorDay ?? start.jd;
  const { jy, jm } = shiftJalaliYearMonth(start.jy, start.jm, monthsToAdd);
  const maxDay = (0, import_jalaali_js.jalaaliMonthLength)(jy, jm);
  const clampedDay = Math.min(Math.max(1, desiredDay), maxDay);
  return jalaliToGregorianIso(jy, jm, clampedDay);
}
__name(addJalaliMonths, "addJalaliMonths");
function generateInstallmentDates(firstDueIso, count, intervalMonths = 1) {
  const anchor = gregorianToJalali(firstDueIso);
  const dates = [];
  for (let i = 0; i < count; i++) {
    dates.push(addJalaliMonths(firstDueIso, i * intervalMonths, anchor.jd));
  }
  return dates;
}
__name(generateInstallmentDates, "generateInstallmentDates");
function generateInProgressInstallments(params) {
  const interval = params.intervalMonths ?? 1;
  const anchor = gregorianToJalali(params.nextDueIso);
  const paid = [];
  const remaining = [];
  for (let i = -params.paidCount; i < 0; i++) {
    const dueDate = addJalaliMonths(params.nextDueIso, i * interval, anchor.jd);
    paid.push({
      index: i + params.paidCount + 1,
      due_date: dueDate,
      paid_at: `${dueDate}T12:00:00Z`
    });
  }
  const remainingCount = params.totalCount - params.paidCount;
  for (let i = 0; i < remainingCount; i++) {
    const dueDate = addJalaliMonths(params.nextDueIso, i * interval, anchor.jd);
    remaining.push({
      index: params.paidCount + i + 1,
      due_date: dueDate,
      paid_at: null
    });
  }
  const all = [...paid, ...remaining];
  return {
    firstDueDate: all[0]?.due_date ?? params.nextDueIso,
    paid,
    remaining,
    all
  };
}
__name(generateInProgressInstallments, "generateInProgressInstallments");
function getJalaliMonthKey(jy, jm) {
  return `${jy}-${pad2(jm)}`;
}
__name(getJalaliMonthKey, "getJalaliMonthKey");
function getJalaliMonthName(jm) {
  return JALALI_MONTH_NAMES[jm - 1] ?? "";
}
__name(getJalaliMonthName, "getJalaliMonthName");
function formatJalaliDate(iso, style = "long") {
  const { jy, jm, jd } = gregorianToJalali(iso);
  const monthName = getJalaliMonthName(jm);
  if (style === "short") {
    return toPersianDigits(`${jy}/${pad2(jm)}/${pad2(jd)}`);
  }
  if (style === "monthYear") {
    return `${monthName} ${toPersianDigits(jy)}`;
  }
  return `${toPersianDigits(jd)} ${monthName} ${toPersianDigits(jy)}`;
}
__name(formatJalaliDate, "formatJalaliDate");
function diffDaysIso(fromIso, toIso) {
  const a = parseIsoDate(fromIso);
  const b = parseIsoDate(toIso);
  const msA = Date.UTC(a.gy, a.gm - 1, a.gd);
  const msB = Date.UTC(b.gy, b.gm - 1, b.gd);
  return Math.round((msB - msA) / 864e5);
}
__name(diffDaysIso, "diffDaysIso");
function addDaysIso(iso, days) {
  const { gy, gm, gd } = parseIsoDate(iso);
  const d = new Date(Date.UTC(gy, gm - 1, gd + days));
  return toIsoDate(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate());
}
__name(addDaysIso, "addDaysIso");
function getTehranNow(now = /* @__PURE__ */ new Date()) {
  const formatter = new Intl.DateTimeFormat("en-US", {
    timeZone: "Asia/Tehran",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    weekday: "short",
    hour12: false
  });
  const parts = formatter.formatToParts(now);
  const map = {};
  for (const p of parts) {
    if (p.type !== "literal") {
      map[p.type] = p.value;
    }
  }
  const year = Number(map.year);
  const month = Number(map.month);
  const day = Number(map.day);
  let hour = Number(map.hour);
  if (hour === 24)
    hour = 0;
  const minute = Number(map.minute);
  const weekdayShort = map.weekday ?? "";
  return {
    isoDate: toIsoDate(year, month, day),
    hour,
    minute,
    weekdayShort,
    isFriday: weekdayShort === "Fri"
  };
}
__name(getTehranNow, "getTehranNow");

// src/worker/db.ts
var VALID_THEMES = /* @__PURE__ */ new Set(["green", "teal", "graphite", "navy"]);
var VALID_COLOR_MODES = /* @__PURE__ */ new Set(["auto", "light", "dark"]);
function mapUserRow(row) {
  let remindDays = [3, 1, 0];
  try {
    const parsed = JSON.parse(row.remind_days);
    if (Array.isArray(parsed)) {
      remindDays = parsed.map(Number).filter((n) => Number.isInteger(n) && n >= 0 && n <= 30);
    }
  } catch {
    remindDays = [3, 1, 0];
  }
  const theme = VALID_THEMES.has(row.theme) ? row.theme : "navy";
  const colorMode = VALID_COLOR_MODES.has(row.color_mode) ? row.color_mode : "auto";
  return {
    id: row.id,
    telegram_id: row.telegram_id,
    chat_id: row.chat_id,
    name: row.name,
    monthly_income: row.monthly_income,
    remind_days: remindDays,
    remind_hour: row.remind_hour,
    weekly_summary: row.weekly_summary === 1,
    theme,
    color_mode: colorMode,
    ics_token: row.ics_token,
    login_token: row.login_token ?? "",
    created_at: row.created_at
  };
}
__name(mapUserRow, "mapUserRow");
function mapPlanRow(row) {
  return {
    id: Number(row.id),
    user_id: Number(row.user_id),
    title: String(row.title),
    provider: String(row.provider),
    installment_count: Number(row.installment_count),
    first_due_date: String(row.first_due_date),
    interval_months: Number(row.interval_months),
    default_amount: Number(row.default_amount),
    note: String(row.note ?? ""),
    archived: Number(row.archived) === 1,
    created_at: String(row.created_at)
  };
}
__name(mapPlanRow, "mapPlanRow");
function randomToken(bytes = 24) {
  const arr = new Uint8Array(bytes);
  crypto.getRandomValues(arr);
  return Array.from(arr, (b) => b.toString(16).padStart(2, "0")).join("");
}
__name(randomToken, "randomToken");
async function getUserById(db, userId) {
  const row = await db.prepare("SELECT * FROM users WHERE id = ?").bind(userId).first();
  return row ? mapUserRow(row) : null;
}
__name(getUserById, "getUserById");
async function getUserByTelegramId(db, telegramId) {
  const row = await db.prepare("SELECT * FROM users WHERE telegram_id = ?").bind(telegramId).first();
  return row ? mapUserRow(row) : null;
}
__name(getUserByTelegramId, "getUserByTelegramId");
async function getUserByLoginToken(db, loginToken) {
  const row = await db.prepare("SELECT * FROM users WHERE login_token = ?").bind(loginToken).first();
  return row ? mapUserRow(row) : null;
}
__name(getUserByLoginToken, "getUserByLoginToken");
async function upsertTelegramUser(db, params) {
  const existing = await getUserByTelegramId(db, params.telegramId);
  if (existing) {
    let nextLoginToken = existing.login_token;
    if (!nextLoginToken) {
      nextLoginToken = randomToken(24);
      await db.prepare("UPDATE users SET login_token = ? WHERE id = ?").bind(nextLoginToken, existing.id).run();
    }
    if (existing.chat_id !== params.chatId || existing.name !== params.name) {
      await db.prepare("UPDATE users SET chat_id = ?, name = ? WHERE id = ?").bind(params.chatId, params.name, existing.id).run();
      return {
        ...existing,
        chat_id: params.chatId,
        name: params.name,
        login_token: nextLoginToken
      };
    }
    return { ...existing, login_token: nextLoginToken };
  }
  const icsToken = randomToken(16);
  const loginToken = randomToken(24);
  const res = await db.prepare(
    `INSERT INTO users (telegram_id, chat_id, name, ics_token, login_token)
       VALUES (?, ?, ?, ?, ?)`
  ).bind(params.telegramId, params.chatId, params.name, icsToken, loginToken).run();
  const insertedId = Number(res.meta.last_row_id);
  const created = await getUserById(db, insertedId);
  if (!created) {
    throw new Error("Failed to create user");
  }
  return created;
}
__name(upsertTelegramUser, "upsertTelegramUser");
async function getPlansForUser(db, userId) {
  const { results } = await db.prepare("SELECT * FROM plans WHERE user_id = ? ORDER BY archived ASC, created_at DESC, id DESC").bind(userId).all();
  return (results ?? []).map(mapPlanRow);
}
__name(getPlansForUser, "getPlansForUser");
async function getInstallmentsForUser(db, userId) {
  const { results } = await db.prepare(
    `SELECT i.id, i.plan_id, i.due_date, i.amount, i.paid_at, i.snoozed_until,
              p.title AS plan_title, p.provider, p.archived
       FROM installments i
       INNER JOIN plans p ON p.id = i.plan_id
       WHERE p.user_id = ?
       ORDER BY i.due_date ASC, i.id ASC`
  ).bind(userId).all();
  return (results ?? []).map((r) => ({
    id: Number(r.id),
    plan_id: Number(r.plan_id),
    due_date: String(r.due_date),
    amount: Number(r.amount),
    paid_at: r.paid_at ? String(r.paid_at) : null,
    snoozed_until: r.snoozed_until ? String(r.snoozed_until) : null,
    plan_title: String(r.plan_title),
    provider: String(r.provider),
    archived: Number(r.archived) === 1
  }));
}
__name(getInstallmentsForUser, "getInstallmentsForUser");

// src/worker/messages.ts
var TODAY_TEMPLATES = {
  bank_loan: [
    "\u0627\u0645\u0631\u0648\u0632 \u0646\u0648\u0628\u062A \xAB{title}\xBB ({amount}) \u0647\u0633\u062A\u061B \u06CC\u0647 \u0633\u0631 \u0628\u0647 \u0647\u0645\u0631\u0627\u0647 \u0628\u0627\u0646\u06A9 \u0628\u0632\u0646 \u0648 \u062A\u06CC\u06A9\u0634 \u0631\u0648 \u0628\u0632\u0646!",
    "\u06CC\u0627\u062F\u062A \u0646\u0631\u0647 \u0627\u0645\u0631\u0648\u0632 \u0631\u0648\u0632 \u0642\u0633\u0637 \xAB{title}\xBB \u0647\u0633\u062A: {amount}.",
    "\u0628\u0627\u0646\u06A9 \u0645\u0646\u062A\u0638\u0631 {amount} \u0628\u0627\u0628\u062A \xAB{title}\xBB \u0646\u0634\u0633\u062A\u0647! \u0627\u0645\u0631\u0648\u0632 \u0648\u0642\u062A\u0634\u0647."
  ],
  store: [
    "\u0627\u0645\u0631\u0648\u0632 \u0642\u0633\u0637 \xAB{title}\xBB \u0633\u0631\u0631\u0633\u06CC\u062F\u0647: {amount}. \u06CC\u0647 \u0642\u062F\u0645 \u062F\u06CC\u06AF\u0647 \u0628\u0647 \u0645\u0627\u0644\u06A9\u06CC\u062A \u06A9\u0627\u0645\u0644 \u0646\u0632\u062F\u06CC\u06A9\u200C\u062A\u0631!",
    "\u0646\u0648\u0628\u062A \u0642\u0633\u0637 \xAB{title}\xBB \u0631\u0633\u06CC\u062F\u061B \u0627\u0645\u0631\u0648\u0632 {amount} \u0631\u0648 \u0631\u062F \u06A9\u0646 \u0628\u0631\u0647.",
    "\u0627\u0645\u0631\u0648\u0632 \u0631\u0648\u0632 \u062A\u0633\u0648\u06CC\u0647 \u0627\u06CC\u0646 \u0645\u0627\u0647 \xAB{title}\xBB \u0647\u0633\u062A: {amount}."
  ],
  digipay: [
    "\u0627\u0645\u0631\u0648\u0632 \u0646\u0648\u0628\u062A \u0642\u0633\u0637 \u062F\u06CC\u062C\u06CC\u200C\u067E\u06CC (\xAB{title}\xBB) \u0647\u0633\u062A: {amount}.",
    "\u062F\u06CC\u062C\u06CC\u200C\u067E\u06CC \u0627\u0645\u0631\u0648\u0632 {amount} \u0628\u0627\u0628\u062A \xAB{title}\xBB \u0645\u06CC\u200C\u062E\u0648\u0627\u062F\u061B \u062D\u0648\u0627\u0633\u062A \u0628\u0627\u0634\u0647 \u062C\u0631\u06CC\u0645\u0647 \u0646\u062E\u0648\u0631\u0647!",
    "\u06CC\u0647 \u06CC\u0627\u062F\u0622\u0648\u0631\u06CC \u062F\u0648\u0633\u062A\u0627\u0646\u0647: \u0627\u0645\u0631\u0648\u0632 \u0642\u0633\u0637 \xAB{title}\xBB \u0628\u0647 \u0645\u0628\u0644\u063A {amount} \u0633\u0631\u0631\u0633\u06CC\u062F \u0634\u062F\u0647."
  ],
  snapppay: [
    "\u0627\u0645\u0631\u0648\u0632 \u0646\u0648\u0628\u062A \u0642\u0633\u0637 \u0627\u0633\u0646\u067E\u200C\u067E\u06CC (\xAB{title}\xBB) \u0647\u0633\u062A: {amount}.",
    "\u0627\u0633\u0646\u067E\u200C\u067E\u06CC \u0627\u0645\u0631\u0648\u0632 \u0686\u0634\u0645\u200C\u0628\u0647\u200C\u0631\u0627\u0647 {amount} \u0628\u0631\u0627\u06CC \xAB{title}\xBB \u0647\u0633\u062A!",
    "\u0627\u0645\u0631\u0648\u0632 \u0648\u0642\u062A \u067E\u0631\u062F\u0627\u062E\u062A \xAB{title}\xBB \u0647\u0633\u062A: {amount}. \u067E\u0631\u062F\u0627\u062E\u062A \u06A9\u0647 \u06A9\u0631\u062F\u06CC \u062F\u06A9\u0645\u0647 \u067E\u0627\u06CC\u06CC\u0646 \u0631\u0648 \u0628\u0632\u0646."
  ],
  car: [
    "\u0627\u0645\u0631\u0648\u0632 \u0642\u0633\u0637 \u0645\u0627\u0634\u06CC\u0646 (\xAB{title}\xBB) \u0633\u0631\u0631\u0633\u06CC\u062F\u0647: {amount}.",
    "\u0686\u0631\u062E\u200C\u0647\u0627\u06CC \xAB{title}\xBB \u0627\u0645\u0631\u0648\u0632 \u0628\u0627 {amount} \u0645\u06CC\u200C\u0686\u0631\u062E\u0646! \u0646\u0648\u0628\u062A \u0642\u0633\u0637 \u0627\u06CC\u0646 \u0645\u0627\u0647\u0647.",
    "\u06CC\u0627\u062F\u062A \u0646\u0631\u0647 \u0627\u0645\u0631\u0648\u0632 {amount} \u0628\u0627\u0628\u062A \xAB{title}\xBB \u06A9\u0646\u0627\u0631 \u0628\u0630\u0627\u0631\u06CC."
  ],
  other: [
    "\u0627\u0645\u0631\u0648\u0632 \u0646\u0648\u0628\u062A \u0642\u0633\u0637 \xAB{title}\xBB \u0647\u0633\u062A: {amount}.",
    "\u06CC\u0647 \u06CC\u0627\u062F\u0622\u0648\u0631\u06CC \u06A9\u0648\u0686\u06CC\u06A9: \u0627\u0645\u0631\u0648\u0632 \u0633\u0631\u0631\u0633\u06CC\u062F \xAB{title}\xBB \u0628\u0647 \u0645\u0628\u0644\u063A {amount} \u0647\u0633\u062A.",
    "\u0627\u0645\u0631\u0648\u0632 \u0648\u0642\u062A \u067E\u0631\u062F\u0627\u062E\u062A \xAB{title}\xBB ({amount}) \u0631\u0633\u06CC\u062F\u0647!"
  ]
};
var TOMORROW_TEMPLATES = {
  bank_loan: [
    "\u0641\u0631\u062F\u0627 \u0646\u0648\u0628\u062A \u0642\u0633\u0637 \xAB{title}\xBB \u0647\u0633\u062A: {amount}. \u0627\u0632 \u0627\u0644\u0627\u0646 \u062D\u0648\u0627\u0633\u062A \u0628\u0647 \u0645\u0648\u062C\u0648\u062F\u06CC \u06A9\u0627\u0631\u062A \u0628\u0627\u0634\u0647.",
    "\u06CC\u0647 \u062E\u0628\u0631 \u06A9\u0648\u0686\u06CC\u06A9: \u0641\u0631\u062F\u0627 {amount} \u0628\u0627\u0628\u062A \xAB{title}\xBB \u0628\u0627\u06CC\u062F \u067E\u0631\u062F\u0627\u062E\u062A \u0628\u0634\u0647.",
    "\u0641\u0631\u062F\u0627 \u0631\u0648\u0632 \xAB{title}\xBB \u0647\u0633\u062A\u061B {amount} \u0622\u0645\u0627\u062F\u0647 \u0628\u0627\u0634\u0647 \u062E\u06CC\u0627\u0644\u062A \u0631\u0627\u062D\u062A\u200C\u062A\u0631\u0647."
  ],
  store: [
    "\u0641\u0631\u062F\u0627 \u0646\u0648\u0628\u062A \u0642\u0633\u0637 \xAB{title}\xBB \u0647\u0633\u062A: {amount}.",
    "\u0641\u0631\u062F\u0627 \u0633\u0631\u0631\u0633\u06CC\u062F \xAB{title}\xBB ({amount}) \u0645\u06CC\u200C\u0631\u0633\u0647\u061B \u06AF\u0641\u062A\u0645 \u0627\u0632 \u0627\u0645\u0634\u0628 \u062F\u0631 \u062C\u0631\u06CC\u0627\u0646 \u0628\u0627\u0634\u06CC.",
    "\u06CC\u06A9 \u0631\u0648\u0632 \u062A\u0627 \u0642\u0633\u0637 \xAB{title}\xBB: {amount}."
  ],
  digipay: [
    "\u0641\u0631\u062F\u0627 \u0646\u0648\u0628\u062A \u0642\u0633\u0637 \u062F\u06CC\u062C\u06CC\u200C\u067E\u06CC (\xAB{title}\xBB) \u0647\u0633\u062A: {amount}.",
    "\u0641\u0631\u062F\u0627 \u062F\u06CC\u062C\u06CC\u200C\u067E\u06CC {amount} \u0628\u0627\u0628\u062A \xAB{title}\xBB \u0645\u06CC\u200C\u062E\u0648\u0627\u062F\u060C \u06AF\u0641\u062A\u0645 \u06CC\u0627\u062F\u062A \u0628\u0645\u0648\u0646\u0647.",
    "\u06CC\u0647 \u06CC\u0627\u062F\u0622\u0648\u0631\u06CC \u067E\u06CC\u0634\u200C\u062F\u0633\u062A\u0627\u0646\u0647: \u0641\u0631\u062F\u0627 \u0642\u0633\u0637 \xAB{title}\xBB ({amount}) \u0633\u0631\u0631\u0633\u06CC\u062F\u0647."
  ],
  snapppay: [
    "\u0641\u0631\u062F\u0627 \u0646\u0648\u0628\u062A \u0642\u0633\u0637 \u0627\u0633\u0646\u067E\u200C\u067E\u06CC (\xAB{title}\xBB) \u0647\u0633\u062A: {amount}.",
    "\u0641\u0631\u062F\u0627 \u0627\u0633\u0646\u067E\u200C\u067E\u06CC \u06CC\u0627\u062F\u0634 \u0645\u06CC\u200C\u0627\u0641\u062A\u0647 \u06A9\u0647 {amount} \u0628\u0627\u0628\u062A \xAB{title}\xBB \u0645\u06CC\u200C\u062E\u0648\u0627\u062F\u061B \u062A\u0648 \u0632\u0648\u062F\u062A\u0631 \u06CC\u0627\u062F\u062A \u0628\u0627\u0634\u0647!",
    "\u0641\u0642\u0637 \u06CC\u0647 \u0631\u0648\u0632 \u0645\u0648\u0646\u062F\u0647 \u062A\u0627 \u0642\u0633\u0637 \xAB{title}\xBB: {amount}."
  ],
  car: [
    "\u0641\u0631\u062F\u0627 \u0646\u0648\u0628\u062A \u0642\u0633\u0637 \u0645\u0627\u0634\u06CC\u0646 (\xAB{title}\xBB) \u0647\u0633\u062A: {amount}.",
    "\u0641\u0631\u062F\u0627 {amount} \u0628\u0627\u0628\u062A \xAB{title}\xBB \u0633\u0631\u0631\u0633\u06CC\u062F \u0645\u06CC\u200C\u0634\u0647.",
    "\u06CC\u06A9 \u0631\u0648\u0632 \u0645\u0627\u0646\u062F\u0647 \u0628\u0647 \u0642\u0633\u0637 \xAB{title}\xBB ({amount})."
  ],
  other: [
    "\u0641\u0631\u062F\u0627 \u0646\u0648\u0628\u062A \u0642\u0633\u0637 \xAB{title}\xBB \u0647\u0633\u062A: {amount}.",
    "\u06AF\u0641\u062A\u0645 \u0627\u0632 \u0627\u0644\u0627\u0646 \u06CC\u0627\u062F\u062A \u0628\u0627\u0634\u0647: \u0641\u0631\u062F\u0627 {amount} \u0628\u0631\u0627\u06CC \xAB{title}\xBB \u0633\u0631\u0631\u0633\u06CC\u062F \u0645\u06CC\u200C\u0634\u0647.",
    "\u0641\u0631\u062F\u0627 \u0631\u0648\u0632 \u0642\u0633\u0637 \xAB{title}\xBB \u0647\u0633\u062A\u061B \u0645\u0628\u0644\u063A: {amount}."
  ]
};
var LATER_TEMPLATES = [
  "{days} \u0631\u0648\u0632 \u062F\u06CC\u06AF\u0647 \u0646\u0648\u0628\u062A \u0642\u0633\u0637 \xAB{title}\xBB \u0647\u0633\u062A: {amount}.",
  "\u06CC\u0647 \u06CC\u0627\u062F\u0622\u0648\u0631\u06CC \u0622\u0631\u0648\u0645: {days} \u0631\u0648\u0632 \u0645\u0648\u0646\u062F\u0647 \u062A\u0627 \u0633\u0631\u0631\u0633\u06CC\u062F \xAB{title}\xBB ({amount}).",
  "\u062D\u0648\u0627\u0633\u062A \u0628\u0627\u0634\u0647 {days} \u0631\u0648\u0632 \u062F\u06CC\u06AF\u0647 \u0628\u0627\u06CC\u062F {amount} \u0628\u0627\u0628\u062A \xAB{title}\xBB \u06A9\u0646\u0627\u0631 \u0628\u0630\u0627\u0631\u06CC.",
  "\u0634\u0645\u0627\u0631\u0634 \u0645\u0639\u06A9\u0648\u0633: {days} \u0631\u0648\u0632 \u062A\u0627 \u0642\u0633\u0637 \xAB{title}\xBB \u0628\u0647 \u0645\u0628\u0644\u063A {amount}.",
  "\u0641\u0642\u0637 \u0628\u0631\u0627\u06CC \u0628\u0631\u0646\u0627\u0645\u0647\u200C\u0631\u06CC\u0632\u06CC \u0628\u0647\u062A\u0631: {days} \u0631\u0648\u0632 \u062F\u06CC\u06AF\u0647 \u0642\u0633\u0637 \xAB{title}\xBB ({amount}) \u0633\u0631\u0631\u0633\u06CC\u062F \u0645\u06CC\u200C\u0634\u0647."
];
function pickReminderMessage(ctx, seed = Math.floor(Math.random() * 1e3)) {
  const amountText = formatToman(ctx.amount);
  let template;
  if (ctx.daysBefore <= 0) {
    const list = TODAY_TEMPLATES[ctx.provider] ?? TODAY_TEMPLATES.other;
    template = list[Math.abs(seed) % list.length];
  } else if (ctx.daysBefore === 1) {
    const list = TOMORROW_TEMPLATES[ctx.provider] ?? TOMORROW_TEMPLATES.other;
    template = list[Math.abs(seed) % list.length];
  } else {
    template = LATER_TEMPLATES[Math.abs(seed) % LATER_TEMPLATES.length];
  }
  return template.replace(/\{title\}/g, ctx.title).replace(/\{amount\}/g, amountText).replace(/\{days\}/g, toPersianDigits(ctx.daysBefore));
}
__name(pickReminderMessage, "pickReminderMessage");
function pickCompletionCongrats(planTitle) {
  const options = [
    `\u{1F389} \u0627\u06CC\u0648\u0644! \u0622\u062E\u0631\u06CC\u0646 \u0642\u0633\u0637 \xAB${planTitle}\xBB \u0647\u0645 \u067E\u0631\u062F\u0627\u062E\u062A \u0634\u062F \u0648 \u067E\u0631\u0648\u0646\u062F\u0647\u200C\u0634 \u0628\u0631\u0627\u06CC \u0647\u0645\u06CC\u0634\u0647 \u0628\u0633\u062A\u0647 \u0634\u062F!`,
    `\u{1F973} \u062A\u0628\u0631\u06CC\u06A9! \xAB${planTitle}\xBB \u0631\u0633\u0645\u0627\u064B \u062A\u0645\u0648\u0645 \u0634\u062F. \u0646\u0641\u0633 \u0631\u0627\u062D\u062A \u0628\u06A9\u0634!`,
    `\u2728 \u062F\u0645\u062A \u06AF\u0631\u0645! \u0647\u0645\u0647 \u0642\u0633\u0637\u200C\u0647\u0627\u06CC \xAB${planTitle}\xBB \u0635\u0627\u0641 \u0634\u062F \u0648 \u06CC\u0647 \u0628\u0627\u0631 \u062F\u06CC\u06AF\u0647 \u0633\u0628\u06A9\u200C\u062A\u0631 \u0634\u062F\u06CC.`
  ];
  return options[Math.floor(Math.random() * options.length)];
}
__name(pickCompletionCongrats, "pickCompletionCongrats");
function parseQuickAddMessage(text, todayIso) {
  const normalized = toEnglishDigits(text).trim();
  if (!normalized || normalized.startsWith("/"))
    return null;
  const countMatch = normalized.match(/(\d{1,2})\s*(?:ماهه|ماه|قسط)/);
  if (!countMatch)
    return null;
  const count = Number.parseInt(countMatch[1], 10);
  if (count < 1 || count > 120)
    return null;
  const amountMatch = normalized.match(/(\d+(?:[.,]\d+)?)\s*(میلیون|ملیون|هزار|تومن|تومان)/);
  if (!amountMatch)
    return null;
  const num = Number.parseFloat(amountMatch[1].replace(",", "."));
  const unit = amountMatch[2];
  let amount = 0;
  if (unit === "\u0645\u06CC\u0644\u06CC\u0648\u0646" || unit === "\u0645\u0644\u06CC\u0648\u0646") {
    amount = Math.round(num * 1e6);
  } else if (unit === "\u0647\u0632\u0627\u0631") {
    amount = Math.round(num * 1e3);
  } else {
    amount = Math.round(num);
  }
  if (amount <= 0)
    return null;
  let paidCount = 0;
  const paidMatch = normalized.match(
    /(\d{1,2})\s*(?:تاش|تا|قسطش|قسط)\s*(?:رو\s*)?(?:دادم|پرداخت\s*شده|پرداخت\s*کردم)/
  );
  if (paidMatch) {
    paidCount = Number.parseInt(paidMatch[1], 10);
    if (paidCount >= count)
      return null;
  }
  let provider = "other";
  if (/وام|بانک/.test(normalized))
    provider = "bank_loan";
  else if (/گوشی|موبایل|لپ‌تاپ|لپتاپ|آیفون/.test(normalized))
    provider = "store";
  else if (/دیجی‌پی|دیجی پی|دیجیپی/.test(normalized))
    provider = "digipay";
  else if (/اسنپ‌پی|اسنپ پی|اسنپپی/.test(normalized))
    provider = "snapppay";
  else if (/ماشین|خودرو/.test(normalized))
    provider = "car";
  const todayJ = gregorianToJalali(todayIso);
  let startJy = todayJ.jy;
  let startJm = todayJ.jm;
  let startJd = todayJ.jd;
  for (let i = 0; i < JALALI_MONTH_NAMES.length; i++) {
    const mName = JALALI_MONTH_NAMES[i];
    if (normalized.includes(mName)) {
      startJm = i + 1;
      if (startJm < todayJ.jm) {
        startJy = todayJ.jy + 1;
      }
      if (/اول/.test(normalized)) {
        startJd = 1;
      } else {
        const dayMatch = normalized.match(new RegExp(`(\\d{1,2})\\s*${mName}`));
        if (dayMatch) {
          startJd = Math.min(31, Math.max(1, Number.parseInt(dayMatch[1], 10)));
        }
      }
      break;
    }
  }
  const nextDueDate = jalaliToGregorianIso(startJy, startJm, startJd);
  const titlePart = normalized.split(/\d{1,2}\s*(?:ماهه|ماه|قسط)/)[0].replace(/ماهی|قسط|از/g, "").trim();
  const title = titlePart.length >= 2 ? titlePart : "\u0642\u0633\u0637 \u062C\u062F\u06CC\u062F";
  return {
    title,
    provider,
    count,
    paidCount,
    amount,
    nextDueDate
  };
}
__name(parseQuickAddMessage, "parseQuickAddMessage");

// src/worker/reminders.ts
function matchReminderDaysBefore(inst, remindDays, todayIso) {
  if (inst.paid_at || inst.archived)
    return null;
  if (inst.snoozed_until && inst.snoozed_until > todayIso)
    return null;
  const daysBefore = diffDaysIso(todayIso, inst.due_date);
  if (inst.snoozed_until === todayIso) {
    return daysBefore >= 0 ? daysBefore : 0;
  }
  if (daysBefore >= 0 && remindDays.includes(daysBefore)) {
    return daysBefore;
  }
  return null;
}
__name(matchReminderDaysBefore, "matchReminderDaysBefore");
async function runHourlyReminders(db, tg, now = /* @__PURE__ */ new Date()) {
  const tehran = getTehranNow(now);
  let remindersSent = 0;
  let weeklySummariesSent = 0;
  const { results: userRows } = await db.prepare("SELECT * FROM users WHERE remind_hour = ?").bind(tehran.hour).all();
  for (const rawUser of userRows ?? []) {
    try {
      const user = mapUserRow(rawUser);
      const { results: instRows } = await db.prepare(
        `SELECT i.id, i.plan_id, i.due_date, i.amount, i.paid_at, i.snoozed_until,
                p.title AS plan_title, p.provider, p.archived
         FROM installments i
         INNER JOIN plans p ON p.id = i.plan_id
         WHERE p.user_id = ? AND p.archived = 0 AND i.paid_at IS NULL`
      ).bind(user.id).all();
      const installments = (instRows ?? []).map((r) => ({
        id: Number(r.id),
        plan_id: Number(r.plan_id),
        due_date: String(r.due_date),
        amount: Number(r.amount),
        paid_at: null,
        snoozed_until: r.snoozed_until ? String(r.snoozed_until) : null,
        plan_title: String(r.plan_title),
        provider: String(r.provider),
        archived: false
      }));
      for (const inst of installments) {
        const daysBefore = matchReminderDaysBefore(inst, user.remind_days, tehran.isoDate);
        if (daysBefore === null)
          continue;
        const alreadySent = await db.prepare(
          "SELECT 1 FROM reminders_sent WHERE installment_id = ? AND days_before = ? LIMIT 1"
        ).bind(inst.id, daysBefore).first();
        if (alreadySent)
          continue;
        const text = pickReminderMessage(
          {
            title: inst.plan_title,
            provider: inst.provider,
            amount: inst.amount,
            daysBefore
          },
          inst.id + daysBefore
        );
        const ok = await tg.sendMessage(user.chat_id, text, {
          inline_keyboard: [
            [
              { text: "\u2705 \u067E\u0631\u062F\u0627\u062E\u062A \u0634\u062F", callback_data: `paid:${inst.id}` },
              { text: "\u23F0 \u0641\u0631\u062F\u0627 \u06CC\u0627\u062F\u0645 \u0628\u0646\u062F\u0627\u0632", callback_data: `snooze:${inst.id}` }
            ]
          ]
        });
        if (ok) {
          await db.prepare(
            "INSERT OR IGNORE INTO reminders_sent (installment_id, days_before) VALUES (?, ?)"
          ).bind(inst.id, daysBefore).run();
          remindersSent++;
        }
      }
      if (tehran.isFriday && user.weekly_summary && rawUser.weekly_summary_last_sent !== tehran.isoDate) {
        const weekEndIso = addDaysIso(tehran.isoDate, 7);
        const nextWeek = installments.filter((i) => i.due_date >= tehran.isoDate && i.due_date <= weekEndIso).sort((a, b) => a.due_date.localeCompare(b.due_date));
        if (nextWeek.length > 0) {
          const total = nextWeek.reduce((s, i) => s + i.amount, 0);
          const lines = nextWeek.map(
            (i, idx) => `${toPersianDigits(idx + 1)}. ${i.plan_title} \u2014 ${formatToman(i.amount)} (${formatJalaliDate(i.due_date, "long")})`
          );
          const summaryText = `\u{1F4C5} \u0633\u0644\u0627\u0645 ${user.name}! \u062E\u0644\u0627\u0635\u0647 \u0642\u0633\u0637\u200C\u0647\u0627\u06CC \u0647\u0641\u062A\u0647 \u067E\u06CC\u0634 \u0631\u0648:

` + lines.join("\n") + `

\u062C\u0645\u0639 \u06A9\u0644 \u0647\u0641\u062A\u0647: ${formatToman(total)}`;
          const ok = await tg.sendMessage(user.chat_id, summaryText);
          if (ok) {
            await db.prepare("UPDATE users SET weekly_summary_last_sent = ? WHERE id = ?").bind(tehran.isoDate, user.id).run();
            weeklySummariesSent++;
          }
        } else {
          await db.prepare("UPDATE users SET weekly_summary_last_sent = ? WHERE id = ?").bind(tehran.isoDate, user.id).run();
        }
      }
    } catch {
    }
  }
  return {
    tehranIsoDate: tehran.isoDate,
    tehranHour: tehran.hour,
    remindersSent,
    weeklySummariesSent
  };
}
__name(runHourlyReminders, "runHourlyReminders");

// node_modules/hono/dist/http-exception.js
var HTTPException = /* @__PURE__ */ __name(class extends Error {
  res;
  status;
  /**
  * Creates an instance of `HTTPException`.
  * @param status - HTTP status code for the exception. Defaults to 500.
  * @param options - Additional options for the exception.
  */
  constructor(status = 500, options) {
    super(options?.message, { cause: options?.cause });
    this.res = options?.res;
    this.status = status;
  }
  /**
  * Returns the response object associated with the exception.
  * If a response object is not provided, a new response is created with the error message and status code.
  * @returns The response object.
  */
  getResponse() {
    if (this.res)
      return new Response(this.res.body, {
        status: this.status,
        headers: this.res.headers
      });
    return new Response(this.message, { status: this.status });
  }
}, "HTTPException");

// node_modules/hono/dist/request/constants.js
var GET_MATCH_RESULT = Symbol();

// node_modules/hono/dist/utils/buffer.js
var bufferToFormData = /* @__PURE__ */ __name((arrayBuffer, contentType) => {
  return new Response(arrayBuffer, { headers: { "Content-Type": contentType.replace(/^[^;]+/, (mediaType) => mediaType.toLowerCase()) } }).formData();
}, "bufferToFormData");

// node_modules/hono/dist/utils/body.js
var MAX_NESTED_OBJECTS = 1e4;
var isRawRequest = /* @__PURE__ */ __name((request) => "headers" in request, "isRawRequest");
var parseBody = /* @__PURE__ */ __name(async (request, options = /* @__PURE__ */ Object.create(null)) => {
  const { all = false, dot = false } = options;
  const mediaType = (isRawRequest(request) ? request.headers : request.raw.headers).get("Content-Type")?.split(";")[0].trim().toLowerCase();
  if (mediaType === "multipart/form-data" || mediaType === "application/x-www-form-urlencoded")
    return parseFormData(request, {
      all,
      dot
    });
  return {};
}, "parseBody");
async function parseFormData(request, options) {
  if (!isRawRequest(request) && request.bodyCache.formData)
    return convertFormDataToBodyData(await request.bodyCache.formData, options);
  const headers = isRawRequest(request) ? request.headers : request.raw.headers;
  const arrayBuffer = await request.arrayBuffer();
  const formDataPromise = bufferToFormData(arrayBuffer, headers.get("Content-Type") || "");
  if (!isRawRequest(request))
    request.bodyCache.formData = formDataPromise;
  const formData = await formDataPromise;
  if (formData)
    return convertFormDataToBodyData(formData, options);
  return {};
}
__name(parseFormData, "parseFormData");
function convertFormDataToBodyData(formData, options) {
  const form = /* @__PURE__ */ Object.create(null);
  const nestingState = { count: 0 };
  formData.forEach((value, key) => {
    if (!(options.all || key.endsWith("[]")))
      form[key] = value;
    else
      handleParsingAllValues(form, key, value);
  });
  if (options.dot)
    Object.entries(form).forEach(([key, value]) => {
      if (key.includes(".")) {
        handleParsingNestedValues(form, key, value, nestingState);
        delete form[key];
      }
    });
  return form;
}
__name(convertFormDataToBodyData, "convertFormDataToBodyData");
var handleParsingAllValues = /* @__PURE__ */ __name((form, key, value) => {
  if (form[key] !== void 0) {
    if (Array.isArray(form[key]))
      form[key].push(value);
    else
      form[key] = [form[key], value];
  } else if (!key.endsWith("[]"))
    form[key] = value;
  else
    form[key] = [value];
}, "handleParsingAllValues");
var handleParsingNestedValues = /* @__PURE__ */ __name((form, key, value, state) => {
  if (/(?:^|\.)(?:__proto__|constructor\.prototype)\./.test(key))
    return;
  let nestedForm = form;
  const keys = key.split(".", 34);
  if (keys.length > 33)
    throwNestingLimitExceeded();
  keys.forEach((key2, index) => {
    if (index === keys.length - 1)
      nestedForm[key2] = value;
    else {
      if (!nestedForm[key2] || typeof nestedForm[key2] !== "object" || Array.isArray(nestedForm[key2]) || nestedForm[key2] instanceof File) {
        if (state.count++ >= MAX_NESTED_OBJECTS)
          throwNestingLimitExceeded();
        nestedForm[key2] = /* @__PURE__ */ Object.create(null);
      }
      nestedForm = nestedForm[key2];
    }
  });
}, "handleParsingNestedValues");
var throwNestingLimitExceeded = /* @__PURE__ */ __name(() => {
  throw new Error("Nesting limit exceeded");
}, "throwNestingLimitExceeded");

// node_modules/hono/dist/utils/url.js
var splitPath = /* @__PURE__ */ __name((path) => {
  const paths = path.split("/");
  if (paths[0] === "")
    paths.shift();
  return paths;
}, "splitPath");
var splitRoutingPath = /* @__PURE__ */ __name((routePath2) => {
  const { groups, path } = extractGroupsFromPath(routePath2);
  const paths = splitPath(path);
  return replaceGroupMarks(paths, groups);
}, "splitRoutingPath");
var extractGroupsFromPath = /* @__PURE__ */ __name((path) => {
  const groups = [];
  path = path.replace(/\{[^}]+\}/g, (match2, index) => {
    const mark = `@${index}`;
    groups.push([mark, match2]);
    return mark;
  });
  return {
    groups,
    path
  };
}, "extractGroupsFromPath");
var replaceGroupMarks = /* @__PURE__ */ __name((paths, groups) => {
  for (let i = groups.length - 1; i >= 0; i--) {
    const [mark] = groups[i];
    for (let j = paths.length - 1; j >= 0; j--)
      if (paths[j].includes(mark)) {
        paths[j] = paths[j].replace(mark, groups[i][1]);
        break;
      }
  }
  return paths;
}, "replaceGroupMarks");
var patternCache = {};
var getPattern = /* @__PURE__ */ __name((label, next) => {
  if (label === "*")
    return "*";
  const match2 = label.match(/^\:([^\{\}]+)(?:\{(.+)\})?$/);
  if (match2) {
    const cacheKey = `${label}#${next}`;
    if (!patternCache[cacheKey]) {
      if (match2[2])
        patternCache[cacheKey] = next && next[0] !== ":" && next[0] !== "*" ? [
          cacheKey,
          match2[1],
          new RegExp(`^(?:${match2[2]})(?=/${next})`)
        ] : [
          label,
          match2[1],
          new RegExp(`^(?:${match2[2]})$`)
        ];
      else
        patternCache[cacheKey] = [
          label,
          match2[1],
          true
        ];
    }
    return patternCache[cacheKey];
  }
  return null;
}, "getPattern");
var tryDecode = /* @__PURE__ */ __name((str, decoder) => {
  try {
    return decoder(str);
  } catch {
    return str.replace(/(?:%[0-9A-Fa-f]{2})+/g, (match2) => {
      try {
        return decoder(match2);
      } catch {
        return match2;
      }
    });
  }
}, "tryDecode");
var decodeURIWithPreservedPercent = /* @__PURE__ */ __name((value) => decodeURI(value.includes("%25") ? value.replace(/%25/g, "%2525") : value), "decodeURIWithPreservedPercent");
var getPath = /* @__PURE__ */ __name((request) => {
  const url = request.url;
  const start = url.charCodeAt(0) === 47 ? 0 : url.indexOf("/", url.indexOf(":") + 4);
  let i = start;
  for (; i < url.length; i++) {
    const charCode = url.charCodeAt(i);
    if (charCode === 37) {
      const queryIndex = url.indexOf("?", i);
      const hashIndex = url.indexOf("#", i);
      const end = queryIndex === -1 ? hashIndex === -1 ? void 0 : hashIndex : hashIndex === -1 ? queryIndex : Math.min(queryIndex, hashIndex);
      const path = url.slice(start, end);
      const decoded = tryDecode(path, decodeURIWithPreservedPercent);
      if (/%(?![0-9A-Fa-f]{2})/.test(path)) {
        const rewritten = new URL("http://localhost");
        rewritten.pathname = decoded.replace(/[\\\t\n\r]/g, encodeURIComponent);
        if (tryDecode(rewritten.pathname, decodeURIWithPreservedPercent) !== decoded)
          return tryDecode(path.replace(/%(?![0-9A-Fa-f]{2})/g, "%25"), decodeURIWithPreservedPercent);
      }
      return decoded;
    } else if (charCode === 63 || charCode === 35)
      break;
  }
  return url.slice(start, i);
}, "getPath");
var getPathNoStrict = /* @__PURE__ */ __name((request) => {
  const result = getPath(request);
  return result.length > 1 && result.at(-1) === "/" ? result.slice(0, -1) : result;
}, "getPathNoStrict");
var mergePath = /* @__PURE__ */ __name((base, sub, ...rest) => {
  if (rest.length)
    sub = mergePath(sub, ...rest);
  return `${base?.[0] === "/" ? "" : "/"}${base}${sub === "/" ? "" : `${base?.at(-1) === "/" ? "" : "/"}${sub?.[0] === "/" ? sub.slice(1) : sub}`}`;
}, "mergePath");
var checkOptionalParameter = /* @__PURE__ */ __name((path) => {
  if (path.charCodeAt(path.length - 1) !== 63 || !path.includes(":"))
    return null;
  const segments = path.split("/");
  const results = [];
  let basePath = "";
  segments.forEach((segment) => {
    if (segment !== "" && !/\:/.test(segment))
      basePath += "/" + segment;
    else if (/\:/.test(segment)) {
      if (segment.charCodeAt(segment.length - 1) === 63) {
        if (results.length === 0 && basePath === "")
          results.push("/");
        else
          results.push(basePath);
        const optionalSegment = segment.slice(0, -1);
        basePath += "/" + optionalSegment;
        results.push(basePath);
      } else
        basePath += "/" + segment;
    }
  });
  return results.filter((v, i, a) => a.indexOf(v) === i);
}, "checkOptionalParameter");
var tryDecodeURIComponent = /* @__PURE__ */ __name((str) => str.indexOf("%") !== -1 ? tryDecode(str, decodeURIComponent_) : str, "tryDecodeURIComponent");
var _decodeURI = /* @__PURE__ */ __name((value) => {
  if (value.indexOf("+") !== -1)
    value = value.replace(/\+/g, " ");
  return tryDecodeURIComponent(value);
}, "_decodeURI");
var _getQueryParam = /* @__PURE__ */ __name((url, key, multiple) => {
  const hashIndex = url.indexOf("#", 8);
  if (hashIndex !== -1)
    url = url.slice(0, hashIndex);
  let encoded;
  if (!multiple && key && !/[%+&=]/.test(key)) {
    const queryIndex = url.indexOf("?", 8);
    let keyIndex2 = queryIndex;
    if (keyIndex2 === -1)
      return;
    if (!url.startsWith(key, keyIndex2 + 1))
      keyIndex2 = url.indexOf(`&${key}`, keyIndex2 + 1);
    while (keyIndex2 !== -1) {
      const trailingKeyCode = url.charCodeAt(keyIndex2 + key.length + 1);
      if (trailingKeyCode === 61 || trailingKeyCode === 38 || isNaN(trailingKeyCode)) {
        if (keyIndex2 > queryIndex && /(?:^|&)[^=&]*[%+]/.test(url.slice(queryIndex + 1, keyIndex2)))
          break;
        if (trailingKeyCode === 61) {
          const valueIndex = keyIndex2 + key.length + 2;
          const endIndex = url.indexOf("&", valueIndex);
          return _decodeURI(url.slice(valueIndex, endIndex === -1 ? void 0 : endIndex));
        }
        return "";
      }
      keyIndex2 = url.indexOf(`&${key}`, keyIndex2 + 1);
    }
    encoded = /[%+]/.test(url);
    if (!encoded)
      return;
  }
  const results = /* @__PURE__ */ Object.create(null);
  encoded ??= /[%+]/.test(url);
  let keyIndex = url.indexOf("?", 8);
  while (keyIndex !== -1) {
    const nextKeyIndex = url.indexOf("&", keyIndex + 1);
    let valueIndex = url.indexOf("=", keyIndex);
    if (valueIndex > nextKeyIndex && nextKeyIndex !== -1)
      valueIndex = -1;
    let name = url.slice(keyIndex + 1, valueIndex === -1 ? nextKeyIndex === -1 ? void 0 : nextKeyIndex : valueIndex);
    if (encoded)
      name = _decodeURI(name);
    keyIndex = nextKeyIndex;
    if (name === "")
      continue;
    let value;
    if (valueIndex === -1)
      value = "";
    else {
      value = url.slice(valueIndex + 1, nextKeyIndex === -1 ? void 0 : nextKeyIndex);
      if (encoded)
        value = _decodeURI(value);
    }
    if (multiple) {
      if (!(results[name] && Array.isArray(results[name])))
        results[name] = [];
      results[name].push(value);
    } else
      results[name] ??= value;
  }
  return key ? results[key] : results;
}, "_getQueryParam");
var getQueryParam = _getQueryParam;
var getQueryParams = /* @__PURE__ */ __name((url, key) => {
  return _getQueryParam(url, key, true);
}, "getQueryParams");
var decodeURIComponent_ = decodeURIComponent;

// node_modules/hono/dist/request.js
var HonoRequest = /* @__PURE__ */ __name(class {
  /**
  * `.raw` can get the raw Request object.
  *
  * @see {@link https://hono.dev/docs/api/request#raw}
  *
  * @example
  * ```ts
  * // For Cloudflare Workers
  * app.post('/', async (c) => {
  *   const metadata = c.req.raw.cf?.hostMetadata?
  *   ...
  * })
  * ```
  */
  raw;
  #validatedData;
  #matchResult;
  routeIndex = 0;
  /**
  * `.path` can get the pathname of the request.
  *
  * @see {@link https://hono.dev/docs/api/request#path}
  *
  * @example
  * ```ts
  * app.get('/about/me', (c) => {
  *   const pathname = c.req.path // `/about/me`
  * })
  * ```
  */
  path;
  bodyCache = {};
  constructor(request, path = "/", matchResult = [[]]) {
    this.raw = request;
    this.path = path;
    this.#matchResult = matchResult;
  }
  param(key) {
    return key ? this.#getDecodedParam(key) : this.#getAllDecodedParams();
  }
  #getDecodedParam(key) {
    const paramKey = this.#matchResult[0][this.routeIndex]?.[1][key];
    const param = this.#getParamValue(paramKey);
    return param && tryDecodeURIComponent(param);
  }
  #getAllDecodedParams() {
    const decoded = {};
    const keys = Object.keys(this.#matchResult[0][this.routeIndex]?.[1] ?? {});
    for (const key of keys) {
      const value = this.#getParamValue(this.#matchResult[0][this.routeIndex][1][key]);
      if (value !== void 0)
        decoded[key] = tryDecodeURIComponent(value);
    }
    return decoded;
  }
  #getParamValue(paramKey) {
    return this.#matchResult[1] ? this.#matchResult[1][paramKey] : paramKey;
  }
  query(key) {
    return getQueryParam(this.url, key);
  }
  queries(key) {
    return getQueryParams(this.url, key);
  }
  header(name) {
    if (name)
      return this.raw.headers.get(name) ?? void 0;
    const headerData = /* @__PURE__ */ Object.create(null);
    this.raw.headers.forEach((value, key) => {
      headerData[key] = value;
    });
    return headerData;
  }
  async parseBody(options) {
    return parseBody(this, options);
  }
  #cachedBody = (key) => {
    const { bodyCache, raw: raw2 } = this;
    const cachedBody = bodyCache[key];
    if (cachedBody)
      return cachedBody;
    for (const anyCachedKey in bodyCache)
      return bodyCache[anyCachedKey].then((body) => {
        if (anyCachedKey === "json")
          body = JSON.stringify(body);
        const contentType = anyCachedKey === "formData" ? void 0 : raw2.headers.get("content-type");
        return new Response(body, { headers: contentType ? { "Content-Type": contentType } : void 0 })[key]();
      });
    return bodyCache[key] = raw2[key]();
  };
  /**
  * `.json()` can parse Request body of type `application/json`
  *
  * @see {@link https://hono.dev/docs/api/request#json}
  *
  * @example
  * ```ts
  * app.post('/entry', async (c) => {
  *   const body = await c.req.json()
  * })
  * ```
  */
  json() {
    return this.#cachedBody("text").then((text) => JSON.parse(text));
  }
  /**
  * `.text()` can parse Request body of type `text/plain`
  *
  * @see {@link https://hono.dev/docs/api/request#text}
  *
  * @example
  * ```ts
  * app.post('/entry', async (c) => {
  *   const body = await c.req.text()
  * })
  * ```
  */
  text() {
    return this.#cachedBody("text");
  }
  /**
  * `.arrayBuffer()` parse Request body as an `ArrayBuffer`
  *
  * @see {@link https://hono.dev/docs/api/request#arraybuffer}
  *
  * @example
  * ```ts
  * app.post('/entry', async (c) => {
  *   const body = await c.req.arrayBuffer()
  * })
  * ```
  */
  arrayBuffer() {
    return this.#cachedBody("arrayBuffer");
  }
  /**
  * `.bytes()` parses the request body as a `Uint8Array`.
  *
  * @see {@link https://hono.dev/docs/api/request#bytes}
  *
  * @example
  * ```ts
  * app.post('/entry', async (c) => {
  *   const body = await c.req.bytes()
  * })
  * ```
  */
  bytes() {
    return this.#cachedBody("arrayBuffer").then((buffer) => new Uint8Array(buffer));
  }
  /**
  * Parses the request body as a `Blob`.
  * @example
  * ```ts
  * app.post('/entry', async (c) => {
  *   const body = await c.req.blob();
  * });
  * ```
  * @see https://hono.dev/docs/api/request#blob
  */
  blob() {
    return this.#cachedBody("blob");
  }
  /**
  * Parses the request body as `FormData`.
  * @example
  * ```ts
  * app.post('/entry', async (c) => {
  *   const body = await c.req.formData();
  * });
  * ```
  * @see https://hono.dev/docs/api/request#formdata
  */
  formData() {
    return this.#cachedBody("formData");
  }
  /**
  * Adds validated data to the request.
  *
  * @param target - The target of the validation.
  * @param data - The validated data to add.
  */
  addValidatedData(target, data) {
    (this.#validatedData ??= {})[target] = data;
  }
  valid(target) {
    return this.#validatedData?.[target];
  }
  /**
  * `.url` can get the request url strings.
  *
  * @see {@link https://hono.dev/docs/api/request#url}
  *
  * @example
  * ```ts
  * app.get('/about/me', (c) => {
  *   const url = c.req.url // `http://localhost:8787/about/me`
  *   ...
  * })
  * ```
  */
  get url() {
    return this.raw.url;
  }
  /**
  * `.method` can get the method name of the request.
  *
  * @see {@link https://hono.dev/docs/api/request#method}
  *
  * @example
  * ```ts
  * app.get('/about/me', (c) => {
  *   const method = c.req.method // `GET`
  * })
  * ```
  */
  get method() {
    return this.raw.method;
  }
  get [GET_MATCH_RESULT]() {
    return this.#matchResult;
  }
  /**
  * `.matchedRoutes` can return a matched route in the handler
  *
  * @deprecated
  *
  * Use matchedRoutes helper defined in "hono/route" instead.
  *
  * @see {@link https://hono.dev/docs/api/request#matchedroutes}
  *
  * @example
  * ```ts
  * app.use('*', async function logger(c, next) {
  *   await next()
  *   c.req.matchedRoutes.forEach(({ handler, method, path }, i) => {
  *     const name = handler.name || (handler.length < 2 ? '[handler]' : '[middleware]')
  *     console.log(
  *       method,
  *       ' ',
  *       path,
  *       ' '.repeat(Math.max(10 - path.length, 0)),
  *       name,
  *       i === c.req.routeIndex ? '<- respond from here' : ''
  *     )
  *   })
  * })
  * ```
  */
  get matchedRoutes() {
    return this.#matchResult[0].map(([[, route]]) => route);
  }
  /**
  * `.routePath` can retrieve the path registered within the handler
  *
  * @deprecated
  *
  * Use routePath helper defined in "hono/route" instead.
  *
  * @see {@link https://hono.dev/docs/api/request#routepath}
  *
  * @example
  * ```ts
  * app.get('/posts/:id', (c) => {
  *   return c.json({ path: c.req.routePath })
  * })
  * ```
  */
  get routePath() {
    return this.#matchResult[0].map(([[, route]]) => route)[this.routeIndex].path;
  }
}, "HonoRequest");

// node_modules/hono/dist/utils/html.js
var HtmlEscapedCallbackPhase = {
  Stringify: 1,
  BeforeStream: 2,
  Stream: 3
};
var raw = /* @__PURE__ */ __name((value, callbacks) => {
  const escapedString = new String(value);
  escapedString.isEscaped = true;
  escapedString.callbacks = callbacks;
  return escapedString;
}, "raw");
var resolveCallback = /* @__PURE__ */ __name(async (str, phase, preserveCallbacks, context, buffer) => {
  if (typeof str === "object" && !(str instanceof String)) {
    if (!(str instanceof Promise))
      str = str.toString();
    if (str instanceof Promise)
      str = await str;
  }
  const callbacks = str.callbacks;
  if (!callbacks?.length)
    return Promise.resolve(str);
  if (buffer)
    buffer[0] += str;
  else
    buffer = [str];
  const resStr = Promise.all(callbacks.map((c) => c({
    phase,
    buffer,
    context
  }))).then((res) => Promise.all(res.filter(Boolean).map((str2) => resolveCallback(str2, phase, false, context, buffer))).then(() => buffer[0]));
  if (preserveCallbacks)
    return raw(await resStr, callbacks);
  else
    return resStr;
}, "resolveCallback");

// node_modules/hono/dist/context.js
var TEXT_PLAIN = "text/plain; charset=UTF-8";
var setDefaultContentType = /* @__PURE__ */ __name((contentType, headers) => {
  return {
    "Content-Type": contentType,
    ...headers
  };
}, "setDefaultContentType");
var createResponseInstance = /* @__PURE__ */ __name((body, init) => new Response(body, init), "createResponseInstance");
var Context = /* @__PURE__ */ __name(class {
  #rawRequest;
  #req;
  /**
  * `.env` can get bindings (environment variables, secrets, KV namespaces, D1 database, R2 bucket etc.) in Cloudflare Workers.
  *
  * @see {@link https://hono.dev/docs/api/context#env}
  *
  * @example
  * ```ts
  * // Environment object for Cloudflare Workers
  * app.get('*', async c => {
  *   const counter = c.env.COUNTER
  * })
  * ```
  */
  env = {};
  #var;
  finalized = false;
  /**
  * `.error` can get the error object from the middleware if the Handler throws an error.
  *
  * @see {@link https://hono.dev/docs/api/context#error}
  *
  * @example
  * ```ts
  * app.use('*', async (c, next) => {
  *   await next()
  *   if (c.error) {
  *     // do something...
  *   }
  * })
  * ```
  */
  error;
  #status;
  #executionCtx;
  #res;
  #layout;
  #renderer;
  #notFoundHandler;
  #preparedHeaders;
  #matchResult;
  #path;
  /**
  * Creates an instance of the Context class.
  *
  * @param req - The Request object.
  * @param options - Optional configuration options for the context.
  */
  constructor(req, options) {
    this.#rawRequest = req;
    if (options) {
      this.#executionCtx = options.executionCtx;
      this.env = options.env;
      this.#notFoundHandler = options.notFoundHandler;
      this.#path = options.path;
      this.#matchResult = options.matchResult;
    }
  }
  /**
  * `.req` is the instance of {@link HonoRequest}.
  */
  get req() {
    this.#req ??= new HonoRequest(this.#rawRequest, this.#path, this.#matchResult);
    return this.#req;
  }
  /**
  * @see {@link https://hono.dev/docs/api/context#event}
  * The FetchEvent associated with the current request.
  *
  * @throws Will throw an error if the context does not have a FetchEvent.
  */
  get event() {
    if (this.#executionCtx && "respondWith" in this.#executionCtx)
      return this.#executionCtx;
    else
      throw Error("This context has no FetchEvent");
  }
  /**
  * @see {@link https://hono.dev/docs/api/context#executionctx}
  * The ExecutionContext associated with the current request.
  *
  * @throws Will throw an error if the context does not have an ExecutionContext.
  */
  get executionCtx() {
    if (this.#executionCtx)
      return this.#executionCtx;
    else
      throw Error("This context has no ExecutionContext");
  }
  /**
  * @see {@link https://hono.dev/docs/api/context#res}
  * The Response object for the current request.
  */
  get res() {
    return this.#res ||= createResponseInstance(null, { headers: this.#preparedHeaders ??= new Headers() });
  }
  /**
  * Sets the Response object for the current request.
  *
  * @param _res - The Response object to set.
  */
  set res(_res) {
    if (this.#res && _res) {
      _res = createResponseInstance(_res.body, _res);
      for (const [k, v] of this.#res.headers.entries()) {
        if (k === "content-type")
          continue;
        if (k === "set-cookie") {
          const cookies = this.#res.headers.getSetCookie();
          _res.headers.delete("set-cookie");
          for (const cookie of cookies)
            _res.headers.append("set-cookie", cookie);
        } else
          _res.headers.set(k, v);
      }
    }
    this.#res = _res;
    this.finalized = true;
  }
  /**
  * `.render()` can create a response within a layout.
  *
  * @see {@link https://hono.dev/docs/api/context#render-setrenderer}
  *
  * @example
  * ```ts
  * app.get('/', (c) => {
  *   return c.render('Hello!')
  * })
  * ```
  */
  render = (...args) => {
    this.#renderer ??= (content) => this.html(content);
    return this.#renderer(...args);
  };
  /**
  * Sets the layout for the response.
  *
  * @param layout - The layout to set.
  * @returns The layout function.
  */
  setLayout = (layout) => this.#layout = layout;
  /**
  * Gets the current layout for the response.
  *
  * @returns The current layout function.
  */
  getLayout = () => this.#layout;
  /**
  * `.setRenderer()` can set the layout in the custom middleware.
  *
  * @see {@link https://hono.dev/docs/api/context#render-setrenderer}
  *
  * @example
  * ```tsx
  * app.use('*', async (c, next) => {
  *   c.setRenderer((content) => {
  *     return c.html(
  *       <html>
  *         <body>
  *           <p>{content}</p>
  *         </body>
  *       </html>
  *     )
  *   })
  *   await next()
  * })
  * ```
  */
  setRenderer = (renderer) => {
    this.#renderer = renderer;
  };
  /**
  * `.header()` can set headers.
  *
  * @see {@link https://hono.dev/docs/api/context#header}
  *
  * @example
  * ```ts
  * app.get('/welcome', (c) => {
  *   // Set headers
  *   c.header('X-Message', 'Hello!')
  *   c.header('Content-Type', 'text/plain')
  *
  *   // Append multiple headers using the append option (e.g. Vary)
  *   c.header('Vary', 'Accept-Encoding', { append: true })
  *   c.header('Vary', 'User-Agent', { append: true })
  *
  *   return c.body('Thank you for coming')
  * })
  * ```
  */
  header = (name, value, options) => {
    if (this.finalized && !this.#res.bodyUsed)
      this.#res = createResponseInstance(this.#res.body, this.#res);
    const headers = this.#res ? this.#res.headers : this.#preparedHeaders ??= new Headers();
    if (value === void 0)
      headers.delete(name);
    else if (options?.append)
      headers.append(name, value);
    else
      headers.set(name, value);
  };
  status = (status) => {
    this.#status = status;
  };
  /**
  * `.set()` can set the value specified by the key.
  *
  * @see {@link https://hono.dev/docs/api/context#set-get}
  *
  * @example
  * ```ts
  * app.use('*', async (c, next) => {
  *   c.set('message', 'Hono is hot!!')
  *   await next()
  * })
  * ```
  */
  set = (key, value) => {
    this.#var ??= /* @__PURE__ */ new Map();
    this.#var.set(key, value);
  };
  /**
  * `.get()` can use the value specified by the key.
  *
  * @see {@link https://hono.dev/docs/api/context#set-get}
  *
  * @example
  * ```ts
  * app.get('/', (c) => {
  *   const message = c.get('message')
  *   return c.text(`The message is "${message}"`)
  * })
  * ```
  */
  get = (key) => {
    return this.#var ? this.#var.get(key) : void 0;
  };
  /**
  * `.var` can access the value of a variable.
  *
  * @see {@link https://hono.dev/docs/api/context#var}
  *
  * @example
  * ```ts
  * const result = c.var.client.oneMethod()
  * ```
  */
  get var() {
    if (!this.#var)
      return {};
    return Object.fromEntries(this.#var);
  }
  #newResponse(data, arg, headers) {
    let responseHeaders = this.#res ? new Headers(this.#res.headers) : this.#preparedHeaders;
    if (typeof arg === "object" && arg.headers) {
      responseHeaders ??= new Headers();
      for (const [key, value] of new Headers(arg.headers))
        if (key === "set-cookie")
          responseHeaders.append(key, value);
        else
          responseHeaders.set(key, value);
    }
    if (headers) {
      if (!responseHeaders) {
        let count = 0;
        for (const k in headers)
          if (++count > 1 || typeof headers[k] !== "string") {
            responseHeaders = new Headers();
            break;
          }
      }
      if (responseHeaders)
        for (const k in headers) {
          const v = headers[k];
          if (typeof v === "string")
            responseHeaders.set(k, v);
          else {
            responseHeaders.delete(k);
            for (const v2 of v)
              responseHeaders.append(k, v2);
          }
        }
    }
    const status = typeof arg === "number" ? arg : arg?.status ?? this.#status;
    return createResponseInstance(data, {
      status,
      headers: responseHeaders ?? headers
    });
  }
  newResponse = (...args) => this.#newResponse(...args);
  /**
  * `.body()` can return the HTTP response.
  * You can set headers with `.header()` and set HTTP status code with `.status`.
  * This can also be set in `.text()`, `.json()` and so on.
  *
  * @see {@link https://hono.dev/docs/api/context#body}
  *
  * @example
  * ```ts
  * app.get('/welcome', (c) => {
  *   // Set headers
  *   c.header('X-Message', 'Hello!')
  *   c.header('Content-Type', 'text/plain')
  *   // Set HTTP status code
  *   c.status(201)
  *
  *   // Return the response body
  *   return c.body('Thank you for coming')
  * })
  * ```
  */
  body = (data, arg, headers) => this.#newResponse(data, arg, headers);
  /**
  * `.text()` can render text as `Content-Type:text/plain`.
  *
  * @see {@link https://hono.dev/docs/api/context#text}
  *
  * @example
  * ```ts
  * app.get('/say', (c) => {
  *   return c.text('Hello!')
  * })
  * ```
  */
  text = (text, arg, headers) => {
    return !this.#preparedHeaders && !this.#status && !arg && !headers && !this.finalized ? new Response(text) : this.#newResponse(text, arg, setDefaultContentType(TEXT_PLAIN, headers));
  };
  /**
  * `.json()` can render JSON as `Content-Type:application/json`.
  *
  * @see {@link https://hono.dev/docs/api/context#json}
  *
  * @example
  * ```ts
  * app.get('/api', (c) => {
  *   return c.json({ message: 'Hello!' })
  * })
  * ```
  */
  json = (object, arg, headers) => {
    return this.#newResponse(JSON.stringify(object), arg, setDefaultContentType("application/json", headers));
  };
  html = (html, arg, headers) => {
    const res = /* @__PURE__ */ __name((html2) => this.#newResponse(html2, arg, setDefaultContentType("text/html; charset=UTF-8", headers)), "res");
    return typeof html === "object" ? resolveCallback(html, HtmlEscapedCallbackPhase.Stringify, false, {}).then(res) : res(html);
  };
  /**
  * `.redirect()` can Redirect, default status code is 302.
  *
  * @see {@link https://hono.dev/docs/api/context#redirect}
  *
  * @example
  * ```ts
  * app.get('/redirect', (c) => {
  *   return c.redirect('/')
  * })
  * app.get('/redirect-permanently', (c) => {
  *   return c.redirect('/', 301)
  * })
  * ```
  */
  redirect = (location, status) => {
    const locationString = String(location);
    this.header("Location", !/[^\x00-\xFF]/.test(locationString) ? locationString : encodeURI(locationString));
    return this.newResponse(null, status ?? 302);
  };
  /**
  * `.notFound()` can return the Not Found Response.
  *
  * @see {@link https://hono.dev/docs/api/context#notfound}
  *
  * @example
  * ```ts
  * app.get('/notfound', (c) => {
  *   return c.notFound()
  * })
  * ```
  */
  notFound = () => {
    this.#notFoundHandler ??= () => createResponseInstance();
    return this.#notFoundHandler(this);
  };
}, "Context");

// node_modules/hono/dist/compose.js
var compose = /* @__PURE__ */ __name((middleware, onError, onNotFound) => {
  return (context, next) => {
    let index = -1;
    return dispatch(0);
    async function dispatch(i) {
      if (i <= index)
        throw new Error("next() called multiple times");
      index = i;
      let res;
      let isError = false;
      let handler;
      if (middleware[i]) {
        handler = middleware[i][0][0];
        context.req.routeIndex = i;
      } else
        handler = i === middleware.length && next || void 0;
      if (handler)
        try {
          res = await handler(context, () => dispatch(i + 1));
        } catch (err) {
          if (err instanceof Error && onError) {
            context.error = err;
            res = await onError(err, context);
            isError = true;
          } else
            throw err;
        }
      else if (context.finalized === false && onNotFound)
        res = await onNotFound(context);
      if (res && (context.finalized === false || isError))
        context.res = res;
      return context;
    }
    __name(dispatch, "dispatch");
  };
}, "compose");

// node_modules/hono/dist/helper/route/index.js
var matchedRoutes = /* @__PURE__ */ __name((c) => c.req[GET_MATCH_RESULT][0].map(([[, route]]) => route), "matchedRoutes");
var routePath = /* @__PURE__ */ __name((c, index) => matchedRoutes(c).at(index ?? c.req.routeIndex)?.path ?? "", "routePath");

// node_modules/hono/dist/router.js
var METHODS = [
  "get",
  "post",
  "put",
  "delete",
  "options",
  "patch",
  "query"
];
var MESSAGE_MATCHER_IS_ALREADY_BUILT = "Can not add a route since the matcher is already built.";
var UnsupportedPathError = /* @__PURE__ */ __name(class extends Error {
}, "UnsupportedPathError");

// node_modules/hono/dist/utils/constants.js
var COMPOSED_HANDLER = "__COMPOSED_HANDLER";

// node_modules/hono/dist/utils/mount.js
var countTrailingSlashes = /* @__PURE__ */ __name((path) => {
  let index = path.length;
  while (index > 0 && path.charCodeAt(index - 1) === 47)
    index--;
  return path.length - index;
}, "countTrailingSlashes");
var getPathPrefixLength = /* @__PURE__ */ __name((c, pathPrefix, routePath2) => {
  if (!/[:*]/.test(pathPrefix))
    return pathPrefix.length;
  const path = c.req.path;
  const matchResult = c.req[GET_MATCH_RESULT];
  const paramNames = /* @__PURE__ */ new Set();
  let length = 0;
  for (const part of splitRoutingPath(pathPrefix)) {
    if (part[0] === ":" && part.endsWith("}?"))
      throw new Error(`mount(): Optional regular expression parameters are not supported in "${routePath2}".`);
    const pattern = getPattern(part);
    if (pattern && pattern !== "*") {
      const name = pattern[1];
      if (paramNames.has(name))
        throw new Error(`mount(): Duplicate path parameter "${name}" in "${routePath2}".`);
      paramNames.add(name);
    }
    if (pattern && pattern !== "*" && pattern[2] !== true) {
      const value = matchResult.length === 2 ? matchResult[1][matchResult[0][c.req.routeIndex][1][pattern[1]]] : matchResult[0][c.req.routeIndex][1][pattern[1]];
      length += value.length + 1;
    } else if (pattern || part.endsWith("*")) {
      const end = path.indexOf("/", length + 1);
      length = end === -1 ? path.length : end;
    } else
      length += part.length + 1;
  }
  return length;
}, "getPathPrefixLength");
var createMountedRequest = /* @__PURE__ */ __name((c, pathPrefix, routePath2) => {
  if (/[^/]\*$/.test(routePath2))
    throw new Error(`mount(): Wildcard must follow "/" in "${routePath2}".`);
  const prefixLength = getPathPrefixLength(c, pathPrefix, routePath2);
  const path = c.req.path.slice(prefixLength) || "/";
  if (prefixLength > c.req.path.length || path[0] !== "/" || /\/(?:\.|%2e){1,2}(?:\/|$)/i.test(path))
    throw new HTTPException(400, { message: "Invalid mounted path" });
  const rawUrl = c.req.raw.url;
  if (/^[^/?#]*\/\/[^/?#\\]*[?#\\]/.test(rawUrl))
    throw new HTTPException(400, { message: "Invalid mounted path" });
  const rawPathEnd = rawUrl.search(/[?#]/);
  const rawTrailingSlashes = countTrailingSlashes(rawPathEnd === -1 ? rawUrl : rawUrl.slice(0, rawPathEnd));
  if (rawTrailingSlashes > 1 && countTrailingSlashes(c.req.path) === rawTrailingSlashes - 1)
    throw new HTTPException(400, { message: "Invalid mounted path" });
  const url = new URL(rawUrl);
  url.pathname = path.replace(/[\\\t\n\r]/g, encodeURIComponent);
  if (path.includes("%")) {
    let decoded;
    try {
      decoded = decodeURI(path);
    } catch {
    }
    if (decoded === void 0) {
      if (tryDecode(url.pathname, (value) => decodeURI(value.replace(/%25/g, "%2525"))) !== path)
        throw new HTTPException(400, { message: "Invalid mounted path" });
    }
  }
  return new Request(url, c.req.raw);
}, "createMountedRequest");

// node_modules/hono/dist/hono-base.js
var notFoundHandler = /* @__PURE__ */ __name((c) => {
  return c.text("404 Not Found", 404);
}, "notFoundHandler");
var errorHandler = /* @__PURE__ */ __name((err, c) => {
  if ("getResponse" in err) {
    const res = err.getResponse();
    return c.newResponse(res.body, res);
  }
  console.error(err);
  return c.text("Internal Server Error", 500);
}, "errorHandler");
var Hono = /* @__PURE__ */ __name(class Hono2 {
  get;
  post;
  put;
  delete;
  options;
  patch;
  query;
  all;
  on;
  use;
  router;
  getPath;
  _basePath = "/";
  #path = "/";
  routes = [];
  constructor(options = {}) {
    [...METHODS, "all"].forEach((method) => {
      this[method] = (args1, ...args) => {
        const methodName = method.toUpperCase();
        if (typeof args1 === "string")
          this.#path = args1;
        else
          this.#addRoute(methodName, this.#path, args1);
        args.forEach((handler) => {
          this.#addRoute(methodName, this.#path, handler);
        });
        return this;
      };
    });
    this.on = (method, path, ...handlers) => {
      for (const p of [path].flat()) {
        this.#path = p;
        for (const m of [method].flat()) {
          const methodName = m.toUpperCase();
          for (const handler of handlers)
            this.#addRoute(methodName, this.#path, handler);
        }
      }
      return this;
    };
    this.use = (arg1, ...handlers) => {
      if (typeof arg1 === "string")
        this.#path = arg1;
      else {
        this.#path = "*";
        handlers.unshift(arg1);
      }
      handlers.forEach((handler) => {
        this.#addRoute("ALL", this.#path, handler);
      });
      return this;
    };
    const { strict, ...optionsWithoutStrict } = options;
    Object.assign(this, optionsWithoutStrict);
    this.getPath = strict ?? true ? options.getPath ?? getPath : getPathNoStrict;
  }
  #clone() {
    const clone = new Hono2({
      router: this.router,
      getPath: this.getPath
    });
    clone.errorHandler = this.errorHandler;
    clone.#notFoundHandler = this.#notFoundHandler;
    clone.routes = this.routes;
    return clone;
  }
  #notFoundHandler = notFoundHandler;
  errorHandler = errorHandler;
  /**
  * `.route()` allows grouping other Hono instance in routes.
  *
  * @see {@link https://hono.dev/docs/api/routing#grouping}
  *
  * @param {string} path - base Path
  * @param {Hono} app - other Hono instance
  * @returns {Hono} routed Hono instance
  *
  * @example
  * ```ts
  * const app = new Hono()
  * const app2 = new Hono()
  *
  * app2.get("/user", (c) => c.text("user"))
  * app.route("/api", app2) // GET /api/user
  * ```
  */
  route(path, app2) {
    const subApp = this.basePath(path);
    app2.routes.map((r) => {
      let handler;
      if (app2.errorHandler === errorHandler)
        handler = r.handler;
      else {
        handler = /* @__PURE__ */ __name(async (c, next) => (await compose([], app2.errorHandler)(c, () => r.handler(c, next))).res, "handler");
        handler[COMPOSED_HANDLER] = r.handler;
      }
      subApp.#addRoute(r.method, r.path, handler, r.basePath);
    });
    return this;
  }
  /**
  * `.basePath()` allows base paths to be specified.
  *
  * @see {@link https://hono.dev/docs/api/routing#base-path}
  *
  * @param {string} path - base Path
  * @returns {Hono} changed Hono instance
  *
  * @example
  * ```ts
  * const api = new Hono().basePath('/api')
  * ```
  */
  basePath(path) {
    const subApp = this.#clone();
    subApp._basePath = mergePath(this._basePath, path);
    return subApp;
  }
  /**
  * `.onError()` handles an error and returns a customized Response.
  *
  * @see {@link https://hono.dev/docs/api/hono#error-handling}
  *
  * @param {ErrorHandler} handler - request Handler for error
  * @returns {Hono} changed Hono instance
  *
  * @example
  * ```ts
  * app.onError((err, c) => {
  *   console.error(`${err}`)
  *   return c.text('Custom Error Message', 500)
  * })
  * ```
  */
  onError = (handler) => {
    this.errorHandler = handler;
    return this;
  };
  /**
  * `.notFound()` allows you to customize a Not Found Response.
  *
  * @see {@link https://hono.dev/docs/api/hono#not-found}
  *
  * @param {NotFoundHandler} handler - request handler for not-found
  * @returns {Hono} changed Hono instance
  *
  * @example
  * ```ts
  * app.notFound((c) => {
  *   return c.text('Custom 404 Message', 404)
  * })
  * ```
  */
  notFound = (handler) => {
    this.#notFoundHandler = handler;
    return this;
  };
  /**
  * `.mount()` allows you to mount applications built with other frameworks into your Hono application.
  *
  * @deprecated Use `mount()` from `hono/mount` instead. `.mount()` will be removed in v5.
  *
  * @see {@link https://hono.dev/docs/api/hono#mount}
  *
  * @param {string} path - base Path
  * @param {Function} applicationHandler - other Request Handler
  * @param {MountOptions} [options] - options of `.mount()`
  * @returns {Hono} mounted Hono instance
  * @throws {Error} If automatic request rewriting encounters duplicate path parameter names or an optional regular expression parameter.
  * @throws {HTTPException} With status 400 if automatic request rewriting cannot safely preserve the routed path.
  *
  * @example
  * ```ts
  * import { Router as IttyRouter } from 'itty-router'
  * import { Hono } from 'hono'
  * // Create itty-router application
  * const ittyRouter = IttyRouter()
  * // GET /itty-router/hello
  * ittyRouter.get('/hello', () => new Response('Hello from itty-router'))
  *
  * const app = new Hono()
  * app.mount('/itty-router', ittyRouter.handle)
  * ```
  *
  * @example
  * ```ts
  * const app = new Hono()
  * // Send the request to another application without modification.
  * app.mount('/app', anotherApp, {
  *   replaceRequest: (req) => req,
  * })
  * ```
  */
  mount(path, applicationHandler, options) {
    let replaceRequest;
    let optionHandler;
    if (options) {
      if (typeof options === "function")
        optionHandler = options;
      else {
        optionHandler = options.optionHandler;
        if (options.replaceRequest === false)
          replaceRequest = /* @__PURE__ */ __name((request) => request, "replaceRequest");
        else
          replaceRequest = options.replaceRequest;
      }
    }
    const getOptions = optionHandler ? (c) => {
      const options2 = optionHandler(c);
      return Array.isArray(options2) ? options2 : [options2];
    } : (c) => {
      let executionContext = void 0;
      try {
        executionContext = c.executionCtx;
      } catch {
      }
      return [c.env, executionContext];
    };
    const defaultReplaceRequest = /* @__PURE__ */ __name((c) => {
      const mountedRoutePath = routePath(c);
      return createMountedRequest(c, mountedRoutePath.replace(/\/?\*$/, ""), mountedRoutePath);
    }, "defaultReplaceRequest");
    const handler = /* @__PURE__ */ __name(async (c, next) => {
      const res = await applicationHandler(replaceRequest ? replaceRequest(c.req.raw) : defaultReplaceRequest(c), ...getOptions(c));
      if (res)
        return res;
      await next();
    }, "handler");
    this.#addRoute("ALL", mergePath(path, "*"), handler);
    return this;
  }
  #addRoute(method, path, handler, baseRoutePath) {
    path = mergePath(this._basePath, path);
    const r = {
      basePath: baseRoutePath !== void 0 ? mergePath(this._basePath, baseRoutePath) : this._basePath,
      path,
      method,
      handler
    };
    this.router.add(method, path, [handler, r]);
    this.routes.push(r);
  }
  #handleError(err, c) {
    if (err instanceof Error)
      return this.errorHandler(err, c);
    throw err;
  }
  #dispatch(request, executionCtx, env, method) {
    if (method === "HEAD")
      return (async () => new Response(null, await this.#dispatch(request, executionCtx, env, "GET")))();
    const path = this.getPath(request, { env });
    const matchResult = this.router.match(method, path);
    const c = new Context(request, {
      path,
      matchResult,
      env,
      executionCtx,
      notFoundHandler: this.#notFoundHandler
    });
    if (matchResult[0].length === 1) {
      let res;
      try {
        res = matchResult[0][0][0][0](c, async () => {
          c.res = await this.#notFoundHandler(c);
        });
      } catch (err) {
        return this.#handleError(err, c);
      }
      return res instanceof Promise ? res.then((resolved) => resolved || (c.finalized ? c.res : this.#notFoundHandler(c))).catch((err) => this.#handleError(err, c)) : res ?? this.#notFoundHandler(c);
    }
    const composed = compose(matchResult[0], this.errorHandler, this.#notFoundHandler);
    return (async () => {
      try {
        const context = await composed(c);
        if (!context.finalized)
          throw new Error("Context is not finalized. Did you forget to return a Response object or `await next()`?");
        return context.res;
      } catch (err) {
        return this.#handleError(err, c);
      }
    })();
  }
  /**
  * `.fetch()` will be entry point of your app.
  *
  * @see {@link https://hono.dev/docs/api/hono#fetch}
  *
  * @param {Request} request - request Object of request
  * @param {Env} env - env Object
  * @param {ExecutionContext} executionCtx - context of execution
  * @returns {Response | Promise<Response>} response of request
  *
  */
  fetch = (request, ...rest) => {
    return this.#dispatch(request, rest[1], rest[0], request.method);
  };
  /**
  * `.request()` is a useful method for testing.
  * You can pass a URL or pathname to send a GET request.
  * app will return a Response object.
  * ```ts
  * test('GET /hello is ok', async () => {
  *   const res = await app.request('/hello')
  *   expect(res.status).toBe(200)
  * })
  * ```
  * @see https://hono.dev/docs/api/hono#request
  */
  request = (input, requestInit, Env, executionCtx) => {
    if (input instanceof Request)
      return this.fetch(requestInit ? new Request(input, requestInit) : input, Env, executionCtx);
    input = input.toString();
    return this.fetch(new Request(/^https?:\/\//.test(input) ? input : `http://localhost${mergePath("/", input)}`, requestInit), Env, executionCtx);
  };
  /**
  * `.fire()` automatically adds a global fetch event listener.
  * This can be useful for environments that adhere to the Service Worker API, such as non-ES module Cloudflare Workers.
  * @deprecated
  * Use `fire` from `hono/service-worker` instead.
  * ```ts
  * import { Hono } from 'hono'
  * import { fire } from 'hono/service-worker'
  *
  * const app = new Hono()
  * // ...
  * fire(app)
  * ```
  * @see https://hono.dev/docs/api/hono#fire
  * @see https://developer.mozilla.org/en-US/docs/Web/API/Service_Worker_API
  * @see https://developers.cloudflare.com/workers/reference/migrate-to-module-workers/
  */
  fire = () => {
    addEventListener("fetch", (event) => {
      event.respondWith(this.#dispatch(event.request, event, void 0, event.request.method));
    });
  };
}, "Hono");

// node_modules/hono/dist/router/utils.js
var createNullObject = /* @__PURE__ */ __name(() => /* @__PURE__ */ Object.create(null), "createNullObject");

// node_modules/hono/dist/router/reg-exp-router/matcher.js
var emptyParam = [];
function match(method, path) {
  const matchers = this.buildAllMatchers();
  const match2 = /* @__PURE__ */ __name((method2, path2) => {
    const matcher = matchers[method2] || matchers["ALL"];
    const staticMatch = matcher[2][path2];
    if (staticMatch)
      return staticMatch;
    const match3 = path2.match(matcher[0]);
    if (!match3)
      return [[], emptyParam];
    const index = match3.indexOf("", 1);
    return [matcher[1][index], match3];
  }, "match");
  this.match = match2;
  return match2(method, path);
}
__name(match, "match");

// node_modules/hono/dist/router/reg-exp-router/node.js
var LABEL_REG_EXP_STR = "[^/]+";
var ONLY_WILDCARD_REG_EXP_STR = "[^]*";
var TAIL_WILDCARD_REG_EXP_STR = "(?:|/[^]*)";
var PATH_ERROR = Symbol();
var regExpMetaChars = /* @__PURE__ */ new Set(".\\+*[^]$()");
function compareKey(a, b) {
  if (a.length === 1)
    return b.length === 1 ? a < b ? -1 : 1 : -1;
  if (b.length === 1)
    return 1;
  if (a === "[^]*" || a === "(?:|/[^]*)")
    return b === "[^]*" ? -1 : 1;
  else if (b === "[^]*" || b === "(?:|/[^]*)")
    return -1;
  if (a === "[^/]+")
    return 1;
  else if (b === "[^/]+")
    return -1;
  return a.length === b.length ? a < b ? -1 : 1 : b.length - a.length;
}
__name(compareKey, "compareKey");
var Node = /* @__PURE__ */ __name(class Node2 {
  #index;
  #varIndex;
  #children = createNullObject();
  insert(tokens, index, paramMap, context, keys) {
    let node = this;
    for (let i = 0, len = tokens.length; i < len; i++) {
      const token = tokens[i];
      const pattern = token.length === 1 ? token === "*" ? i === len - 1 ? [
        "",
        "",
        ONLY_WILDCARD_REG_EXP_STR
      ] : [
        "",
        "",
        LABEL_REG_EXP_STR
      ] : null : token === "/*" ? [
        "",
        "",
        TAIL_WILDCARD_REG_EXP_STR
      ] : token.match(/^\:([^\{\}]+)(?:\{(.+)\})?$/);
      let nextNode;
      if (pattern) {
        const name = pattern[1];
        let regexpStr = pattern[2] || "[^/]+";
        if (name && pattern[2]) {
          if (new RegExp(regexpStr).test(""))
            throw PATH_ERROR;
          regexpStr = regexpStr.replace(/^\((?!\?:)(?=[^)]+\)$)/, "(?:");
          if (/\((?!\?:)/.test(regexpStr))
            throw PATH_ERROR;
          if (regexpStr.length === 1 && regExpMetaChars.has(regexpStr))
            throw PATH_ERROR;
        }
        keys.push(regexpStr);
        nextNode = node.#children[regexpStr];
        if (!nextNode) {
          if (regexpStr !== "[^]*" && regexpStr !== "(?:|/[^]*)") {
            for (const k in node.#children)
              if ((regexpStr.length > 1 || k.length > 1) && k !== "[^]*" && k !== "(?:|/[^]*)")
                throw PATH_ERROR;
          }
          nextNode = node.#children[regexpStr] = new Node2();
        }
        if (name !== "") {
          nextNode.#varIndex ??= context.varIndex++;
          paramMap.push([name, nextNode.#varIndex]);
        }
      } else {
        keys.push(token);
        nextNode = node.#children[token];
        if (!nextNode) {
          for (const k in node.#children)
            if (k.length > 1 && k !== "[^]*" && k !== "(?:|/[^]*)")
              throw PATH_ERROR;
          nextNode = node.#children[token] = new Node2();
        }
      }
      node = nextNode;
    }
    if (node.#index !== void 0)
      throw PATH_ERROR;
    node.#index = index;
  }
  buildRegExpStr() {
    const strList = Object.keys(this.#children).sort(compareKey).map((k) => {
      const c = this.#children[k];
      const childStr = c.buildRegExpStr();
      return childStr === "" ? "" : (typeof c.#varIndex === "number" ? `(${k})@${c.#varIndex}` : regExpMetaChars.has(k) ? `\\${k}` : k) + childStr;
    }).filter(Boolean);
    if (typeof this.#index === "number" && this.#index !== -1)
      strList.unshift(`#${this.#index}`);
    if (strList.length === 0)
      return "";
    if (strList.length === 1)
      return strList[0];
    return "(?:" + strList.join("|") + ")";
  }
}, "Node");

// node_modules/hono/dist/router/reg-exp-router/trie.js
var Trie = /* @__PURE__ */ __name(class {
  #context = { varIndex: 0 };
  #root = new Node();
  #index = 0;
  paths = createNullObject();
  insert(path, isStatic) {
    const keys = [];
    if (isStatic) {
      this.#root.insert(path.split(""), -1, [], this.#context, keys);
      this.paths[path] = [
        -1,
        [],
        keys
      ];
      return;
    }
    const paramAssoc = [];
    const groups = [];
    let markedPath = path;
    for (let i = 0; ; ) {
      let replaced = false;
      markedPath = markedPath.replace(/\{(?:\{[\d,]+\}|[^}])+\}/g, (m) => {
        const mark = `@\\${i}`;
        groups[i] = [mark, m];
        i++;
        replaced = true;
        return mark;
      });
      if (!replaced)
        break;
    }
    const tokens = markedPath.match(/(?::[^\/]+)|(?:\/\*$)|./gs) || [];
    for (let i = groups.length - 1; i >= 0; i--) {
      const [mark] = groups[i];
      for (let j = tokens.length - 1; j >= 0; j--)
        if (tokens[j].indexOf(mark) !== -1) {
          tokens[j] = tokens[j].replace(mark, groups[i][1]);
          break;
        }
    }
    this.#root.insert(tokens, this.#index, paramAssoc, this.#context, keys);
    this.paths[path] = [
      this.#index++,
      paramAssoc,
      keys
    ];
  }
  buildRegExp() {
    let regexp = this.#root.buildRegExpStr();
    if (regexp === "")
      return [
        /^$/,
        [],
        []
      ];
    let captureIndex = 0;
    const indexReplacementMap = [];
    const paramReplacementMap = [];
    regexp = regexp.replace(/#(\d+)|@(\d+)|\.\*\$/g, (_, handlerIndex, paramIndex) => {
      if (handlerIndex !== void 0) {
        indexReplacementMap[++captureIndex] = Number(handlerIndex);
        return "$()";
      }
      if (paramIndex !== void 0) {
        paramReplacementMap[Number(paramIndex)] = ++captureIndex;
        return "";
      }
      return "";
    });
    return [
      new RegExp(`^${regexp}`),
      indexReplacementMap,
      paramReplacementMap
    ];
  }
}, "Trie");

// node_modules/hono/dist/router/reg-exp-router/router.js
function endsWithWildcard(keys) {
  const tail = keys[keys.length - 1];
  return tail === "[^]*" || tail === "(?:|/[^]*)";
}
__name(endsWithWildcard, "endsWithWildcard");
function covers(wildcard, target) {
  const last = wildcard.length - 1;
  for (let i = 0; i < last; i++)
    if (wildcard[i] !== target[i])
      return false;
  return wildcard[last] === "[^]*" || target.length === last || target[last] === "/";
}
__name(covers, "covers");
var RegExpRouter = /* @__PURE__ */ __name(class {
  name = "RegExpRouter";
  #handlers;
  #tries;
  constructor() {
    this.#handlers = { ["ALL"]: [] };
    this.#tries = { ["ALL"]: new Trie() };
  }
  #insertPath(method, path) {
    try {
      this.#tries[method].insert(path, !/\*|\/:/.test(path));
    } catch (e) {
      throw e === PATH_ERROR ? new UnsupportedPathError(path) : e;
    }
  }
  add(method, path, handler) {
    const handlers = this.#handlers;
    if (!handlers)
      throw new Error(MESSAGE_MATCHER_IS_ALREADY_BUILT);
    const tries = this.#tries;
    if (!handlers[method]) {
      tries[method] = new Trie();
      handlers[method] = [...handlers["ALL"]];
      for (const p in tries["ALL"].paths)
        this.#insertPath(method, p);
    }
    if (path === "/*")
      path = "*";
    const methods = method === "ALL" ? Object.keys(handlers) : [method];
    const paths = checkOptionalParameter(path) || [path];
    for (const path2 of paths)
      for (const m of methods) {
        if (!tries[m].paths[path2])
          this.#insertPath(m, path2);
        handlers[m].push([handler, path2]);
      }
  }
  match = match;
  buildAllMatchers() {
    const matchers = createNullObject();
    for (const method of Object.keys(this.#handlers))
      matchers[method] = this.#buildMatcher(method);
    this.#handlers = this.#tries = void 0;
    return matchers;
  }
  #buildMatcher(method) {
    const handlers = this.#handlers[method];
    const trie = this.#tries[method];
    const staticMap = createNullObject();
    const handlerData = [];
    const [regexp, indexReplacementMap, paramReplacementMap] = trie.buildRegExp();
    const own = createNullObject();
    const entries = handlers.map(([h, p], i) => {
      (own[p] ??= []).push(i);
      return [h, trie.paths[p][1].reduceRight((map, [key, varIndex]) => {
        map[key] = paramReplacementMap[varIndex];
        return map;
      }, createNullObject())];
    });
    const wildcards = Object.keys(own).filter((p) => endsWithWildcard(trie.paths[p][2]));
    for (const path in trie.paths) {
      const [index, , keys] = trie.paths[path];
      const indexes = [...own[path]];
      for (const p of wildcards)
        if (p !== path && covers(trie.paths[p][2], keys))
          indexes.push(...own[p]);
      const data = indexes.sort((a, b) => a - b).map((i) => entries[i]);
      if (index === -1) {
        const last = Math.max(-1, ...data.flatMap(([, map]) => Object.values(map)));
        staticMap[path] = [data, last === -1 ? emptyParam : path.match(regexp).slice(0, last + 1)];
      } else
        handlerData[index] = data;
    }
    return [
      regexp,
      indexReplacementMap.map((i) => handlerData[i]),
      staticMap
    ];
  }
}, "RegExpRouter");

// node_modules/hono/dist/router/smart-router/router.js
var SmartRouter = /* @__PURE__ */ __name(class {
  name = "SmartRouter";
  #routers = [];
  #routes = [];
  constructor(init) {
    this.#routers = init.routers;
  }
  add(method, path, handler) {
    if (!this.#routes)
      throw new Error(MESSAGE_MATCHER_IS_ALREADY_BUILT);
    this.#routes.push([
      method,
      path,
      handler
    ]);
  }
  match(method, path) {
    if (!this.#routes)
      throw new Error("Fatal error");
    const routers = this.#routers;
    const routes = this.#routes;
    const len = routers.length;
    let i = 0;
    let res;
    for (; i < len; i++) {
      const router = routers[i];
      try {
        for (let i2 = 0, len2 = routes.length; i2 < len2; i2++)
          router.add(...routes[i2]);
        res = router.match(method, path);
      } catch (e) {
        if (e instanceof UnsupportedPathError)
          continue;
        throw e;
      }
      this.match = router.match.bind(router);
      this.#routers = [router];
      this.#routes = void 0;
      break;
    }
    if (i === len)
      throw new Error("Fatal error");
    this.name = `SmartRouter + ${this.activeRouter.name}`;
    return res;
  }
  get activeRouter() {
    if (this.#routes || this.#routers.length !== 1)
      throw new Error("No active router has been determined yet.");
    return this.#routers[0];
  }
}, "SmartRouter");

// node_modules/hono/dist/router/trie-router/node.js
var emptyParams = createNullObject();
var order = 0;
var Node3 = /* @__PURE__ */ __name(class Node4 {
  #methods = [];
  #children = createNullObject();
  #patterns = [];
  #pattern;
  #params = emptyParams;
  insert(method, path, handler) {
    let curNode = this;
    const parts = splitRoutingPath(path);
    const possibleKeys = /* @__PURE__ */ new Set();
    let i = 0;
    for (const p of parts) {
      const nextP = parts[++i];
      const pattern = getPattern(p, nextP) || (nextP === void 0 && p && p.indexOf("*") === p.length - 1 ? p : null);
      const isParam = Array.isArray(pattern);
      const key = isParam ? pattern[0] : pattern || p;
      const child = curNode.#children[key] ||= new Node4();
      if (pattern && !child.#pattern) {
        child.#pattern = pattern;
        curNode.#patterns.push(child);
      }
      curNode = child;
      if (isParam)
        possibleKeys.add(pattern[1]);
    }
    const methodMap = createNullObject();
    methodMap[method] = {
      handler,
      possibleKeys: [...possibleKeys],
      score: ++order
    };
    curNode.#methods.push(methodMap);
  }
  #pushHandlerSets(handlerSets, node, method, nodeParams, params) {
    for (let i = 0, len = node.#methods.length; i < len; i++) {
      const m = node.#methods[i];
      const handlerSet = m[method] || m["ALL"];
      if (handlerSet) {
        handlerSet.params = createNullObject();
        handlerSets.push(handlerSet);
        for (let i2 = 0, len2 = handlerSet.possibleKeys.length; i2 < len2; i2++) {
          const key = handlerSet.possibleKeys[i2];
          handlerSet.params[key] = params?.[key] && !i2 ? params[key] : nodeParams[key] ?? params?.[key];
        }
      }
    }
  }
  search(method, path) {
    const handlerSets = [];
    this.#params = emptyParams;
    let curNodes = [this];
    const parts = splitPath(path);
    const curNodesQueue = [];
    const len = parts.length;
    let partOffsets = null;
    for (let i = 0; i < len; i++) {
      const part = parts[i];
      const isLast = i === len - 1;
      const tempNodes = [];
      for (let j = 0, len2 = curNodes.length; j < len2; j++) {
        const node = curNodes[j];
        const nextNode = node.#children[part];
        if (nextNode) {
          nextNode.#params = node.#params;
          if (isLast) {
            if (nextNode.#children["*"])
              this.#pushHandlerSets(handlerSets, nextNode.#children["*"], method, node.#params);
            this.#pushHandlerSets(handlerSets, nextNode, method, node.#params);
          } else
            tempNodes.push(nextNode);
        }
        for (const child of node.#patterns) {
          const pattern = child.#pattern;
          const params = node.#params === emptyParams ? {} : { ...node.#params };
          if (typeof pattern === "string") {
            if (pattern === "*" || part.startsWith(pattern.slice(0, -1))) {
              this.#pushHandlerSets(handlerSets, child, method, node.#params);
              if (pattern === "*") {
                child.#params = params;
                tempNodes.push(child);
              }
            }
            continue;
          }
          const [, name, matcher] = pattern;
          if (!part && matcher === true)
            continue;
          if (matcher !== true) {
            if (!partOffsets) {
              partOffsets = [];
              let offset = path[0] === "/" ? 1 : 0;
              for (let p = 0; p < len; p++) {
                partOffsets[p] = offset;
                offset += parts[p].length + 1;
              }
            }
            const restPathString = path.slice(partOffsets[i]);
            const m = matcher.exec(restPathString);
            if (m) {
              if (!Object.hasOwn(params, name))
                params[name] = m[0];
              this.#pushHandlerSets(handlerSets, child, method, node.#params, params);
              if (m[0].length === restPathString.length && child.#children["*"])
                this.#pushHandlerSets(handlerSets, child.#children["*"], method, node.#params, params);
              for (const _ in child.#children) {
                child.#params = params;
                const componentCount = m[0].match(/\//g)?.length ?? 0;
                (curNodesQueue[componentCount] ||= []).push(child);
                break;
              }
              continue;
            }
          }
          if (matcher === true || matcher.test(part)) {
            if (!Object.hasOwn(params, name))
              params[name] = part;
            if (isLast) {
              this.#pushHandlerSets(handlerSets, child, method, params, node.#params);
              if (child.#children["*"])
                this.#pushHandlerSets(handlerSets, child.#children["*"], method, params, node.#params);
            } else {
              child.#params = params;
              tempNodes.push(child);
            }
          }
        }
      }
      const shifted = curNodesQueue.shift();
      curNodes = shifted ? tempNodes.concat(shifted) : tempNodes;
    }
    if (handlerSets[1])
      handlerSets.sort((a, b) => {
        return a.score - b.score;
      });
    return [handlerSets.map(({ handler, params }) => [handler, params])];
  }
}, "Node");

// node_modules/hono/dist/router/trie-router/router.js
var TrieRouter = /* @__PURE__ */ __name(class {
  name = "TrieRouter";
  #node = new Node3();
  add(method, path, handler) {
    for (const result of checkOptionalParameter(path) || [path])
      this.#node.insert(method, result, handler);
  }
  match(method, path) {
    return this.#node.search(method, path);
  }
}, "TrieRouter");

// node_modules/hono/dist/hono.js
var Hono3 = /* @__PURE__ */ __name(class extends Hono {
  /**
  * Creates an instance of the Hono class.
  *
  * @param options - Optional configuration options for the Hono instance.
  */
  constructor(options = {}) {
    super(options);
    this.router = options.router ?? new SmartRouter({ routers: [new RegExpRouter(), new TrieRouter()] });
  }
}, "Hono");

// src/worker/auth.ts
var SESSION_COOKIE_NAME = "ghestam_session";
var MAX_INIT_DATA_AGE_SECONDS = 24 * 60 * 60;
async function hmacSha256Raw(key, data) {
  const enc = new TextEncoder();
  const cryptoKey = await crypto.subtle.importKey(
    "raw",
    key,
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );
  return crypto.subtle.sign("HMAC", cryptoKey, enc.encode(data));
}
__name(hmacSha256Raw, "hmacSha256Raw");
function toHex(buf) {
  return Array.from(new Uint8Array(buf), (b) => b.toString(16).padStart(2, "0")).join("");
}
__name(toHex, "toHex");
function timingSafeEqualHex(a, b) {
  if (a.length !== b.length)
    return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}
__name(timingSafeEqualHex, "timingSafeEqualHex");
async function verifyTelegramInitData(initData, botToken, nowSec = Math.floor(Date.now() / 1e3)) {
  if (!initData || !botToken)
    return null;
  const params = new URLSearchParams(initData);
  const hash = params.get("hash");
  const authDateRaw = params.get("auth_date");
  const userRaw = params.get("user");
  if (!hash || !authDateRaw || !userRaw)
    return null;
  const authDate = Number(authDateRaw);
  if (!Number.isFinite(authDate) || authDate <= 0)
    return null;
  if (nowSec - authDate > MAX_INIT_DATA_AGE_SECONDS || authDate - nowSec > 300) {
    return null;
  }
  const pairs = [];
  for (const [k, v] of params.entries()) {
    if (k === "hash")
      continue;
    pairs.push(`${k}=${v}`);
  }
  pairs.sort();
  const dataCheckString = pairs.join("\n");
  const enc = new TextEncoder();
  const secretKey = await hmacSha256Raw(enc.encode("WebAppData").buffer, botToken);
  const calculated = toHex(await hmacSha256Raw(secretKey, dataCheckString));
  if (!timingSafeEqualHex(calculated.toLowerCase(), hash.toLowerCase())) {
    return null;
  }
  try {
    const parsedUser = JSON.parse(userRaw);
    if (!parsedUser || typeof parsedUser.id !== "number")
      return null;
    const displayName = [parsedUser.first_name, parsedUser.last_name].filter(Boolean).join(" ").trim() || parsedUser.username || "\u06A9\u0627\u0631\u0628\u0631 \u0642\u0633\u0637\u0645";
    return {
      authDate,
      user: parsedUser,
      displayName
    };
  } catch {
    return null;
  }
}
__name(verifyTelegramInitData, "verifyTelegramInitData");
function parseCookie(cookieHeader, name) {
  if (!cookieHeader)
    return null;
  const parts = cookieHeader.split(";");
  for (const part of parts) {
    const idx = part.indexOf("=");
    if (idx === -1)
      continue;
    const k = part.slice(0, idx).trim();
    if (k === name) {
      return decodeURIComponent(part.slice(idx + 1).trim());
    }
  }
  return null;
}
__name(parseCookie, "parseCookie");
async function createSession(db, userId, ttlSeconds = 365 * 24 * 60 * 60) {
  const sessionId = randomToken(32);
  const expiresAt = new Date(Date.now() + ttlSeconds * 1e3).toISOString();
  await db.prepare("INSERT INTO sessions (id, user_id, expires_at) VALUES (?, ?, ?)").bind(sessionId, userId, expiresAt).run();
  return sessionId;
}
__name(createSession, "createSession");
async function getUserIdFromSession(db, sessionId) {
  const nowIso = (/* @__PURE__ */ new Date()).toISOString();
  const row = await db.prepare("SELECT user_id FROM sessions WHERE id = ? AND expires_at > ?").bind(sessionId, nowIso).first();
  return row ? Number(row.user_id) : null;
}
__name(getUserIdFromSession, "getUserIdFromSession");
async function peekAuthToken(db, token) {
  const nowIso = (/* @__PURE__ */ new Date()).toISOString();
  const row = await db.prepare(
    "SELECT 1 AS ok FROM auth_tokens WHERE token = ? AND used_at IS NULL AND expires_at > ?"
  ).bind(token, nowIso).first();
  return Boolean(row);
}
__name(peekAuthToken, "peekAuthToken");
async function consumeAuthToken(db, token) {
  const nowIso = (/* @__PURE__ */ new Date()).toISOString();
  const row = await db.prepare(
    `UPDATE auth_tokens
       SET used_at = ?
       WHERE token = ? AND used_at IS NULL AND expires_at > ?
       RETURNING user_id`
  ).bind(nowIso, token, nowIso).first();
  return row ? Number(row.user_id) : null;
}
__name(consumeAuthToken, "consumeAuthToken");
async function authMiddleware(c, next) {
  const initData = c.req.header("X-Telegram-Init-Data");
  if (initData && c.env.BOT_TOKEN) {
    const verified = await verifyTelegramInitData(initData, c.env.BOT_TOKEN);
    if (!verified) {
      return c.json({ error: "\u0627\u0639\u062A\u0628\u0627\u0631\u0633\u0646\u062C\u06CC \u062A\u0644\u06AF\u0631\u0627\u0645 \u0646\u0627\u0645\u0639\u062A\u0628\u0631 \u06CC\u0627 \u0645\u0646\u0642\u0636\u06CC \u0634\u062F\u0647 \u0627\u0633\u062A." }, 401);
    }
    const user = await upsertTelegramUser(c.env.DB, {
      telegramId: verified.user.id,
      chatId: verified.user.id,
      name: verified.displayName
    });
    c.set("user", user);
    return next();
  }
  const sessionId = parseCookie(c.req.header("Cookie"), SESSION_COOKIE_NAME);
  if (sessionId) {
    const userId = await getUserIdFromSession(c.env.DB, sessionId);
    if (userId) {
      const user = await getUserById(c.env.DB, userId);
      if (user) {
        c.set("user", user);
        return next();
      }
    }
  }
  if (c.env.DEV_AUTH_BYPASS === "true") {
    const devUserHeader = c.req.header("X-Dev-User-Id");
    const targetUserId = devUserHeader ? Number(devUserHeader) : 1;
    if (Number.isInteger(targetUserId) && targetUserId > 0) {
      const user = await getUserById(c.env.DB, targetUserId);
      if (user) {
        c.set("user", user);
        return next();
      }
    }
  }
  return c.json({ error: "\u0644\u0637\u0641\u0627\u064B \u0627\u0632 \u0637\u0631\u06CC\u0642 \u0631\u0628\u0627\u062A \u062A\u0644\u06AF\u0631\u0627\u0645 \u06CC\u0627 \u0644\u06CC\u0646\u06A9 \u0648\u0631\u0648\u062F \u0648\u0627\u0631\u062F \u0634\u0648\u06CC\u062F." }, 401);
}
__name(authMiddleware, "authMiddleware");

// src/worker/ics.ts
function escapeIcsText(text) {
  return text.replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\n/g, "\\n");
}
__name(escapeIcsText, "escapeIcsText");
function toIcsDateCompact(isoDate) {
  return isoDate.slice(0, 10).replace(/-/g, "");
}
__name(toIcsDateCompact, "toIcsDateCompact");
async function handleIcsFeed(c) {
  const rawParam = c.req.param("token") ?? "";
  const token = rawParam.endsWith(".ics") ? rawParam.slice(0, -4) : rawParam;
  if (!token) {
    return c.text("Not Found", 404);
  }
  const userRow = await c.env.DB.prepare("SELECT * FROM users WHERE ics_token = ?").bind(token).first();
  if (!userRow) {
    return c.text("Not Found", 404);
  }
  const user = mapUserRow(userRow);
  const installments = await getInstallmentsForUser(c.env.DB, user.id);
  const active = installments.filter((i) => !i.archived);
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Ghestam//Installments Calendar//FA",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    "X-WR-CALNAME:\u0642\u0633\u0637\u0645"
  ];
  for (const inst of active) {
    const startCompact = toIcsDateCompact(inst.due_date);
    const endCompact = toIcsDateCompact(addDaysIso(inst.due_date, 1));
    const statusLabel = inst.paid_at ? "\u2705 " : "";
    const summary = escapeIcsText(`${statusLabel}${inst.plan_title} \u2014 ${formatToman(inst.amount)}`);
    const description = escapeIcsText(
      `\u0633\u0631\u0631\u0633\u06CC\u062F \u0634\u0645\u0633\u06CC: ${formatJalaliDate(inst.due_date, "long")}
\u0645\u0628\u0644\u063A: ${formatToman(inst.amount)}`
    );
    lines.push(
      "BEGIN:VEVENT",
      `UID:ghestam-inst-${inst.id}@ghestam.app`,
      `DTSTART;VALUE=DATE:${startCompact}`,
      `DTEND;VALUE=DATE:${endCompact}`,
      `SUMMARY:${summary}`,
      `DESCRIPTION:${description}`,
      "BEGIN:VALARM",
      "ACTION:DISPLAY",
      `DESCRIPTION:${summary}`,
      "TRIGGER:-P1D",
      "END:VALARM",
      "END:VEVENT"
    );
  }
  lines.push("END:VCALENDAR");
  return new Response(lines.join("\r\n") + "\r\n", {
    status: 200,
    headers: {
      "Content-Type": "text/calendar; charset=utf-8",
      "Cache-Control": "no-store, max-age=0"
    }
  });
}
__name(handleIcsFeed, "handleIcsFeed");

// src/worker/telegram-api.ts
function createTelegramClient(botToken, fetcher = fetch, mockMode = false) {
  const callApi = /* @__PURE__ */ __name(async (method, payload) => {
    if (mockMode) {
      console.log(`
[MOCK TELEGRAM] ${method}:`, JSON.stringify(payload, null, 2));
      return true;
    }
    if (!botToken)
      return false;
    try {
      const res = await fetcher(`https://api.telegram.org/bot${botToken}/${method}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload)
      });
      return res.ok;
    } catch {
      return false;
    }
  }, "callApi");
  return {
    sendMessage(chatId, text, replyMarkup, options) {
      return callApi("sendMessage", {
        chat_id: chatId,
        text,
        ...replyMarkup ? { reply_markup: replyMarkup } : {},
        ...options?.link_preview_options ? { link_preview_options: options.link_preview_options } : {}
      });
    },
    answerCallbackQuery(callbackQueryId, text) {
      return callApi("answerCallbackQuery", {
        callback_query_id: callbackQueryId,
        ...text ? { text } : {}
      });
    },
    editMessageText(chatId, messageId, text, replyMarkup) {
      return callApi("editMessageText", {
        chat_id: chatId,
        message_id: messageId,
        text,
        ...replyMarkup ? { reply_markup: replyMarkup } : {}
      });
    }
  };
}
__name(createTelegramClient, "createTelegramClient");

// src/worker/telegram.ts
function getDisplayName(from) {
  if (!from)
    return "\u06A9\u0627\u0631\u0628\u0631 \u0642\u0633\u0637\u0645";
  return [from.first_name, from.last_name].filter(Boolean).join(" ").trim() || from.username || "\u06A9\u0627\u0631\u0628\u0631 \u0642\u0633\u0637\u0645";
}
__name(getDisplayName, "getDisplayName");
async function handleTelegramWebhook(c, tgOverride) {
  const expectedSecret = c.env.WEBHOOK_SECRET;
  const providedSecret = c.req.header("X-Telegram-Bot-Api-Secret-Token");
  if (!expectedSecret || providedSecret !== expectedSecret) {
    return c.json({ error: "Forbidden" }, 403);
  }
  const update = await c.req.json().catch(() => null);
  if (!update) {
    return c.json({ ok: true });
  }
  const tg = tgOverride ?? createTelegramClient(c.env.BOT_TOKEN, fetch, c.env.DEV_MOCK_TELEGRAM === "true");
  const appUrl = (c.env.APP_URL || new URL(c.req.url).origin).replace(/\/$/, "");
  const tehran = getTehranNow();
  if (update.callback_query) {
    const cq = update.callback_query;
    const user2 = await upsertTelegramUser(c.env.DB, {
      telegramId: cq.from.id,
      chatId: cq.message?.chat.id ?? cq.from.id,
      name: getDisplayName(cq.from)
    });
    const data = cq.data ?? "";
    if (data.startsWith("paid:")) {
      const instId = Number(data.slice("paid:".length));
      if (!Number.isInteger(instId)) {
        await tg.answerCallbackQuery(cq.id, "\u0634\u0646\u0627\u0633\u0647 \u0646\u0627\u0645\u0639\u062A\u0628\u0631 \u0627\u0633\u062A.");
        return c.json({ ok: true });
      }
      const row = await c.env.DB.prepare(
        `SELECT i.id, i.plan_id, i.amount, i.paid_at, p.title AS plan_title
         FROM installments i
         INNER JOIN plans p ON p.id = i.plan_id
         WHERE i.id = ? AND p.user_id = ?`
      ).bind(instId, user2.id).first();
      if (!row) {
        await tg.answerCallbackQuery(cq.id, "\u0642\u0633\u0637 \u067E\u06CC\u062F\u0627 \u0646\u0634\u062F.");
        return c.json({ ok: true });
      }
      const nowIso = (/* @__PURE__ */ new Date()).toISOString();
      await c.env.DB.prepare(
        "UPDATE installments SET paid_at = COALESCE(paid_at, ?), snoozed_until = NULL WHERE id = ?"
      ).bind(nowIso, instId).run();
      await tg.answerCallbackQuery(cq.id, "\u067E\u0631\u062F\u0627\u062E\u062A \u062B\u0628\u062A \u0634\u062F \u2705");
      if (cq.message) {
        await tg.editMessageText(
          cq.message.chat.id,
          cq.message.message_id,
          `\u2705 \u0642\u0633\u0637 \xAB${row.plan_title}\xBB (${formatToman(row.amount)}) \u067E\u0631\u062F\u0627\u062E\u062A \u0634\u062F.`
        );
      }
      const remaining = await c.env.DB.prepare(
        "SELECT COUNT(*) AS cnt FROM installments WHERE plan_id = ? AND paid_at IS NULL"
      ).bind(row.plan_id).first();
      if (remaining && Number(remaining.cnt) === 0) {
        await tg.sendMessage(user2.chat_id, pickCompletionCongrats(row.plan_title));
      }
      return c.json({ ok: true });
    }
    if (data.startsWith("snooze:")) {
      const instId = Number(data.slice("snooze:".length));
      if (!Number.isInteger(instId)) {
        await tg.answerCallbackQuery(cq.id, "\u0634\u0646\u0627\u0633\u0647 \u0646\u0627\u0645\u0639\u062A\u0628\u0631 \u0627\u0633\u062A.");
        return c.json({ ok: true });
      }
      const row = await c.env.DB.prepare(
        `SELECT i.id, p.title AS plan_title
         FROM installments i
         INNER JOIN plans p ON p.id = i.plan_id
         WHERE i.id = ? AND p.user_id = ?`
      ).bind(instId, user2.id).first();
      if (!row) {
        await tg.answerCallbackQuery(cq.id, "\u0642\u0633\u0637 \u067E\u06CC\u062F\u0627 \u0646\u0634\u062F.");
        return c.json({ ok: true });
      }
      const tomorrowIso = addDaysIso(tehran.isoDate, 1);
      await c.env.DB.prepare("UPDATE installments SET snoozed_until = ? WHERE id = ?").bind(tomorrowIso, instId).run();
      await tg.answerCallbackQuery(cq.id, "\u0628\u0627\u0634\u0647\u060C \u0641\u0631\u062F\u0627 \u062F\u0648\u0628\u0627\u0631\u0647 \u06CC\u0627\u062F\u0622\u0648\u0631\u06CC \u0645\u06CC\u200C\u06A9\u0646\u0645 \u23F0");
      if (cq.message) {
        await tg.editMessageText(
          cq.message.chat.id,
          cq.message.message_id,
          `\u23F0 \u06CC\u0627\u062F\u0622\u0648\u0631\u06CC \xAB${row.plan_title}\xBB \u0628\u0647 \u0641\u0631\u062F\u0627 (${formatJalaliDate(tomorrowIso, "long")}) \u0645\u0646\u062A\u0642\u0644 \u0634\u062F.`
        );
      }
      return c.json({ ok: true });
    }
    if (data.startsWith("qadd:")) {
      try {
        const raw2 = decodeURIComponent(data.slice("qadd:".length));
        const [provider, countStr, paidStr, amountStr, nextDueDate, ...titleParts] = raw2.split("|");
        const title = titleParts.join("|") || "\u0642\u0633\u0637 \u062C\u062F\u06CC\u062F";
        const count = Number(countStr);
        const paidCount = Number(paidStr);
        const amount = Number(amountStr);
        if (!Number.isInteger(count) || count < 1 || !Number.isInteger(paidCount) || paidCount < 0 || paidCount >= count || !Number.isInteger(amount) || amount <= 0) {
          throw new Error("Invalid quickadd");
        }
        const generated = generateInProgressInstallments({
          nextDueIso: nextDueDate,
          totalCount: count,
          paidCount,
          intervalMonths: 1
        });
        const planRes = await c.env.DB.prepare(
          `INSERT INTO plans (user_id, title, provider, installment_count, first_due_date, interval_months, default_amount, note)
           VALUES (?, ?, ?, ?, ?, 1, ?, '')`
        ).bind(user2.id, title, provider, count, generated.firstDueDate, amount).run();
        const planId = Number(planRes.meta.last_row_id);
        const stmts = generated.all.map(
          (slot) => c.env.DB.prepare(
            "INSERT INTO installments (plan_id, due_date, amount, paid_at) VALUES (?, ?, ?, ?)"
          ).bind(planId, slot.due_date, amount, slot.paid_at)
        );
        if (stmts.length > 0) {
          await c.env.DB.batch(stmts);
        }
        await tg.answerCallbackQuery(cq.id, "\u062B\u0628\u062A \u0634\u062F \u2705");
        if (cq.message) {
          await tg.editMessageText(
            cq.message.chat.id,
            cq.message.message_id,
            `\u2705 \u067E\u0644\u0646 \xAB${title}\xBB (${toPersianDigits(count)} \u0642\u0633\u0637 ${formatToman(amount)}${paidCount > 0 ? `\u060C ${toPersianDigits(paidCount)} \u062A\u0627 \u067E\u0631\u062F\u0627\u062E\u062A\u200C\u0634\u062F\u0647` : ""}) \u0628\u0627 \u0645\u0648\u0641\u0642\u06CC\u062A \u062B\u0628\u062A \u0634\u062F!`
          );
        }
      } catch {
        await tg.answerCallbackQuery(cq.id, "\u062E\u0637\u0627 \u062F\u0631 \u062B\u0628\u062A \u0633\u0631\u06CC\u0639.");
      }
      return c.json({ ok: true });
    }
    if (data === "qcancel") {
      await tg.answerCallbackQuery(cq.id, "\u0644\u063A\u0648 \u0634\u062F.");
      if (cq.message) {
        await tg.editMessageText(cq.message.chat.id, cq.message.message_id, "\u062B\u0628\u062A \u0633\u0631\u06CC\u0639 \u0644\u063A\u0648 \u0634\u062F.");
      }
      return c.json({ ok: true });
    }
    await tg.answerCallbackQuery(cq.id);
    return c.json({ ok: true });
  }
  const msg = update.message;
  if (!msg || !msg.from || !msg.text) {
    return c.json({ ok: true });
  }
  const user = await upsertTelegramUser(c.env.DB, {
    telegramId: msg.from.id,
    chatId: msg.chat.id,
    name: getDisplayName(msg.from)
  });
  const text = msg.text.trim();
  const cmd = text.split(/\s+/)[0].toLowerCase();
  if (cmd === "/start") {
    await tg.sendMessage(
      msg.chat.id,
      `\u0633\u0644\u0627\u0645 ${user.name}! \u{1F44B}
\u0628\u0647 \xAB\u0642\u0633\u0637\u0645\xBB \u062E\u0648\u0634 \u0627\u0648\u0645\u062F\u06CC. \u0627\u06CC\u0646\u062C\u0627 \u0647\u0645\u0647\u200C\u0686\u06CC\u0632 \u0628\u0627 \u062A\u0642\u0648\u06CC\u0645 \u0634\u0645\u0633\u06CC \u0648 \u0628\u062F\u0648\u0646 \u067E\u06CC\u0686\u06CC\u062F\u06AF\u06CC \u0645\u062F\u06CC\u0631\u06CC\u062A \u0645\u06CC\u200C\u0634\u0647.

\u062F\u0633\u062A\u0648\u0631\u0647\u0627\u06CC \u06A9\u0627\u0631\u0628\u0631\u062F\u06CC:
/month \u2014 \u062C\u0645\u0639 \u0648 \u0644\u06CC\u0633\u062A \u0642\u0633\u0637\u200C\u0647\u0627\u06CC \u0627\u06CC\u0646 \u0645\u0627\u0647
/next \u2014 \u06F3 \u0642\u0633\u0637 \u0628\u0639\u062F\u06CC
/link \u2014 \u0644\u06CC\u0646\u06A9 \u0648\u0631\u0648\u062F \u0628\u0647 \u0646\u0633\u062E\u0647 PWA \u0628\u06CC\u0631\u0648\u0646 \u062A\u0644\u06AF\u0631\u0627\u0645

\u06CC\u0627 \u06CC\u0647 \u067E\u06CC\u0627\u0645 \u0633\u0627\u062F\u0647 \u0628\u0641\u0631\u0633\u062A \u0645\u062B\u0644: \xAB\u06AF\u0648\u0634\u06CC \u06F1\u06F2 \u0645\u0627\u0647\u0647 \u0645\u0627\u0647\u06CC \u06F3 \u0645\u06CC\u0644\u06CC\u0648\u0646 \u0627\u0632 \u0627\u0648\u0644 \u0622\u0630\u0631\xBB`,
      {
        inline_keyboard: [[{ text: "\u{1F4F1} \u0628\u0627\u0632 \u06A9\u0631\u062F\u0646 \u0642\u0633\u0637\u0645", web_app: { url: appUrl } }]]
      }
    );
    return c.json({ ok: true });
  }
  if (cmd === "/month") {
    const all = await getInstallmentsForUser(c.env.DB, user.id);
    const jToday = gregorianToJalali(tehran.isoDate);
    const currentKey = getJalaliMonthKey(jToday.jy, jToday.jm);
    const monthName = `${getJalaliMonthName(jToday.jm)} ${toPersianDigits(jToday.jy)}`;
    const thisMonth = all.filter((i) => {
      if (i.archived)
        return false;
      const j = gregorianToJalali(i.due_date);
      return getJalaliMonthKey(j.jy, j.jm) === currentKey;
    });
    if (thisMonth.length === 0) {
      await tg.sendMessage(msg.chat.id, `\u{1F389} \u062A\u0648\u06CC ${monthName} \u0647\u06CC\u0686 \u0642\u0633\u0637\u06CC \u0646\u062F\u0627\u0631\u06CC!`);
      return c.json({ ok: true });
    }
    const total = thisMonth.reduce((s, i) => s + i.amount, 0);
    const remaining = thisMonth.filter((i) => !i.paid_at).reduce((s, i) => s + i.amount, 0);
    const lines = thisMonth.map((i) => {
      const status = i.paid_at ? "\u2705" : "\u23F3";
      return `${status} ${i.plan_title}: ${formatToman(i.amount)} (${formatJalaliDate(i.due_date, "short")})`;
    });
    await tg.sendMessage(
      msg.chat.id,
      `\u{1F4CA} \u0642\u0633\u0637\u200C\u0647\u0627\u06CC ${monthName}:

${lines.join("\n")}

\u062C\u0645\u0639 \u0645\u0627\u0647: ${formatToman(total)}
\u0628\u0627\u0642\u06CC\u0645\u0627\u0646\u062F\u0647: ${formatToman(remaining)}`
    );
    return c.json({ ok: true });
  }
  if (cmd === "/next") {
    const all = await getInstallmentsForUser(c.env.DB, user.id);
    const next3 = all.filter((i) => !i.archived && !i.paid_at).slice(0, 3);
    if (next3.length === 0) {
      await tg.sendMessage(msg.chat.id, "\u{1F389} \u0647\u06CC\u0686 \u0642\u0633\u0637 \u067E\u0631\u062F\u0627\u062E\u062A\u200C\u0646\u0634\u062F\u0647\u200C\u0627\u06CC \u0646\u062F\u0627\u0631\u06CC!");
      return c.json({ ok: true });
    }
    const lines = next3.map(
      (i, idx) => `${toPersianDigits(idx + 1)}. ${i.plan_title} \u2014 ${formatToman(i.amount)}
   \u0633\u0631\u0631\u0633\u06CC\u062F: ${formatJalaliDate(i.due_date, "long")}`
    );
    await tg.sendMessage(msg.chat.id, `\u23ED \u06F3 \u0642\u0633\u0637 \u0628\u0639\u062F\u06CC:

${lines.join("\n\n")}`);
    return c.json({ ok: true });
  }
  if (cmd === "/link") {
    const loginUrl = `${appUrl}/u/${user.login_token}`;
    await tg.sendMessage(
      msg.chat.id,
      `\u{1F510} \u0644\u06CC\u0646\u06A9 \u0648\u0631\u0648\u062F \u062F\u0627\u0626\u0645\u06CC \u0628\u0647 \u0642\u0633\u0637\u0645 (\u0628\u0631\u0627\u06CC \u0645\u0631\u0648\u0631\u06AF\u0631 \u0648 \u0646\u0635\u0628 \u0631\u0648\u06CC \u06AF\u0648\u0634\u06CC/\u0648\u06CC\u0646\u062F\u0648\u0632):
${loginUrl}

\u26A0\uFE0F \u0627\u06CC\u0646 \u0644\u06CC\u0646\u06A9 \u0645\u062B\u0644 \u0631\u0645\u0632 \u0639\u0628\u0648\u0631 \u0634\u0645\u0627\u0633\u062A\u061B \u0647\u0631 \u06A9\u0633 \u062F\u0627\u0634\u062A\u0647 \u0628\u0627\u0634\u062F \u0628\u0647 \u0642\u0633\u0637\u200C\u0647\u0627\u06CC\u062A\u0627\u0646 \u062F\u0633\u062A\u0631\u0633\u06CC \u062F\u0627\u0631\u062F\u060C \u067E\u0633 \u0622\u0646 \u0631\u0627 \u0628\u0647 \u06A9\u0633\u06CC \u0646\u062F\u0647\u06CC\u062F. \u0647\u0631 \u0632\u0645\u0627\u0646 \u0628\u062E\u0648\u0627\u0647\u06CC\u062F \u0645\u06CC\u200C\u062A\u0648\u0627\u0646\u06CC\u062F \u0627\u0632 \u0628\u062E\u0634 \u062A\u0646\u0638\u06CC\u0645\u0627\u062A \u0644\u06CC\u0646\u06A9 \u0642\u0628\u0644\u06CC \u0631\u0627 \u0628\u0627\u0637\u0644 \u06A9\u0646\u06CC\u062F.`,
      void 0,
      { link_preview_options: { is_disabled: true } }
    );
    return c.json({ ok: true });
  }
  const parsed = parseQuickAddMessage(text, tehran.isoDate);
  if (parsed) {
    const providerLabel = PROVIDER_TEMPLATES[parsed.provider].label;
    const encoded = encodeURIComponent(
      `${parsed.provider}|${parsed.count}|${parsed.paidCount}|${parsed.amount}|${parsed.nextDueDate}|${parsed.title.slice(0, 20)}`
    );
    const safeData = encoded.length <= 59 ? `qadd:${encoded}` : `qadd:${encodeURIComponent(`${parsed.provider}|${parsed.count}|${parsed.paidCount}|${parsed.amount}|${parsed.nextDueDate}|\u0642\u0633\u0637`)}`;
    const paidLine = parsed.paidCount > 0 ? `
\u067E\u0631\u062F\u0627\u062E\u062A\u200C\u0634\u062F\u0647 \u0642\u0628\u0644\u06CC: ${toPersianDigits(parsed.paidCount)} \u0642\u0633\u0637 (${toPersianDigits(parsed.count - parsed.paidCount)} \u0642\u0633\u0637 \u0645\u0627\u0646\u062F\u0647)` : "";
    await tg.sendMessage(
      msg.chat.id,
      `\u2728 \u067E\u06CC\u0634\u200C\u0646\u0645\u0627\u06CC\u0634 \u062B\u0628\u062A \u0633\u0631\u06CC\u0639:

\u0639\u0646\u0648\u0627\u0646: ${parsed.title}
\u0646\u0648\u0639: ${providerLabel}
\u062A\u0639\u062F\u0627\u062F \u06A9\u0644: ${toPersianDigits(parsed.count)} \u0642\u0633\u0637${paidLine}
\u0645\u0628\u0644\u063A \u0647\u0631 \u0642\u0633\u0637: ${formatToman(parsed.amount)}
${parsed.paidCount > 0 ? "\u0642\u0633\u0637 \u0628\u0639\u062F\u06CC" : "\u0627\u0648\u0644\u06CC\u0646 \u0633\u0631\u0631\u0633\u06CC\u062F"}: ${formatJalaliDate(parsed.nextDueDate, "long")}

\u062A\u0627\u06CC\u06CC\u062F \u0645\u06CC\u200C\u06A9\u0646\u06CC\u061F`,
      {
        inline_keyboard: [
          [
            { text: "\u2705 \u062A\u0627\u06CC\u06CC\u062F \u0648 \u062B\u0628\u062A", callback_data: safeData },
            { text: "\u274C \u0648\u0644\u0634 \u06A9\u0646", callback_data: "qcancel" }
          ]
        ]
      }
    );
    return c.json({ ok: true });
  }
  await tg.sendMessage(
    msg.chat.id,
    "\u0645\u062A\u0648\u062C\u0647 \u0646\u0634\u062F\u0645 \u{1F605} \u0645\u06CC\u200C\u062A\u0648\u0646\u06CC \u0627\u0632 \u062F\u0633\u062A\u0648\u0631\u0647\u0627\u06CC /month\u060C /next\u060C /link \u0627\u0633\u062A\u0641\u0627\u062F\u0647 \u06A9\u0646\u06CC \u06CC\u0627 \u0645\u062B\u0644 \u0627\u06CC\u0646 \u0628\u0646\u0648\u06CC\u0633\u06CC:\n\xAB\u06AF\u0648\u0634\u06CC \u06F1\u06F2 \u0645\u0627\u0647\u0647 \u0645\u0627\u0647\u06CC \u06F3 \u0645\u06CC\u0644\u06CC\u0648\u0646 \u0627\u0632 \u0627\u0648\u0644 \u0622\u0630\u0631\xBB"
  );
  return c.json({ ok: true });
}
__name(handleTelegramWebhook, "handleTelegramWebhook");

// src/worker/routes.ts
var VALID_PROVIDERS = /* @__PURE__ */ new Set([
  "bank_loan",
  "store",
  "digipay",
  "snapppay",
  "car",
  "other"
]);
function buildSessionCookie(sessionId, reqUrl, maxAgeSec = 365 * 24 * 3600) {
  const isHttps = reqUrl.startsWith("https://");
  const parts = [
    `${SESSION_COOKIE_NAME}=${encodeURIComponent(sessionId)}`,
    "Path=/",
    "HttpOnly",
    "SameSite=Lax",
    `Max-Age=${maxAgeSec}`
  ];
  if (isHttps)
    parts.push("Secure");
  return parts.join("; ");
}
__name(buildSessionCookie, "buildSessionCookie");
function renderWorkerHtmlPage(title, bodyHtml) {
  return `<!doctype html>
<html lang="fa" dir="rtl">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width,initial-scale=1">
  <title>${title}</title>
  <style>
    :root { --bg:#F5F2EC; --surface:#FFFFFF; --border:#E4DFD5; --text:#1F2421; --muted:#5F645F; --primary:#1F6F5C; --primary-fg:#FFFFFF; }
    @media (prefers-color-scheme: dark) {
      :root { --bg:#171816; --surface:#20221F; --border:#323530; --text:#ECEAE4; --muted:#A1A39B; --primary:#45A088; --primary-fg:#0F1412; }
    }
    @font-face { font-family: 'Vazirmatn'; font-style: normal; font-weight: 400; font-display: swap; src: url('/fonts/vazirmatn-400.woff2') format('woff2'); }
    @font-face { font-family: 'Vazirmatn'; font-style: normal; font-weight: 700; font-display: swap; src: url('/fonts/vazirmatn-700.woff2') format('woff2'); }
    * { box-sizing: border-box; font-family: 'Vazirmatn', system-ui, sans-serif; }
    button, input { font-family: inherit; }
  </style>
</head>
<body style="margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;background:var(--bg);color:var(--text);padding:16px">
  <div style="max-width:360px;width:100%;background:var(--surface);border:1px solid var(--border);border-radius:16px;padding:24px;text-align:center">
    ${bodyHtml}
  </div>
</body>
</html>`;
}
__name(renderWorkerHtmlPage, "renderWorkerHtmlPage");
function createApp() {
  const app2 = new Hono3();
  app2.get("/api/health", (c) => {
    return c.json({
      ok: true,
      devAuthBypass: c.env.DEV_AUTH_BYPASS === "true"
    });
  });
  app2.post("/telegram/webhook", (c) => handleTelegramWebhook(c));
  app2.get("/ics/:token", (c) => handleIcsFeed(c));
  app2.get("/u/:token/manifest.webmanifest", async (c) => {
    const token = (c.req.param("token") ?? "").trim();
    if (!/^[a-f0-9]{32,}$/i.test(token)) {
      return c.text("Not Found", 404, {
        "Cache-Control": "no-store",
        "Referrer-Policy": "no-referrer"
      });
    }
    const user = await getUserByLoginToken(c.env.DB, token);
    if (!user) {
      return c.text("Not Found", 404, {
        "Cache-Control": "no-store",
        "Referrer-Policy": "no-referrer"
      });
    }
    const themeMeta = THEME_MAP[user.theme];
    const isDarkPref = user.color_mode === "dark";
    const manifest = {
      name: "\u0642\u0633\u0637\u0645 \u2014 \u0645\u062F\u06CC\u0631\u06CC\u062A \u0627\u0642\u0633\u0627\u0637 \u0634\u062E\u0635\u06CC",
      short_name: "\u0642\u0633\u0637\u0645",
      description: "\u0645\u062F\u06CC\u0631\u06CC\u062A \u0647\u0648\u0634\u0645\u0646\u062F \u0627\u0642\u0633\u0627\u0637\u060C \u0648\u0627\u0645\u200C\u0647\u0627 \u0648 \u062E\u0631\u06CC\u062F\u0647\u0627\u06CC \u0642\u0633\u0637\u06CC \u0628\u0627 \u062A\u0642\u0648\u06CC\u0645 \u0634\u0645\u0633\u06CC",
      start_url: `/u/${token}`,
      scope: "/",
      display: "standalone",
      orientation: "portrait",
      dir: "rtl",
      lang: "fa",
      background_color: isDarkPref ? themeMeta.darkBg : themeMeta.lightBg,
      theme_color: isDarkPref ? themeMeta.darkBg : themeMeta.lightPrimary,
      icons: [
        {
          src: "/icons/icon-192.png",
          sizes: "192x192",
          type: "image/png",
          purpose: "any maskable"
        },
        {
          src: "/icons/icon-512.png",
          sizes: "512x512",
          type: "image/png",
          purpose: "any maskable"
        }
      ]
    };
    return new Response(JSON.stringify(manifest), {
      status: 200,
      headers: {
        "Content-Type": "application/manifest+json; charset=utf-8",
        "Cache-Control": "no-store",
        "Referrer-Policy": "no-referrer"
      }
    });
  });
  app2.get("/u/:token", async (c) => {
    const token = (c.req.param("token") ?? "").trim();
    const user = /^[a-f0-9]{32,}$/i.test(token) ? await getUserByLoginToken(c.env.DB, token) : null;
    if (!user) {
      return new Response(
        renderWorkerHtmlPage(
          "\u0642\u0633\u0637\u0645",
          `<h1 style="margin:0 0 8px;font-size:18px;font-weight:700">\u0644\u06CC\u0646\u06A9 \u0648\u0631\u0648\u062F \u0645\u0639\u062A\u0628\u0631 \u0646\u06CC\u0633\u062A</h1>
           <p style="margin:0;font-size:13px;color:#94a3b8;line-height:1.7">\u0627\u06CC\u0646 \u0644\u06CC\u0646\u06A9 \u0628\u0627\u0637\u0644 \u0634\u062F\u0647 \u06CC\u0627 \u0627\u0634\u062A\u0628\u0627\u0647 \u0627\u0633\u062A. \u0628\u0631\u0627\u06CC \u062F\u0631\u06CC\u0627\u0641\u062A \u0644\u06CC\u0646\u06A9 \u062C\u062F\u06CC\u062F \u062F\u0631 \u0631\u0628\u0627\u062A \u062A\u0644\u06AF\u0631\u0627\u0645 \u062F\u0633\u062A\u0648\u0631 /link \u0631\u0627 \u0628\u0641\u0631\u0633\u062A\u06CC\u062F.</p>`
        ),
        {
          status: 401,
          headers: {
            "Content-Type": "text/html; charset=utf-8",
            "Cache-Control": "no-store",
            "Referrer-Policy": "no-referrer"
          }
        }
      );
    }
    const sessionId = await createSession(c.env.DB, user.id, 365 * 24 * 3600);
    const cookieHeader = buildSessionCookie(sessionId, c.req.url, 365 * 24 * 3600);
    let html = "";
    if (c.env.ASSETS) {
      const assetReq = new Request(new URL("/", c.req.url).toString(), {
        headers: { Accept: "text/html" }
      });
      const assetRes = await c.env.ASSETS.fetch(assetReq);
      if (assetRes.ok) {
        html = await assetRes.text();
        html = html.replace('href="/manifest.webmanifest"', `href="/u/${token}/manifest.webmanifest"`).replace(
          '<html lang="fa" dir="rtl">',
          `<html lang="fa" dir="rtl" data-palette="${user.theme}">`
        );
      }
    }
    if (!html) {
      html = renderWorkerHtmlPage(
        "\u0642\u0633\u0637\u0645",
        `<h1 style="margin:0 0 8px;font-size:18px;font-weight:700">\u0642\u0633\u0637\u0645</h1>
         <p style="margin:0;font-size:13px;color:#94a3b8">\u062F\u0631 \u062D\u0627\u0644 \u0648\u0631\u0648\u062F...</p>
         <link rel="manifest" href="/u/${token}/manifest.webmanifest">`
      );
    }
    return new Response(html, {
      status: 200,
      headers: {
        "Content-Type": "text/html; charset=utf-8",
        "Set-Cookie": cookieHeader,
        "Cache-Control": "no-store",
        "Referrer-Policy": "no-referrer"
      }
    });
  });
  app2.get("/auth/link", async (c) => {
    const token = (c.req.query("token") ?? "").trim();
    if (!/^[a-f0-9]+$/i.test(token)) {
      return c.html(
        renderWorkerHtmlPage(
          "\u0642\u0633\u0637\u0645",
          `<h1 style="margin:0 0 8px;font-size:18px">\u0644\u06CC\u0646\u06A9 \u0648\u0631\u0648\u062F \u0646\u0627\u0645\u0639\u062A\u0628\u0631 \u0627\u0633\u062A</h1><p style="margin:0;font-size:13px;color:#94a3b8;line-height:1.7">\u0644\u0637\u0641\u0627\u064B \u062F\u0648\u0628\u0627\u0631\u0647 \u062F\u0631 \u0631\u0628\u0627\u062A \u062A\u0644\u06AF\u0631\u0627\u0645 \u062F\u0633\u062A\u0648\u0631 /link \u0631\u0627 \u0628\u0641\u0631\u0633\u062A\u06CC\u062F.</p>`
        ),
        400
      );
    }
    const isValid = await peekAuthToken(c.env.DB, token);
    if (!isValid) {
      return c.html(
        renderWorkerHtmlPage(
          "\u0642\u0633\u0637\u0645",
          `<h1 style="margin:0 0 8px;font-size:18px">\u0644\u06CC\u0646\u06A9 \u0645\u0646\u0642\u0636\u06CC \u06CC\u0627 \u0645\u0635\u0631\u0641 \u0634\u062F\u0647</h1><p style="margin:0;font-size:13px;color:#94a3b8;line-height:1.7">\u0627\u06CC\u0646 \u0644\u06CC\u0646\u06A9 \u0642\u0628\u0644\u0627\u064B \u0627\u0633\u062A\u0641\u0627\u062F\u0647 \u0634\u062F\u0647 \u06CC\u0627 \u0628\u06CC\u0634 \u0627\u0632 \u06F1\u06F0 \u062F\u0642\u06CC\u0642\u0647 \u0627\u0632 \u0633\u0627\u062E\u062A\u0634 \u06AF\u0630\u0634\u062A\u0647 \u0627\u0633\u062A. \u062F\u0648\u0628\u0627\u0631\u0647 \u062F\u0631 \u0631\u0628\u0627\u062A /link \u0628\u0632\u0646\u06CC\u062F.</p>`
        ),
        401
      );
    }
    return c.html(
      renderWorkerHtmlPage(
        "\u0648\u0631\u0648\u062F \u0628\u0647 \u0642\u0633\u0637\u0645",
        `<h1 style="margin:0 0 8px;font-size:20px;font-weight:700">\u0648\u0631\u0648\u062F \u0628\u0647 \u0642\u0633\u0637\u0645</h1>
         <p style="margin:0 0 20px;font-size:13px;color:#94a3b8;line-height:1.7">\u0628\u0631\u0627\u06CC \u0648\u0631\u0648\u062F \u0628\u0647 \u0646\u0633\u062E\u0647 \u0648\u0628 \u0648 PWA \u0631\u0648\u06CC \u062F\u06A9\u0645\u0647 \u0632\u06CC\u0631 \u0628\u0632\u0646\u06CC\u062F.</p>
         <form method="POST" action="/auth/link">
           <input type="hidden" name="token" value="${token}">
           <button type="submit" style="width:100%;padding:12px 16px;border:0;border-radius:12px;background:#059669;color:#fff;font-size:14px;font-weight:700;cursor:pointer">
             \u0648\u0631\u0648\u062F \u0628\u0647 \u0642\u0633\u0637\u0645
           </button>
         </form>`
      ),
      200
    );
  });
  app2.post("/auth/link", async (c) => {
    let token = (c.req.query("token") ?? "").trim();
    if (!token) {
      const contentType = c.req.header("Content-Type") ?? "";
      if (contentType.includes("application/json")) {
        const body = await c.req.json().catch(() => null);
        token = (body?.token ?? "").trim();
      } else {
        const form = await c.req.parseBody().catch(() => ({}));
        if (typeof form.token === "string") {
          token = form.token.trim();
        }
      }
    }
    if (!/^[a-f0-9]+$/i.test(token)) {
      return c.text("\u0644\u06CC\u0646\u06A9 \u0648\u0631\u0648\u062F \u0646\u0627\u0645\u0639\u062A\u0628\u0631 \u0627\u0633\u062A.", 400);
    }
    const userId = await consumeAuthToken(c.env.DB, token);
    if (!userId) {
      return c.text("\u0627\u06CC\u0646 \u0644\u06CC\u0646\u06A9 \u0645\u0646\u0642\u0636\u06CC \u0634\u062F\u0647 \u06CC\u0627 \u0642\u0628\u0644\u0627\u064B \u0627\u0633\u062A\u0641\u0627\u062F\u0647 \u0634\u062F\u0647 \u0627\u0633\u062A. \u062F\u0648\u0628\u0627\u0631\u0647 \u062F\u0631 \u0631\u0628\u0627\u062A /link \u0628\u0632\u0646\u06CC\u062F.", 401);
    }
    const sessionId = await createSession(c.env.DB, userId);
    return new Response(null, {
      status: 302,
      headers: {
        Location: "/",
        "Set-Cookie": buildSessionCookie(sessionId, c.req.url)
      }
    });
  });
  app2.post("/auth/dev-login", async (c) => {
    if (c.env.DEV_AUTH_BYPASS !== "true") {
      return c.json({ error: "Not Found" }, 404);
    }
    const body = await c.req.json().catch(() => ({}));
    const userId = Number.isInteger(body.userId) && body.userId > 0 ? body.userId : 1;
    const user = await getUserById(c.env.DB, userId);
    if (!user) {
      return c.json({ error: "\u06A9\u0627\u0631\u0628\u0631 \u062A\u0633\u062A \u067E\u06CC\u062F\u0627 \u0646\u0634\u062F. \u0627\u0628\u062A\u062F\u0627 seed.sql \u0631\u0627 \u0627\u062C\u0631\u0627 \u06A9\u0646\u06CC\u062F." }, 404);
    }
    const sessionId = await createSession(c.env.DB, user.id);
    return c.json(
      { user },
      200,
      {
        "Set-Cookie": buildSessionCookie(sessionId, c.req.url)
      }
    );
  });
  app2.post("/auth/logout", async (c) => {
    const sessionId = parseCookie(c.req.header("Cookie"), SESSION_COOKIE_NAME);
    if (sessionId) {
      await c.env.DB.prepare("DELETE FROM sessions WHERE id = ?").bind(sessionId).run();
    }
    return c.json(
      { ok: true },
      200,
      {
        "Set-Cookie": buildSessionCookie("", c.req.url, 0)
      }
    );
  });
  app2.use("/api/*", authMiddleware);
  app2.get("/api/me", (c) => {
    return c.json({
      user: c.get("user"),
      devAuthBypass: c.env.DEV_AUTH_BYPASS === "true"
    });
  });
  app2.get("/api/plans", async (c) => {
    const user = c.get("user");
    const [plans, installments] = await Promise.all([
      getPlansForUser(c.env.DB, user.id),
      getInstallmentsForUser(c.env.DB, user.id)
    ]);
    return c.json({ plans, installments });
  });
  app2.post("/api/plans", async (c) => {
    const user = c.get("user");
    const body = await c.req.json().catch(() => null);
    const anchorDate = body?.next_due_date || body?.first_due_date;
    if (!body || typeof body.title !== "string" || !body.title.trim() || !anchorDate) {
      return c.json({ error: "\u0639\u0646\u0648\u0627\u0646 \u0648 \u062A\u0627\u0631\u06CC\u062E \u0642\u0633\u0637 \u0627\u0644\u0632\u0627\u0645\u06CC \u0627\u0633\u062A." }, 400);
    }
    const cleanTitle = body.title.trim();
    if (cleanTitle.length > 120) {
      return c.json({ error: "\u0639\u0646\u0648\u0627\u0646 \u0642\u0633\u0637 \u0646\u0628\u0627\u06CC\u062F \u0628\u06CC\u0634\u062A\u0631 \u0627\u0632 \u06F1\u06F2\u06F0 \u06A9\u0627\u0631\u0627\u06A9\u062A\u0631 \u0628\u0627\u0634\u062F." }, 400);
    }
    const nextDueDate = String(anchorDate).slice(0, 10);
    if (!isValidIsoDate(nextDueDate)) {
      return c.json({ error: "\u0641\u0631\u0645\u062A \u062A\u0627\u0631\u06CC\u062E \u0646\u0627\u0645\u0639\u062A\u0628\u0631 \u0627\u0633\u062A." }, 400);
    }
    const provider = VALID_PROVIDERS.has(body.provider) ? body.provider : "other";
    const count = Math.trunc(Number(body.installment_count));
    const paidCount = Math.trunc(Number(body.paid_count ?? 0));
    const interval = Math.trunc(Number(body.interval_months ?? 1));
    const amount = Math.trunc(Number(body.default_amount));
    if (!Number.isFinite(count) || count < 1 || count > 120) {
      return c.json({ error: "\u062A\u0639\u062F\u0627\u062F \u06A9\u0644 \u0627\u0642\u0633\u0627\u0637 \u0628\u0627\u06CC\u062F \u0628\u06CC\u0646 \u06F1 \u062A\u0627 \u06F1\u06F2\u06F0 \u0628\u0627\u0634\u062F." }, 400);
    }
    if (!Number.isFinite(paidCount) || paidCount < 0) {
      return c.json({ error: "\u062A\u0639\u062F\u0627\u062F \u067E\u0631\u062F\u0627\u062E\u062A\u200C\u0634\u062F\u0647 \u0646\u0645\u06CC\u200C\u062A\u0648\u0627\u0646\u062F \u0645\u0646\u0641\u06CC \u0628\u0627\u0634\u062F." }, 400);
    }
    if (paidCount >= count) {
      return c.json({
        error: "\u0627\u06CC\u0646 \u0642\u0633\u0637 \u062A\u0645\u0648\u0645 \u0634\u062F\u0647! \u062A\u0639\u062F\u0627\u062F \u067E\u0631\u062F\u0627\u062E\u062A\u200C\u0634\u062F\u0647 \u0628\u0627\u06CC\u062F \u0627\u0632 \u062A\u0639\u062F\u0627\u062F \u06A9\u0644 \u0642\u0633\u0637\u200C\u0647\u0627 \u06A9\u0645\u062A\u0631 \u0628\u0627\u0634\u062F."
      }, 400);
    }
    if (!Number.isFinite(interval) || interval < 1 || interval > 12) {
      return c.json({ error: "\u0641\u0627\u0635\u0644\u0647 \u0627\u0642\u0633\u0627\u0637 \u0628\u0627\u06CC\u062F \u0628\u06CC\u0646 \u06F1 \u062A\u0627 \u06F1\u06F2 \u0645\u0627\u0647 \u0628\u0627\u0634\u062F." }, 400);
    }
    if (!Number.isSafeInteger(amount) || amount <= 0) {
      return c.json({ error: "\u0645\u0628\u0644\u063A \u0642\u0633\u0637 \u0628\u0627\u06CC\u062F \u0639\u062F\u062F \u0635\u062D\u06CC\u062D \u0628\u0632\u0631\u06AF\u200C\u062A\u0631 \u0627\u0632 \u0635\u0641\u0631 \u0628\u0627\u0634\u062F." }, 400);
    }
    const note = typeof body.note === "string" ? body.note.trim().slice(0, 500) : "";
    const generated = generateInProgressInstallments({
      nextDueIso: nextDueDate,
      totalCount: count,
      paidCount,
      intervalMonths: interval
    });
    const customRemaining = Array.isArray(body.remaining_amounts) ? body.remaining_amounts : null;
    if (customRemaining) {
      for (const a of customRemaining) {
        const val = Math.trunc(Number(a));
        if (!Number.isSafeInteger(val) || val <= 0) {
          return c.json({ error: "\u0645\u0628\u0644\u063A \u0647\u0645\u0647 \u0627\u0642\u0633\u0627\u0637 \u0628\u0627\u06CC\u062F \u0628\u06CC\u0634\u062A\u0631 \u0627\u0632 \u0635\u0641\u0631 \u0628\u0627\u0634\u062F." }, 400);
        }
      }
    }
    const planRes = await c.env.DB.prepare(
      `INSERT INTO plans (user_id, title, provider, installment_count, first_due_date, interval_months, default_amount, note)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    ).bind(
      user.id,
      cleanTitle,
      provider,
      count,
      generated.firstDueDate,
      interval,
      amount,
      note
    ).run();
    const planId = Number(planRes.meta.last_row_id);
    const stmts = generated.all.map((slot, idx) => {
      const remainingIdx = idx - paidCount;
      const slotAmount = remainingIdx >= 0 && customRemaining && customRemaining[remainingIdx] !== void 0 ? Math.trunc(Number(customRemaining[remainingIdx])) : amount;
      return c.env.DB.prepare(
        "INSERT INTO installments (plan_id, due_date, amount, paid_at) VALUES (?, ?, ?, ?)"
      ).bind(planId, slot.due_date, slotAmount, slot.paid_at);
    });
    await c.env.DB.batch(stmts);
    const [plans, installments] = await Promise.all([
      getPlansForUser(c.env.DB, user.id),
      getInstallmentsForUser(c.env.DB, user.id)
    ]);
    return c.json({ planId, plans, installments }, 201);
  });
  app2.patch("/api/plans/:id", async (c) => {
    const user = c.get("user");
    const planId = Number(c.req.param("id"));
    if (!Number.isInteger(planId) || planId <= 0)
      return c.json({ error: "\u0634\u0646\u0627\u0633\u0647 \u0646\u0627\u0645\u0639\u062A\u0628\u0631" }, 400);
    const existing = await c.env.DB.prepare("SELECT id FROM plans WHERE id = ? AND user_id = ?").bind(planId, user.id).first();
    if (!existing)
      return c.json({ error: "\u067E\u0644\u0646 \u067E\u06CC\u062F\u0627 \u0646\u0634\u062F." }, 404);
    const body = await c.req.json().catch(() => ({}));
    const updates = [];
    const values = [];
    if (typeof body.title === "string" && body.title.trim()) {
      updates.push("title = ?");
      values.push(body.title.trim());
    }
    if (body.provider && VALID_PROVIDERS.has(body.provider)) {
      updates.push("provider = ?");
      values.push(body.provider);
    }
    if (typeof body.note === "string") {
      updates.push("note = ?");
      values.push(body.note.trim());
    }
    if (typeof body.archived === "boolean") {
      updates.push("archived = ?");
      values.push(body.archived ? 1 : 0);
    }
    if (updates.length > 0) {
      values.push(planId, user.id);
      await c.env.DB.prepare(`UPDATE plans SET ${updates.join(", ")} WHERE id = ? AND user_id = ?`).bind(...values).run();
    }
    const [plans, installments] = await Promise.all([
      getPlansForUser(c.env.DB, user.id),
      getInstallmentsForUser(c.env.DB, user.id)
    ]);
    return c.json({ plans, installments });
  });
  app2.delete("/api/plans/:id", async (c) => {
    const user = c.get("user");
    const planId = Number(c.req.param("id"));
    if (!Number.isInteger(planId) || planId <= 0)
      return c.json({ error: "\u0634\u0646\u0627\u0633\u0647 \u0646\u0627\u0645\u0639\u062A\u0628\u0631" }, 400);
    const res = await c.env.DB.prepare("DELETE FROM plans WHERE id = ? AND user_id = ?").bind(planId, user.id).run();
    if ((res.meta.changes ?? 0) === 0) {
      return c.json({ error: "\u067E\u0644\u0646 \u067E\u06CC\u062F\u0627 \u0646\u0634\u062F." }, 404);
    }
    const [plans, installments] = await Promise.all([
      getPlansForUser(c.env.DB, user.id),
      getInstallmentsForUser(c.env.DB, user.id)
    ]);
    return c.json({ plans, installments });
  });
  app2.patch("/api/installments/:id", async (c) => {
    const user = c.get("user");
    const instId = Number(c.req.param("id"));
    if (!Number.isInteger(instId) || instId <= 0)
      return c.json({ error: "\u0634\u0646\u0627\u0633\u0647 \u0646\u0627\u0645\u0639\u062A\u0628\u0631" }, 400);
    const owned = await c.env.DB.prepare(
      `SELECT i.id, i.plan_id, i.paid_at, p.title AS plan_title
       FROM installments i
       INNER JOIN plans p ON p.id = i.plan_id
       WHERE i.id = ? AND p.user_id = ?`
    ).bind(instId, user.id).first();
    if (!owned) {
      return c.json({ error: "\u0642\u0633\u0637 \u067E\u06CC\u062F\u0627 \u0646\u0634\u062F." }, 404);
    }
    const body = await c.req.json().catch(() => ({}));
    const updates = [];
    const values = [];
    if (body.amount !== void 0) {
      const amount = Math.trunc(Number(body.amount));
      if (!Number.isFinite(amount) || amount <= 0) {
        return c.json({ error: "\u0645\u0628\u0644\u063A \u0628\u0627\u06CC\u062F \u0628\u06CC\u0634\u062A\u0631 \u0627\u0632 \u0635\u0641\u0631 \u0628\u0627\u0634\u062F." }, 400);
      }
      updates.push("amount = ?");
      values.push(amount);
    }
    if (body.due_date !== void 0) {
      if (typeof body.due_date !== "string" || !isValidIsoDate(body.due_date)) {
        return c.json({ error: "\u0641\u0631\u0645\u062A \u062A\u0627\u0631\u06CC\u062E \u0633\u0631\u0631\u0633\u06CC\u062F \u0646\u0627\u0645\u0639\u062A\u0628\u0631 \u0627\u0633\u062A." }, 400);
      }
      updates.push("due_date = ?");
      values.push(body.due_date);
    }
    let justPaid = false;
    if (typeof body.paid === "boolean") {
      if (body.paid) {
        updates.push("paid_at = COALESCE(paid_at, ?)", "snoozed_until = NULL");
        values.push((/* @__PURE__ */ new Date()).toISOString());
        if (!owned.paid_at)
          justPaid = true;
      } else {
        updates.push("paid_at = NULL");
      }
    }
    if (updates.length > 0) {
      values.push(instId);
      await c.env.DB.prepare(`UPDATE installments SET ${updates.join(", ")} WHERE id = ?`).bind(...values).run();
    }
    let planCompleted = false;
    if (justPaid) {
      const rem = await c.env.DB.prepare(
        "SELECT COUNT(*) AS cnt FROM installments WHERE plan_id = ? AND paid_at IS NULL"
      ).bind(owned.plan_id).first();
      planCompleted = Boolean(rem && Number(rem.cnt) === 0);
    }
    const [plans, installments] = await Promise.all([
      getPlansForUser(c.env.DB, user.id),
      getInstallmentsForUser(c.env.DB, user.id)
    ]);
    return c.json({
      plans,
      installments,
      planCompleted,
      completedPlanTitle: planCompleted ? owned.plan_title : null
    });
  });
  app2.patch("/api/settings", async (c) => {
    const user = c.get("user");
    const body = await c.req.json().catch(() => ({}));
    const updates = [];
    const values = [];
    if (body.theme !== void 0) {
      if (!VALID_THEMES.has(body.theme)) {
        return c.json({ error: "\u062A\u0645 \u0627\u0646\u062A\u062E\u0627\u0628\u06CC \u0645\u0639\u062A\u0628\u0631 \u0646\u06CC\u0633\u062A." }, 400);
      }
      updates.push("theme = ?");
      values.push(body.theme);
    }
    if (body.color_mode !== void 0) {
      if (!VALID_COLOR_MODES.has(body.color_mode)) {
        return c.json({ error: "\u062D\u0627\u0644\u062A \u0646\u0645\u0627\u06CC\u0634 \u0645\u0639\u062A\u0628\u0631 \u0646\u06CC\u0633\u062A." }, 400);
      }
      updates.push("color_mode = ?");
      values.push(body.color_mode);
    }
    if (typeof body.name === "string" && body.name.trim()) {
      updates.push("name = ?");
      values.push(body.name.trim());
    }
    if (body.monthly_income === null) {
      updates.push("monthly_income = NULL");
    } else if (body.monthly_income !== void 0) {
      const inc = Math.trunc(Number(body.monthly_income));
      if (!Number.isFinite(inc) || inc < 0) {
        return c.json({ error: "\u062F\u0631\u0622\u0645\u062F \u0645\u0627\u0647\u0627\u0646\u0647 \u0646\u0627\u0645\u0639\u062A\u0628\u0631 \u0627\u0633\u062A." }, 400);
      }
      updates.push("monthly_income = ?");
      values.push(inc);
    }
    if (Array.isArray(body.remind_days)) {
      const cleanDays = Array.from(
        new Set(body.remind_days.map(Number).filter((d) => Number.isInteger(d) && d >= 0 && d <= 30))
      ).sort((a, b) => b - a);
      updates.push("remind_days = ?");
      values.push(JSON.stringify(cleanDays));
    }
    if (body.remind_hour !== void 0) {
      const hr = Math.trunc(Number(body.remind_hour));
      if (!Number.isInteger(hr) || hr < 0 || hr > 23) {
        return c.json({ error: "\u0633\u0627\u0639\u062A \u06CC\u0627\u062F\u0622\u0648\u0631\u06CC \u0628\u0627\u06CC\u062F \u0628\u06CC\u0646 \u06F0 \u062A\u0627 \u06F2\u06F3 \u0628\u0627\u0634\u062F." }, 400);
      }
      updates.push("remind_hour = ?");
      values.push(hr);
    }
    if (typeof body.weekly_summary === "boolean") {
      updates.push("weekly_summary = ?");
      values.push(body.weekly_summary ? 1 : 0);
    }
    if (updates.length > 0) {
      values.push(user.id);
      await c.env.DB.prepare(`UPDATE users SET ${updates.join(", ")} WHERE id = ?`).bind(...values).run();
    }
    const updated = await getUserById(c.env.DB, user.id);
    return c.json({ user: updated });
  });
  app2.post("/api/ics/regenerate", async (c) => {
    const user = c.get("user");
    const newToken = randomToken(16);
    await c.env.DB.prepare("UPDATE users SET ics_token = ? WHERE id = ?").bind(newToken, user.id).run();
    return c.json({ ics_token: newToken });
  });
  app2.post("/api/login-link/regenerate", async (c) => {
    const user = c.get("user");
    const newToken = randomToken(24);
    await c.env.DB.prepare("UPDATE users SET login_token = ? WHERE id = ?").bind(newToken, user.id).run();
    return c.json({ login_token: newToken });
  });
  app2.get("/api/backup/export", async (c) => {
    const user = c.get("user");
    const [plans, installments] = await Promise.all([
      getPlansForUser(c.env.DB, user.id),
      getInstallmentsForUser(c.env.DB, user.id)
    ]);
    return c.json({
      version: 1,
      exported_at: (/* @__PURE__ */ new Date()).toISOString(),
      settings: {
        monthly_income: user.monthly_income,
        remind_days: user.remind_days,
        remind_hour: user.remind_hour,
        weekly_summary: user.weekly_summary
      },
      plans: plans.map((p) => ({
        ...p,
        installments: installments.filter((i) => i.plan_id === p.id).map((i) => ({
          due_date: i.due_date,
          amount: i.amount,
          paid_at: i.paid_at
        }))
      }))
    });
  });
  app2.post("/api/backup/import", async (c) => {
    const user = c.get("user");
    const body = await c.req.json().catch(() => null);
    if (!body || !Array.isArray(body.plans) || body.plans.length === 0 || body.plans.length > 200) {
      return c.json({ error: "\u0641\u0631\u0645\u062A \u06CC\u0627 \u0627\u0646\u062F\u0627\u0632\u0647 \u0641\u0627\u06CC\u0644 \u0628\u06A9\u0627\u067E \u0646\u0627\u0645\u0639\u062A\u0628\u0631 \u0627\u0633\u062A." }, 400);
    }
    let importedCount = 0;
    for (const p of body.plans) {
      if (!p || typeof p.title !== "string" || !p.title.trim()) {
        return c.json({ error: "\u0639\u0646\u0648\u0627\u0646 \u06CC\u06A9\u06CC \u0627\u0632 \u067E\u0644\u0646\u200C\u0647\u0627\u06CC \u0628\u06A9\u0627\u067E \u0646\u0627\u0645\u0639\u062A\u0628\u0631 \u0627\u0633\u062A." }, 400);
      }
      const firstDate = typeof p.first_due_date === "string" ? p.first_due_date.slice(0, 10) : "";
      if (!isValidIsoDate(firstDate)) {
        return c.json({ error: "\u062A\u0627\u0631\u06CC\u062E \u06CC\u06A9\u06CC \u0627\u0632 \u067E\u0644\u0646\u200C\u0647\u0627\u06CC \u0628\u06A9\u0627\u067E \u0646\u0627\u0645\u0639\u062A\u0628\u0631 \u0627\u0633\u062A." }, 400);
      }
      const rawAmount = Math.trunc(Number(p.default_amount));
      if (!Number.isSafeInteger(rawAmount) || rawAmount <= 0) {
        return c.json({ error: "\u0645\u0628\u0644\u063A \u06CC\u06A9\u06CC \u0627\u0632 \u067E\u0644\u0646\u200C\u0647\u0627\u06CC \u0628\u06A9\u0627\u067E \u0646\u0627\u0645\u0639\u062A\u0628\u0631 \u0627\u0633\u062A." }, 400);
      }
      const provider = VALID_PROVIDERS.has(p.provider) ? p.provider : "other";
      const count = Math.min(
        120,
        Math.max(1, Math.trunc(Number(p.installment_count || p.installments?.length || 1)))
      );
      const interval = Math.min(12, Math.max(1, Math.trunc(Number(p.interval_months ?? 1))));
      const planRes = await c.env.DB.prepare(
        `INSERT INTO plans (user_id, title, provider, installment_count, first_due_date, interval_months, default_amount, note, archived)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
      ).bind(
        user.id,
        p.title.trim().slice(0, 120),
        provider,
        count,
        firstDate,
        interval,
        rawAmount,
        typeof p.note === "string" ? p.note.trim().slice(0, 500) : "",
        p.archived ? 1 : 0
      ).run();
      const planId = Number(planRes.meta.last_row_id);
      const instList = Array.isArray(p.installments) && p.installments.length > 0 ? p.installments : generateInstallmentDates(firstDate, count, interval).map((d) => ({
        due_date: d,
        amount: rawAmount,
        paid_at: null
      }));
      const stmts = [];
      for (const i of instList.slice(0, 120)) {
        const iDate = typeof i.due_date === "string" ? i.due_date.slice(0, 10) : "";
        const iAmt = Math.trunc(Number(i.amount));
        if (!isValidIsoDate(iDate) || !Number.isSafeInteger(iAmt) || iAmt <= 0)
          continue;
        stmts.push(
          c.env.DB.prepare(
            "INSERT INTO installments (plan_id, due_date, amount, paid_at) VALUES (?, ?, ?, ?)"
          ).bind(planId, iDate, iAmt, typeof i.paid_at === "string" ? i.paid_at : null)
        );
      }
      if (stmts.length > 0) {
        await c.env.DB.batch(stmts);
      }
      importedCount++;
    }
    const [plans, installments] = await Promise.all([
      getPlansForUser(c.env.DB, user.id),
      getInstallmentsForUser(c.env.DB, user.id)
    ]);
    return c.json({ importedCount, plans, installments });
  });
  app2.all("*", async (c) => {
    if (c.env.ASSETS) {
      return c.env.ASSETS.fetch(c.req.raw);
    }
    return c.text("Not Found", 404);
  });
  return app2;
}
__name(createApp, "createApp");

// src/worker/index.ts
var app = createApp();
var worker_default = {
  fetch: app.fetch,
  async scheduled(controller, env, ctx) {
    const tg = createTelegramClient(
      env.BOT_TOKEN,
      fetch,
      env.DEV_MOCK_TELEGRAM === "true"
    );
    const now = controller.scheduledTime ? new Date(controller.scheduledTime) : /* @__PURE__ */ new Date();
    ctx.waitUntil(runHourlyReminders(env.DB, tg, now));
  }
};
export {
  worker_default as default
};
//# sourceMappingURL=index.js.map
