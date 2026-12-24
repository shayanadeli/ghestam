/**
 * Settings view: appearance (palette + color mode), profile/income,
 * reminders, privacy PIN, calendar/login links and backup export/import.
 */

import type { User } from '../../shared/types';
import { THEME_LIST } from '../../shared/persian';
import { COLOR_MODE_LABELS, faNum } from '../format';
import { esc } from '../dom';
import { icon } from '../icons';
import { isBlurred } from '../prefs';
import { state } from '../store';

const MODES = ['auto', 'light', 'dark'] as const;

function formatRemindDays(days: number[]): string {
  return days.map((day) => faNum(day)).join('، ');
}

function hourOptions(selected: number): string {
  let html = '';
  for (let hour = 0; hour <= 23; hour++) {
    const label = `${faNum(String(hour).padStart(2, '0'))}:۰۰`;
    html += `<option value="${hour}"${hour === selected ? ' selected' : ''}>${label}</option>`;
  }
  return html;
}

function themeCard(user: User): string {
  return `
    <section class="card stack" aria-label="ظاهر برنامه">
      <div class="section-head" style="margin-bottom:0">
        <div>
          <div class="section-title">ظاهر برنامه</div>
          <div class="section-sub">پوسته رنگی و حالت روشن یا تیره</div>
        </div>
      </div>
      <div>
        <div class="label" style="margin-bottom:6px">پوسته رنگی</div>
        <div class="theme-grid">
          ${THEME_LIST.map(
            (theme) => `
              <button
                type="button"
                class="theme-swatch${user.theme === theme.id ? ' is-active' : ''}"
                data-action="set-theme"
                data-theme="${theme.id}"
                aria-pressed="${user.theme === theme.id ? 'true' : 'false'}"
              >
                <span class="theme-dot" style="background:${esc(theme.swatch)}"></span>
                <span class="theme-name">${esc(theme.label)}</span>
              </button>`,
          ).join('')}
        </div>
      </div>
      <div>
        <div class="label" style="margin-bottom:6px">حالت نمایش</div>
        <div class="segmented segmented--full" role="group" aria-label="حالت نمایش">
          ${MODES.map(
            (mode) => `
              <button
                type="button"
                class="${user.color_mode === mode ? 'is-active' : ''}"
                data-action="set-mode"
                data-mode="${mode}"
                aria-pressed="${user.color_mode === mode ? 'true' : 'false'}"
              >${esc(COLOR_MODE_LABELS[mode])}</button>`,
          ).join('')}
        </div>
        <p class="hint" style="margin-top:6px">در حالت «خودکار»، روشن یا تیره بودن از تنظیمات دستگاه شما پیروی می‌کند.</p>
      </div>
    </section>`;
}

function profileCard(user: User): string {
  const incomeValue = user.monthly_income === null ? '' : faNum(user.monthly_income);
  const hideIncome = isBlurred() && incomeValue !== '';
  return `
    <section class="card" aria-label="حساب و درآمد">
      <div class="section-head">
        <div>
          <div class="section-title">حساب و درآمد</div>
          <div class="section-sub">نام نمایشی و درآمد ماهانه برای محاسبه توان خرید</div>
        </div>
      </div>
      <form data-form="profile" novalidate>
        <div class="form-grid">
          <div class="field field--full">
            <label class="label" for="set-name">نام نمایشی</label>
            <input class="input" id="set-name" name="name" value="${esc(user.name)}" autocomplete="name" required />
          </div>
          <div class="field field--full">
            <label class="label" for="set-income">درآمد ماهانه (تومان)</label>
            <input
              class="input mono"
              id="set-income"
              name="monthly_income"
              type="${hideIncome ? 'password' : 'text'}"
              inputmode="numeric"
              value="${esc(incomeValue)}"
              placeholder="مثلاً ۲۵٬۰۰۰٬۰۰۰"
              autocomplete="off"
            />
            <span class="hint">خالی بگذارید تا درآمد ماهانه‌ای ثبت نشود.</span>
          </div>
        </div>
        <p class="error-text hidden" data-error role="alert"></p>
        <div class="row" style="margin-top:6px">
          <button type="submit" class="btn btn-primary btn-sm">ذخیره مشخصات</button>
        </div>
      </form>
    </section>`;
}

function remindersCard(user: User): string {
  return `
    <section class="card" aria-label="یادآوری‌ها">
      <div class="section-head">
        <div>
          <div class="section-title">یادآوری‌ها</div>
          <div class="section-sub">زمان ارسال یادآوری اقساط در تلگرام</div>
        </div>
      </div>
      <form data-form="reminders" novalidate>
        <div class="form-grid">
          <div class="field field--full">
            <label class="label" for="set-remind-days">روزهای یادآوری</label>
            <input
              class="input mono"
              id="set-remind-days"
              name="remind_days"
              value="${esc(formatRemindDays(user.remind_days))}"
              placeholder="۳، ۱، ۰"
              inputmode="numeric"
              autocomplete="off"
            />
            <span class="hint">چند روز پیش از سررسید یادآوری شود؟ عددها را با ویرگول جدا کنید (۰ تا ۳۰). مثلاً ۳، ۱، ۰</span>
          </div>
          <div class="field field--full">
            <label class="label" for="set-remind-hour">ساعت یادآوری (به وقت تهران)</label>
            <select class="select" id="set-remind-hour" name="remind_hour">
              ${hourOptions(user.remind_hour)}
            </select>
          </div>
        </div>
        <p class="error-text hidden" data-error role="alert"></p>
        <div class="row" style="margin-top:6px">
          <button type="submit" class="btn btn-primary btn-sm">ذخیره یادآوری‌ها</button>
        </div>
      </form>
      <div class="divider"></div>
      <div>
        <div class="switch-row">
          <div>
            <div class="switch-label">خلاصه هفتگی</div>
            <div class="switch-desc">گزارش هفتگی اقساط و پرداخت‌ها در تلگرام</div>
          </div>
          <button
            type="button"
            class="switch${user.weekly_summary ? ' is-on' : ''}"
            role="switch"
            aria-checked="${user.weekly_summary ? 'true' : 'false'}"
            aria-label="خلاصه هفتگی"
            data-action="toggle-setting"
            data-field="weekly_summary"
          ></button>
        </div>
        <div class="switch-row">
          <div>
            <div class="switch-label">یادآوری سررسید گذشته</div>
            <div class="switch-desc">اگر قسطی پرداخت‌نشده از موعد گذشته باشد، یادآوری شود</div>
          </div>
          <button
            type="button"
            class="switch${user.overdue_reminder ? ' is-on' : ''}"
            role="switch"
            aria-checked="${user.overdue_reminder ? 'true' : 'false'}"
            aria-label="یادآوری سررسید گذشته"
            data-action="toggle-setting"
            data-field="overdue_reminder"
          ></button>
        </div>
      </div>
    </section>`;
}

function pinInput(id: string, name: string, label: string, autocomplete = 'off'): string {
  return `
    <div class="field">
      <label class="label" for="${id}">${esc(label)}</label>
      <input
        class="input mono"
        id="${id}"
        name="${name}"
        type="password"
        inputmode="numeric"
        autocomplete="${autocomplete}"
        dir="ltr"
        placeholder="••••"
      />
    </div>`;
}

function pinCard(user: User): string {
  if (user.pin_enabled) {
    return `
      <section class="card stack" aria-label="قفل حریم خصوصی">
        <div class="section-head" style="margin-bottom:0">
          <div>
            <div class="section-title">قفل حریم خصوصی (PIN)</div>
            <div class="section-sub">رمز فعال است؛ هنگام ورود و بازگشت به برنامه قفل می‌شود</div>
          </div>
          <span class="badge badge--success">فعال</span>
        </div>
        <p class="hint">رمز ۴ تا ۸ رقمی است و فقط برای قفل نمایشی این دستگاه استفاده می‌شود. برای امنیت بیشتر، رمز عبور یا کد یک‌بارمصرف تلگرام را اینجا وارد نکنید.</p>
        <form data-form="pin-set" novalidate>
          ${pinInput('pin-change-current', 'current_pin', 'رمز فعلی', 'current-password')}
          ${pinInput('pin-change-new', 'pin', 'رمز جدید', 'new-password')}
          ${pinInput('pin-change-confirm', 'pin_confirm', 'تکرار رمز جدید', 'new-password')}
          <p class="error-text hidden" data-error role="alert"></p>
          <button type="submit" class="btn btn-primary btn-sm">تغییر رمز</button>
        </form>
        <div class="divider" style="margin:0"></div>
        <form data-form="pin-remove" novalidate>
          ${pinInput('pin-remove-current', 'current_pin', 'رمز فعلی برای حذف قفل', 'current-password')}
          <p class="error-text hidden" data-error role="alert"></p>
          <button type="submit" class="btn btn-danger btn-sm">${icon('lock')} حذف رمز</button>
        </form>
      </section>`;
  }

  return `
    <section class="card stack" aria-label="قفل حریم خصوصی">
      <div class="section-head" style="margin-bottom:0">
        <div>
          <div class="section-title">قفل حریم خصوصی (PIN)</div>
          <div class="section-sub">با یک رمز ۴ تا ۸ رقمی، برنامه را قفل کنید</div>
        </div>
        <span class="badge">غیرفعال</span>
      </div>
      <p class="hint">وقتی این قفل فعال باشد، با باز کردن دوباره برنامه یا برگشت به آن، صفحه قفل نمایش داده می‌شود. این قفل نمایشی است و جایگزین ورود امن نمی‌شود.</p>
      <form data-form="pin-set" novalidate>
        ${pinInput('pin-set-new', 'pin', 'رمز جدید', 'new-password')}
        ${pinInput('pin-set-confirm', 'pin_confirm', 'تکرار رمز جدید', 'new-password')}
        <p class="error-text hidden" data-error role="alert"></p>
        <button type="submit" class="btn btn-primary btn-sm">${icon('lock')} تنظیم رمز</button>
      </form>
    </section>`;
}

function linksCard(user: User): string {
  const origin = window.location.origin;
  const icsUrl = user.ics_token ? `${origin}/ics/${user.ics_token}` : '';
  const loginUrl = user.login_token ? `${origin}/u/${user.login_token}` : '';

  return `
    <section class="card stack" aria-label="لینک‌های اشتراک">
      <div class="section-head" style="margin-bottom:0">
        <div>
          <div class="section-title">لینک‌های اتصال</div>
          <div class="section-sub">فید تقویم و ورود دائمی</div>
        </div>
      </div>

      <div class="field" style="margin-bottom:0">
        <label class="label" for="ics-url">لینک فید تقویم (ICS)</label>
        <div class="link-box">
          <input class="input mono" id="ics-url" dir="ltr" readonly value="${esc(icsUrl)}" aria-label="لینک فید تقویم" />
          <button type="button" class="btn btn-sm" data-action="copy" data-copy="${esc(icsUrl)}"${icsUrl ? '' : ' disabled'}>
            ${icon('copy')} کپی
          </button>
        </div>
        <span class="hint">این لینک را در تقویم گوگل یا اپلیکیشن تقویم خود اضافه کنید تا سررسیدها نمایش داده شوند.</span>
        <div class="row" style="margin-top:8px">
          <button type="button" class="btn btn-sm" data-action="regenerate-ics">
            ${icon('refresh')} ساخت لینک جدید
          </button>
        </div>
        <span class="hint">با ساخت لینک جدید، لینک قبلی فید تقویم از کار می‌افتد.</span>
      </div>

      <div class="divider" style="margin:0"></div>

      <div class="field" style="margin-bottom:0">
        <label class="label" for="login-url">لینک ورود دائمی</label>
        ${
          loginUrl
            ? `<div class="link-box">
                <input class="input mono" id="login-url" dir="ltr" readonly value="${esc(loginUrl)}" aria-label="لینک ورود دائمی" />
                <button type="button" class="btn btn-sm" data-action="copy" data-copy="${esc(loginUrl)}">
                  ${icon('copy')} کپی
                </button>
              </div>`
            : `<p class="hint">لینک ورود دائمی هنوز ساخته نشده است. با دکمه زیر آن را بسازید یا یک بار از ربات تلگرام وارد شوید.</p>`
        }
        <span class="hint">با باز کردن این لینک در مرورگر، بدون تلگرام هم وارد حساب خود می‌شوید.</span>
        <div class="row" style="margin-top:8px">
          <button type="button" class="btn btn-sm" data-action="regenerate-login">
            ${icon('refresh')} ${loginUrl ? 'ساخت لینک ورود جدید' : 'ساخت لینک ورود'}
          </button>
        </div>
        <span class="hint">با ساخت لینک جدید، لینک ورود قبلی نامعتبر می‌شود.</span>
      </div>
    </section>`;
}

function backupCard(): string {
  return `
    <section class="card stack" aria-label="پشتیبان‌گیری">
      <div class="section-head" style="margin-bottom:0">
        <div>
          <div class="section-title">پشتیبان‌گیری و بازیابی</div>
          <div class="section-sub">فایل JSON از طرح‌ها و اقساط</div>
        </div>
      </div>
      <p class="hint">از داده‌های خود یک فایل پشتیبان بگیرید یا فایل پشتیبان قبلی را بازیابی کنید.</p>
      <div class="row" style="flex-wrap:wrap">
        <button type="button" class="btn btn-primary btn-sm" data-action="export-backup">
          ${icon('download')} دانلود پشتیبان
        </button>
        <button type="button" class="btn btn-sm" data-action="import-backup">
          ${icon('upload')} بازیابی از فایل
        </button>
        <input type="file" id="backup-file" accept=".json,application/json" class="hidden" aria-hidden="true" tabindex="-1" />
      </div>
      <p class="hint">بازیابی افزایشی است؛ طرح‌های فعلی حذف نمی‌شوند و طرح‌های فایل پشتیبان به فهرست شما اضافه می‌شوند.</p>
    </section>`;
}

function sessionCard(): string {
  return `
    <section class="card stack" aria-label="نشست">
      <div class="section-head" style="margin-bottom:0">
        <div>
          <div class="section-title">نشست فعلی</div>
          <div class="section-sub">خروج امن از حساب در این دستگاه</div>
        </div>
      </div>
      <p class="hint">با خروج، نشست فعلی در سرور لغو می‌شود و برای ورود دوباره باید از ربات تلگرام یا لینک ورود استفاده کنید.</p>
      <div class="row">
        <button type="button" class="btn btn-danger btn-sm" data-action="logout">
          ${icon('logout')} خروج از حساب
        </button>
      </div>
    </section>`;
}

export function settingsView(): string {
  const user = state.user;
  if (!user) return '';
  return `
    <div class="main">
      ${themeCard(user)}
      ${profileCard(user)}
      ${remindersCard(user)}
      ${pinCard(user)}
      ${linksCard(user)}
      ${backupCard()}
      ${sessionCard()}
    </div>`;
}
