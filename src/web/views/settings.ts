/**
 * Settings tab: appearance (theme, color mode), profile & reminders, privacy PIN,
 * calendar feed, permanent login link and JSON backup.
 */
import type { User } from '../../shared/types';
import { THEME_LIST } from '../../shared/persian';
import { COLOR_MODE_LABELS, faNum, parseCount } from '../format';
import { esc } from '../dom';
import { icon } from '../icons';
import { state } from '../store';

function switches(user: User): string {
  const rows: Array<{ key: 'weekly_summary' | 'overdue_reminder'; label: string; desc: string; on: boolean }> = [
    {
      key: 'weekly_summary',
      label: 'خلاصه هفتگی جمعه‌ها',
      desc: 'هر جمعه خلاصه قسط‌های هفته پیش رو در تلگرام ارسال می‌شود.',
      on: user.weekly_summary,
    },
    {
      key: 'overdue_reminder',
      label: 'یادآوری قسط‌های معوق',
      desc: 'اگر قسطی از سررسیدش گذشته باشد، هر روز یادآوری می‌شود.',
      on: user.overdue_reminder,
    },
  ];
  return rows
    .map(
      (row) => `
      <div class="switch-row">
        <div>
          <div class="switch-label">${esc(row.label)}</div>
          <div class="switch-desc">${esc(row.desc)}</div>
        </div>
        <button
          type="button"
          class="switch${row.on ? ' is-on' : ''}"
          role="switch"
          aria-checked="${row.on ? 'true' : 'false'}"
          aria-label="${esc(row.label)}"
          data-action="toggle-setting"
          data-key="${row.key}"
          data-on="${row.on ? '1' : '0'}"
        ></button>
      </div>`,
    )
    .join('');
}

function pinSection(user: User): string {
  if (user.pin_enabled) {
    return `
      <div class="card">
        <div class="section-head" style="padding:0 0 10px;margin-bottom:10px">
          <div>
            <div class="section-title">قفل حریم خصوصی (PIN)</div>
            <div class="section-sub">برای ورود مجدد به برنامه روی این دستگاه، PIN لازم می‌شود.</div>
          </div>
        </div>
        <form data-form="pin-change" novalidate>
          <div class="form-grid">
            <div class="field">
              <label class="label" for="pin-current">PIN فعلی</label>
              <input class="input mono" id="pin-current" name="current_pin" type="password" inputmode="numeric" maxlength="8" autocomplete="current-password" required />
            </div>
            <div class="field">
              <label class="label" for="pin-new">PIN جدید</label>
              <input class="input mono" id="pin-new" name="pin" type="password" inputmode="numeric" maxlength="8" autocomplete="new-password" required />
            </div>
          </div>
          <p class="error-text hidden" data-error></p>
          <div class="row" style="margin-top:10px">
            <button type="submit" class="btn btn-primary btn-sm">تغییر PIN</button>
          </div>
        </form>
        <div class="divider" style="margin:14px 0"></div>
        <form data-form="pin-remove" novalidate>
          <div class="form-grid">
            <div class="field">
              <label class="label" for="pin-remove-current">PIN فعلی برای حذف</label>
              <input class="input mono" id="pin-remove-current" name="current_pin" type="password" inputmode="numeric" maxlength="8" autocomplete="off" required />
            </div>
          </div>
          <p class="error-text hidden" data-error></p>
          <div class="row" style="margin-top:10px">
            <button type="submit" class="btn btn-danger btn-sm">${icon('trash')} حذف قفل PIN</button>
          </div>
        </form>
      </div>`;
  }
  return `
    <div class="card">
      <div class="section-head" style="padding:0 0 10px;margin-bottom:10px">
        <div>
          <div class="section-title">قفل حریم خصوصی (PIN)</div>
          <div class="section-sub">با تعیین PIN ۴ تا ۸ رقمی، هنگام باز کردن برنامه قفل صفحه نمایش داده می‌شود.</div>
        </div>
      </div>
      <form data-form="pin-set" novalidate>
        <div class="form-grid">
          <div class="field field--full">
            <label class="label" for="pin-set-input">PIN جدید (۴ تا ۸ رقم)</label>
            <input class="input mono" id="pin-set-input" name="pin" type="password" inputmode="numeric" maxlength="8" autocomplete="new-password" required />
          </div>
        </div>
        <p class="error-text hidden" data-error></p>
        <div class="row" style="margin-top:10px">
          <button type="submit" class="btn btn-primary btn-sm">${icon('lock')} فعال‌سازی PIN</button>
        </div>
      </form>
    </div>`;
}

export function settingsView(): string {
  const user = state.user;
  if (!user) return '';
  const origin = typeof location !== 'undefined' ? location.origin : '';
  const icsUrl = `${origin}/ics/${user.ics_token}.ics`;
  const loginUrl = `${origin}/u/${user.login_token}`;
  const remindDaysValue = user.remind_days.map((d) => faNum(d)).join('، ');
  const hourOptions = Array.from({ length: 24 }, (_, h) => `<option value="${h}"${h === user.remind_hour ? ' selected' : ''}>${faNum(h)}</option>`).join('');

  return `
    <div class="main">
      <section class="card">
        <div class="section-head" style="padding:0 0 12px">
          <div>
            <div class="section-title">ظاهر برنامه</div>
            <div class="section-sub">پالت رنگی و حالت نمایش را انتخاب کنید.</div>
          </div>
        </div>
        <div class="theme-grid">
          ${THEME_LIST.map(
            (t) => `
            <button
              type="button"
              class="theme-swatch${user.theme === t.id ? ' is-active' : ''}"
              data-action="set-theme"
              data-theme="${t.id}"
              aria-pressed="${user.theme === t.id ? 'true' : 'false'}"
            >
              <span class="theme-dot" style="background:${t.swatch}"></span>
              <span class="theme-name">${esc(t.label)}</span>
            </button>`,
          ).join('')}
        </div>
        <div class="segmented segmented--full" role="group" aria-label="حالت نمایش" style="margin-top:12px">
          ${(['auto', 'light', 'dark'] as const)
            .map(
              (mode) => `
            <button
              type="button"
              class="${user.color_mode === mode ? 'is-active' : ''}"
              data-action="set-mode"
              data-mode="${mode}"
              aria-pressed="${user.color_mode === mode ? 'true' : 'false'}"
            >${COLOR_MODE_LABELS[mode]}</button>`,
            )
            .join('')}
        </div>
      </section>

      <section class="card">
        <div class="section-head" style="padding:0 0 12px">
          <div>
            <div class="section-title">پروفایل و یادآوری‌ها</div>
            <div class="section-sub">نام، درآمد ماهانه و زمان ارسال یادآوری در تلگرام.</div>
          </div>
        </div>
        <form data-form="settings-profile" novalidate>
          <div class="form-grid">
            <div class="field">
              <label class="label" for="set-name">نام</label>
              <input class="input" id="set-name" name="name" maxlength="80" value="${esc(user.name)}" />
            </div>
            <div class="field">
              <label class="label" for="set-income">درآمد ماهانه (تومان)</label>
              <input class="input mono" id="set-income" name="monthly_income" inputmode="numeric" placeholder="اختیاری" value="${user.monthly_income !== null ? esc(String(user.monthly_income)) : ''}" />
            </div>
            <div class="field">
              <label class="label" for="set-remind-days">روزهای یادآوری قبل از سررسید</label>
              <input class="input" id="set-remind-days" name="remind_days" dir="ltr" value="${esc(remindDaysValue)}" placeholder="مثلاً ۳، ۱، ۰" />
              <div class="hint">اعداد ۰ تا ۳۰ را با ویرگول جدا کنید.</div>
            </div>
            <div class="field">
              <label class="label" for="set-remind-hour">ساعت یادآوری</label>
              <select class="select" id="set-remind-hour" name="remind_hour">${hourOptions}</select>
            </div>
          </div>
          <p class="error-text hidden" data-error></p>
          <div class="row" style="margin-top:12px">
            <button type="submit" class="btn btn-primary btn-sm">ذخیره تنظیمات</button>
          </div>
        </form>
        <div class="divider" style="margin:14px 0"></div>
        ${switches(user)}
      </section>

      ${pinSection(user)}

      <section class="card">
        <div class="section-head" style="padding:0 0 10px">
          <div>
            <div class="section-title">فید تقویم (ICS)</div>
            <div class="section-sub">این لینک را در Google Calendar یا تقویم گوشی اضافه کنید تا سررسیدها خودکار نمایش داده شوند.</div>
          </div>
        </div>
        <div class="row" style="gap:8px">
          <input class="input mono" dir="ltr" readonly value="${esc(icsUrl)}" aria-label="لینک فید تقویم" />
          <button type="button" class="btn btn-ghost btn-sm" data-action="copy" data-copy="${esc(icsUrl)}">${icon('copy')} کپی</button>
        </div>
        <div class="row" style="margin-top:10px">
          <button type="button" class="btn btn-sm" data-action="regen-ics">${icon('refresh')} ساخت لینک جدید</button>
        </div>
        <div class="hint" style="margin-top:6px">با ساخت لینک جدید، لینک قبلی از کار می‌افتد.</div>
      </section>

      <section class="card">
        <div class="section-head" style="padding:0 0 10px">
          <div>
            <div class="section-title">لینک ورود دائمی</div>
            <div class="section-sub">برای ورود به نسخه وب و نصب PWA روی مرورگر. این لینک حکم رمز عبور را دارد؛ آن را با کسی به اشتراک نگذارید.</div>
          </div>
        </div>
        <div class="row" style="gap:8px">
          <input class="input mono" dir="ltr" readonly value="${esc(loginUrl)}" aria-label="لینک ورود دائمی" />
          <button type="button" class="btn btn-ghost btn-sm" data-action="copy" data-copy="${esc(loginUrl)}">${icon('copy')} کپی</button>
        </div>
        <div class="row" style="margin-top:10px">
          <button type="button" class="btn btn-sm" data-action="regen-login">${icon('refresh')} ساخت لینک جدید</button>
        </div>
        <div class="hint" style="margin-top:6px">با ساخت لینک جدید، لینک‌های ورود قبلی (/u/…) باطل می‌شوند.</div>
      </section>

      <section class="card">
        <div class="section-head" style="padding:0 0 10px">
          <div>
            <div class="section-title">پشتیبان‌گیری JSON</div>
            <div class="section-sub">خروجی کامل از طرح‌ها و اقساط؛ وارد کردن بکاپ فقط داده‌های جدید را اضافه می‌کند و چیزی را حذف نمی‌کند.</div>
          </div>
        </div>
        <div class="row" style="gap:8px;flex-wrap:wrap">
          <button type="button" class="btn btn-sm" data-action="export-backup">${icon('download')} دانلود بکاپ</button>
          <label class="btn btn-sm" style="cursor:pointer">
            ${icon('upload')} وارد کردن بکاپ
            <input type="file" accept="application/json,.json" data-input="import-backup" class="sr-only" />
          </label>
        </div>
        <p class="hint" style="margin-top:8px">فرمت‌های نسخه ۱ و ۲ پشتیبانی می‌شوند.</p>
      </section>

      <div class="row" style="justify-content:center;padding-bottom:8px">
        <button type="button" class="btn btn-ghost btn-sm" data-action="logout">${icon('logout')} خروج از حساب</button>
      </div>
    </div>`;
}

/** Parses the comma-separated remind_days input into sorted unique 0–30 integers. */
export function parseRemindDays(raw: string): number[] | null {
  const normalized = raw
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 1776))
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 1632));
  const parts = normalized
    .split(/[,،\s]+/)
    .map((p) => p.trim())
    .filter(Boolean);
  const out = new Set<number>();
  for (const part of parts) {
    const n = parseCount(part, null);
    if (n === null || n < 0 || n > 30) return null;
    out.add(n);
  }
  return Array.from(out).sort((a, b) => b - a);
}
