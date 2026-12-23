/**
 * Ghestam web / Telegram Mini App entry point.
 * Pure state -> HTML rendering with delegated event handlers.
 */
import '@fontsource-variable/vazirmatn';
import './styles.css';
import type { CreatePlanInput, UpdatePlanInput, UpdateSettingsInput } from './api';
import { api, ApiError, onUnauthorized } from './api';
import { PROVIDER_TEMPLATES } from '../shared/persian';
import type { ColorMode, ThemeId } from '../shared/types';
import { esc, fieldValue, setError } from './dom';
import { faNum, parseAmount, parseCount, todayIso } from './format';
import { icon, type IconName } from './icons';
import { bindJalaliFields, readJalaliField } from './jalali-field';
import { applyTheme, isBlurred, savedMode, savedPalette, setBlurred } from './prefs';
import { onRender, render, setState, state, toast } from './store';
import { haptic, initTelegram } from './telegram';
import { dashboardView } from './views/dashboard';
import { planSheetHtml, syncPlanTypeBlocks } from './views/plan-sheet';
import { plansView } from './views/plans';
import { parseRemindDays, settingsView } from './views/settings';

const root = document.getElementById('app');
let lockError = '';

function toastHtml(): string {
  if (!state.toast) return '';
  const kind = state.toast.kind;
  return `<div class="toast-wrap"><div class="toast${kind === 'error' ? ' is-error' : ''}">${icon(
    kind === 'error' ? 'alert' : 'check',
  )}<span>${esc(state.toast.text)}</span></div></div>`;
}

function loadingHtml(): string {
  return `<div class="boot-screen"><div class="boot-mark">قسطم</div><div class="boot-spinner" aria-hidden="true"></div></div>`;
}

function loginHtml(): string {
  return `<div class="centered">
    <div class="auth-card">
      <div class="auth-mark">${icon('lock')}</div>
      <div class="auth-title">ورود به قسطم</div>
      <div class="auth-text">برای استفاده از نسخه وب، از ربات تلگرام قسطم وارد شوید و دستور <strong>/link</strong> را بفرستید.</div>
      <ol class="steps">
        <li>ربات <strong>@ghestmbot</strong> را در تلگرام باز کنید.</li>
        <li>دستور <strong>/link</strong> را ارسال کنید.</li>
        <li>روی لینک دریافتی بزنید تا وارد شوید.</li>
      </ol>
      <div class="auth-actions">
        <a class="btn btn-primary btn-block" href="https://t.me/ghestmbot" target="_blank" rel="noopener">${icon('external')} باز کردن ربات در تلگرام</a>
        <button type="button" class="btn btn-ghost btn-block" data-action="retry-boot">تلاش دوباره</button>
      </div>
    </div>
  </div>`;
}

function errorHtml(): string {
  return `<div class="centered">
    <div class="auth-card">
      <div class="auth-mark">${icon('alert')}</div>
      <div class="auth-title">مشکلی پیش آمد</div>
      <div class="auth-text">${esc(state.screenError || 'ارتباط با سرور برقرار نشد.')}</div>
      <div class="auth-actions">
        <button type="button" class="btn btn-primary btn-block" data-action="retry-boot">${icon('refresh')} تلاش دوباره</button>
      </div>
    </div>
  </div>`;
}

function lockHtml(): string {
  return `<div class="lock-screen">
    <form class="lock-card" data-form="unlock" novalidate>
      <div class="lock-icon">${icon('lock')}</div>
      <div class="lock-title">برنامه قفل است</div>
      <div class="lock-text">${lockError ? esc(lockError) : 'برای مشاهده اقساط، PIN خود را وارد کنید.'}</div>
      <input class="pin-input mono" name="pin" type="password" inputmode="numeric" maxlength="8" autocomplete="off" aria-label="رمز" required />
      <p class="error-text${lockError ? '' : ' hidden'}" data-error style="margin-top:8px">${esc(lockError)}</p>
      <button type="submit" class="btn btn-primary btn-block" style="margin-top:14px">باز کردن قفل</button>
    </form>
  </div>`;
}

function tabButton(id: 'dashboard' | 'plans' | 'settings', label: string, iconName: IconName): string {
  const active = state.tab === id;
  return `<button type="button" class="tab${active ? ' is-active' : ''}" data-action="tab" data-tab="${id}" aria-current="${
    active ? 'page' : 'false'
  }">${icon(iconName)}<span>${label}</span></button>`;
}

function appShellHtml(): string {
  const user = state.user;
  if (!user) return loginHtml();
  const blurred = isBlurred();
  return `<div class="shell">
    <header class="topbar">
      <div class="topbar-inner">
        <div class="brand">
          <div class="brand-mark">ق</div>
          <div class="brand-text">
            <div class="brand-title">قسطم</div>
            <div class="brand-sub">${esc(user.name || 'مدیریت اقساط')}</div>
          </div>
        </div>
        <div class="topbar-actions">
          <button
            type="button"
            class="icon-btn ${blurred ? 'icon-btn--plain' : ''}"
            data-action="toggle-blur"
            aria-pressed="${blurred ? 'true' : 'false'}"
            aria-label="${blurred ? 'نمایش مبالغ' : 'مخفی کردن مبالغ'}"
            title="${blurred ? 'نمایش مبالغ' : 'مخفی کردن مبالغ (Quick Blur)'}"
          >${icon(blurred ? 'eyeOff' : 'eye')}</button>
          ${
            user.pin_enabled
              ? `<button type="button" class="icon-btn icon-btn--plain" data-action="lock-now" aria-label="قفل کردن برنامه" title="قفل کردن برنامه">${icon('lock')}</button>`
              : ''
          }
        </div>
      </div>
    </header>
    ${state.tab === 'dashboard' ? dashboardView() : state.tab === 'plans' ? plansView() : settingsView()}
    <nav class="tabbar" aria-label="ناوبری اصلی">
      <div class="tabbar-inner">
        ${tabButton('dashboard', 'خانه', 'home')}
        ${tabButton('plans', 'اقساط', 'list')}
        ${tabButton('settings', 'تنظیمات', 'settings')}
      </div>
    </nav>
  </div>
  ${planSheetHtml()}
  ${toastHtml()}`;
}

function draw(): void {
  if (!root) return;
  if (state.screen === 'loading') {
    root.innerHTML = loadingHtml();
    return;
  }
  if (state.screen === 'login') {
    root.innerHTML = loginHtml();
    return;
  }
  if (state.screen === 'error') {
    root.innerHTML = errorHtml();
    return;
  }
  if (state.user && state.locked && state.user.pin_enabled) {
    root.innerHTML = lockHtml();
    const input = root.querySelector<HTMLInputElement>('.pin-input');
    input?.focus();
    return;
  }
  root.innerHTML = appShellHtml();
}

function applyThemeFromUser(): void {
  if (!state.user) return;
  applyTheme(state.user.theme, state.user.color_mode);
}

function handleError(err: unknown): void {
  const message = err instanceof Error && err.message ? err.message : 'خطای ناشناخته';
  haptic('error');
  toast(message, 'error');
}

function applyPayload(payload: { plans: typeof state.plans; installments: typeof state.installments }): void {
  setState({ plans: payload.plans, installments: payload.installments });
}

async function copyText(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    /* fall back below */
  }
  try {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand('copy');
    ta.remove();
    return ok;
  } catch {
    return false;
  }
}

async function boot(): Promise<void> {
  lockError = '';
  setState({ screen: 'loading', screenError: '' });
  try {
    const me = await api.me();
    applyTheme(me.user.theme, me.user.color_mode);
    const data = await api.plans();
    setState({
      user: me.user,
      plans: data.plans,
      installments: data.installments,
      screen: 'app',
      screenError: '',
      locked: me.user.pin_enabled,
    });
  } catch (err) {
    if (err instanceof ApiError && err.status === 401) {
      setState({ screen: 'login', screenError: '', user: null, locked: false });
      return;
    }
    setState({
      screen: 'error',
      screenError: err instanceof Error ? err.message : 'ارتباط با سرور برقرار نشد.',
    });
  }
}

function closeSheet(): void {
  setState({ sheet: null });
}

function readPlanType(form: HTMLFormElement): 'installment' | 'check' | 'single' {
  const value = fieldValue(form, 'plan_type');
  return value === 'check' || value === 'single' ? value : 'installment';
}

function readScopedField(form: HTMLFormElement, block: string, name: string): string {
  const el = form.querySelector<HTMLInputElement | HTMLTextAreaElement>(
    `[data-type-block="${block}"] [name="${name}"]`,
  );
  return el ? el.value.trim() : '';
}

async function handlePlanCreate(form: HTMLFormElement): Promise<void> {
  const title = fieldValue(form, 'title');
  if (!title) {
    setError(form, 'عنوان طرح الزامی است.');
    return;
  }
  const planType = readPlanType(form);
  const provider = fieldValue(form, 'provider') || 'other';
  const firstDue = readJalaliField(form, 'first_due_date') || todayIso();
  const amount = parseAmount(fieldValue(form, 'default_amount'));
  if (amount === null) {
    setError(form, 'مبلغ معتبر وارد کنید.');
    return;
  }
  const input: CreatePlanInput = {
    title,
    provider,
    plan_type: planType,
    first_due_date: firstDue,
    default_amount: amount,
    note: fieldValue(form, 'note'),
    payment_info: fieldValue(form, 'payment_info'),
  };

  if (planType === 'installment') {
    const count = parseCount(fieldValue(form, 'installment_count'));
    if (count === null || count < 1 || count > 120) {
      setError(form, 'تعداد اقساط باید بین ۱ تا ۱۲۰ باشد.');
      return;
    }
    const paidCount = parseCount(fieldValue(form, 'paid_count'), 0);
    if (paidCount === null || paidCount < 0 || paidCount >= count) {
      setError(form, 'تعداد پرداخت‌شده باید بین ۰ و کمتر از تعداد کل باشد.');
      return;
    }
    const interval = parseCount(fieldValue(form, 'interval_months'), 1);
    if (interval === null || interval < 1 || interval > 12) {
      setError(form, 'فاصله اقساط باید بین ۱ تا ۱۲ ماه باشد.');
      return;
    }
    input.installment_count = count;
    input.paid_count = paidCount;
    input.interval_months = interval;
  } else if (planType === 'check') {
    input.sayadi_id = readScopedField(form, 'check', 'sayadi_id');
    input.recipient_name = readScopedField(form, 'check', 'recipient_name');
  } else {
    input.recipient_name = readScopedField(form, 'single', 'recipient_name');
  }

  try {
    setError(form, '');
    const res = await api.createPlan(input);
    applyPayload(res);
    haptic('success');
    setState({ sheet: null });
    toast('طرح با موفقیت ثبت شد ✓');
  } catch (err) {
    setError(form, err instanceof Error ? err.message : 'خطا در ثبت طرح.');
    if (err instanceof ApiError && err.status === 401) return;
    haptic('error');
  }
}

async function handlePlanEdit(form: HTMLFormElement): Promise<void> {
  const id = Number(form.dataset.id);
  const title = fieldValue(form, 'title');
  if (!title) {
    setError(form, 'عنوان طرح الزامی است.');
    return;
  }
  const planType = readPlanType(form);
  const input: UpdatePlanInput = {
    title,
    provider: fieldValue(form, 'provider') || 'other',
    plan_type: planType,
    note: fieldValue(form, 'note'),
    sayadi_id: fieldValue(form, 'sayadi_id'),
    recipient_name: fieldValue(form, 'recipient_name'),
    payment_info: fieldValue(form, 'payment_info'),
  };
  try {
    setError(form, '');
    const res = await api.updatePlan(id, input);
    applyPayload(res);
    haptic('success');
    setState({ sheet: null });
    toast('تغییرات ذخیره شد ✓');
  } catch (err) {
    setError(form, err instanceof Error ? err.message : 'خطا در ذخیره تغییرات.');
    if (err instanceof ApiError && err.status === 401) return;
    haptic('error');
  }
}

async function handleInstallmentEdit(form: HTMLFormElement): Promise<void> {
  const id = Number(form.dataset.id);
  const amount = parseAmount(fieldValue(form, 'amount'));
  if (amount === null) {
    setError(form, 'مبلغ باید بیشتر از صفر باشد.');
    return;
  }
  const dueDate = readJalaliField(form, 'due_date');
  if (!dueDate) {
    setError(form, 'سررسید معتبر انتخاب کنید.');
    return;
  }
  try {
    setError(form, '');
    const res = await api.updateInstallment(id, {
      amount,
      due_date: dueDate,
      receipt_note: fieldValue(form, 'receipt_note'),
    });
    applyPayload(res);
    haptic('success');
    setState({ editingInstallmentId: null });
    toast('قسط به‌روزرسانی شد ✓');
  } catch (err) {
    setError(form, err instanceof Error ? err.message : 'خطا در ویرایش قسط.');
    if (err instanceof ApiError && err.status === 401) return;
    haptic('error');
  }
}

async function handleSettingsProfile(form: HTMLFormElement): Promise<void> {
  const name = fieldValue(form, 'name');
  const incomeRaw = fieldValue(form, 'monthly_income');
  let income: number | null = null;
  if (incomeRaw !== '') {
    income = parseAmount(incomeRaw);
    if (income === null) {
      setError(form, 'درآمد ماهانه معتبر نیست.');
      return;
    }
  }
  const remindDays = parseRemindDays(fieldValue(form, 'remind_days'));
  if (remindDays === null) {
    setError(form, 'روزهای یادآوری باید اعداد بین ۰ تا ۳۰ باشند.');
    return;
  }
  const remindHour = parseCount(fieldValue(form, 'remind_hour'), 9) ?? 9;
  const input: UpdateSettingsInput = {
    monthly_income: income,
    remind_days: remindDays,
    remind_hour: remindHour,
  };
  if (name) input.name = name;
  try {
    setError(form, '');
    const res = await api.updateSettings(input);
    haptic('success');
    setState({ user: res.user });
    toast('تنظیمات ذخیره شد ✓');
  } catch (err) {
    setError(form, err instanceof Error ? err.message : 'خطا در ذخیره تنظیمات.');
    if (err instanceof ApiError && err.status === 401) return;
    haptic('error');
  }
}

async function handlePinSet(form: HTMLFormElement): Promise<void> {
  const pin = fieldValue(form, 'pin');
  try {
    setError(form, '');
    const res = await api.setPin(pin);
    haptic('success');
    if (state.user) state.user = { ...state.user, pin_enabled: res.pin_enabled };
    render();
    toast('قفل PIN فعال شد ✓');
  } catch (err) {
    setError(form, err instanceof Error ? err.message : 'خطا در تعیین PIN.');
    if (err instanceof ApiError && err.status === 401) return;
    haptic('error');
  }
}

async function handlePinChange(form: HTMLFormElement): Promise<void> {
  const current = fieldValue(form, 'current_pin');
  const pin = fieldValue(form, 'pin');
  try {
    setError(form, '');
    const res = await api.setPin(pin, current);
    haptic('success');
    if (state.user) state.user = { ...state.user, pin_enabled: res.pin_enabled };
    render();
    toast('رمز تغییر کرد ✓');
  } catch (err) {
    setError(form, err instanceof Error ? err.message : 'خطا در تغییر PIN.');
    if (err instanceof ApiError && err.status === 401) return;
    haptic('error');
  }
}

async function handlePinRemove(form: HTMLFormElement): Promise<void> {
  const current = fieldValue(form, 'current_pin');
  try {
    setError(form, '');
    const res = await api.removePin(current);
    haptic('success');
    if (state.user) state.user = { ...state.user, pin_enabled: res.pin_enabled };
    setState({ user: state.user ? { ...state.user } : null, locked: false });
    toast('قفل PIN حذف شد ✓');
  } catch (err) {
    setError(form, err instanceof Error ? err.message : 'خطا در حذف PIN.');
    if (err instanceof ApiError && err.status === 401) return;
    haptic('error');
  }
}

async function handleUnlock(form: HTMLFormElement): Promise<void> {
  const pin = fieldValue(form, 'pin');
  if (!pin) {
    lockError = 'رمز را وارد کنید.';
    render();
    return;
  }
  try {
    const res = await api.verifyPin(pin);
    if (res.valid) {
      lockError = '';
      haptic('success');
      setState({ locked: false });
    } else {
      lockError = 'رمز اشتباه است. دوباره تلاش کنید.';
      haptic('error');
      render();
    }
  } catch (err) {
    lockError = err instanceof Error ? err.message : 'خطا در بررسی رمز.';
    haptic('error');
    render();
  }
}

async function handleImportBackup(input: HTMLInputElement): Promise<void> {
  const file = input.files?.[0];
  if (!file) return;
  try {
    const text = await file.text();
    const parsed: unknown = JSON.parse(text);
    const res = await api.importBackup(parsed);
    applyPayload(res);
    haptic('success');
    toast(`${faNum(res.importedCount)} طرح از بکاپ اضافه شد ✓`);
  } catch (err) {
    if (err instanceof ApiError && err.status === 401) return;
    toast(
      err instanceof ApiError
        ? err.message
        : 'فایل بکاپ معتبر نیست. لطفاً یک فایل JSON سالم انتخاب کنید.',
      'error',
    );
    haptic('error');
  } finally {
    input.value = '';
  }
}

function bindEvents(): void {
  document.addEventListener('click', (event) => {
    const target = (event.target as HTMLElement | null)?.closest<HTMLElement>('[data-action]');
    if (!target) return;
    const action = target.dataset.action ?? '';

    switch (action) {
      case 'retry-boot':
        haptic('tap');
        void boot();
        break;
      case 'toggle-blur': {
        setBlurred(!isBlurred());
        haptic('tap');
        render();
        break;
      }
      case 'lock-now':
        lockError = '';
        haptic('tap');
        setState({ locked: true });
        break;
      case 'tab': {
        const tab = target.dataset.tab as typeof state.tab;
        if (tab && tab !== state.tab) {
          haptic('tap');
          setState({ tab, sheet: null, editingInstallmentId: null });
          window.scrollTo({ top: 0 });
        }
        break;
      }
      case 'filter-plans':
        setState({ plansFilter: target.dataset.filter === 'archived' ? 'archived' : 'active' });
        break;
      case 'toggle-plan': {
        const id = Number(target.dataset.id);
        setState({ expandedPlanId: state.expandedPlanId === id ? null : id, editingInstallmentId: null });
        break;
      }
      case 'edit-inst': {
        const id = Number(target.dataset.id);
        setState({ editingInstallmentId: state.editingInstallmentId === id ? null : id });
        break;
      }
      case 'close-inst-edit':
        setState({ editingInstallmentId: null });
        break;
      case 'open-create':
        haptic('tap');
        setState({ sheet: { kind: 'create' }, newPlanType: 'installment', editingInstallmentId: null });
        break;
      case 'open-edit': {
        const id = Number(target.dataset.id);
        haptic('tap');
        setState({ sheet: { kind: 'edit', planId: id }, editingInstallmentId: null });
        break;
      }
      case 'close-sheet':
        closeSheet();
        break;
      case 'sheet-backdrop':
        if (event.target === target) closeSheet();
        break;
      case 'copy': {
        const text = target.dataset.copy ?? '';
        void copyText(text).then((ok) => {
          haptic(ok ? 'success' : 'error');
          toast(ok ? 'کپی شد ✓' : 'کپی ناموفق بود.', ok ? 'ok' : 'error');
        });
        break;
      }
      case 'toggle-paid': {
        const id = Number(target.dataset.id);
        const item = state.installments.find((i) => i.id === id);
        if (!item) break;
        const nextPaid = item.paid_at === null;
        void api
          .updateInstallment(id, { paid: nextPaid })
          .then((res) => {
            state.plans = res.plans;
            state.installments = res.installments;
            if (res.planCompleted && res.completedPlanTitle) {
              haptic('success');
              render();
              toast(`🎉 طرح «${res.completedPlanTitle}» کامل تسویه شد!`);
            } else {
              haptic(nextPaid ? 'success' : 'tap');
              render();
              if (nextPaid) toast('پرداخت ثبت شد ✓');
            }
          })
          .catch((err) => {
            if (err instanceof ApiError && err.status === 401) return;
            handleError(err);
          });
        break;
      }
      case 'archive-plan': {
        const id = Number(target.dataset.id);
        const plan = state.plans.find((p) => p.id === id);
        if (!plan) break;
        void api
          .updatePlan(id, { archived: !plan.archived })
          .then((res) => {
            applyPayload(res);
            haptic('success');
            toast(plan.archived ? 'طرح از بایگانی خارج شد' : 'طرح به بایگانی منتقل شد');
          })
          .catch(handleError);
        break;
      }
      case 'delete-plan': {
        const id = Number(target.dataset.id);
        const plan = state.plans.find((p) => p.id === id);
        if (!plan) break;
        if (!window.confirm(`طرح «${plan.title}» و همه اقساط آن حذف شود؟ این کار قابل بازگشت نیست.`)) break;
        void api
          .deletePlan(id)
          .then((res) => {
            applyPayload({ plans: res.plans, installments: res.installments });
            if (state.expandedPlanId === id) state.expandedPlanId = null;
            haptic('success');
            render();
            toast('طرح حذف شد');
          })
          .catch(handleError);
        break;
      }
      case 'toggle-setting': {
        const key = target.dataset.key as 'weekly_summary' | 'overdue_reminder';
        const on = target.dataset.on === '1';
        const input: UpdateSettingsInput = key === 'weekly_summary' ? { weekly_summary: !on } : { overdue_reminder: !on };
        void api
          .updateSettings(input)
          .then((res) => {
            haptic('tap');
            setState({ user: res.user });
          })
          .catch(handleError);
        break;
      }
      case 'set-theme': {
        const theme = target.dataset.theme as ThemeId | undefined;
        if (!theme || !state.user || theme === state.user.theme) break;
        void api
          .updateSettings({ theme })
          .then((res) => {
            state.user = res.user;
            applyThemeFromUser();
            haptic('tap');
            render();
          })
          .catch(handleError);
        break;
      }
      case 'set-mode': {
        const mode = target.dataset.mode as ColorMode | undefined;
        if (!mode || !state.user || mode === state.user.color_mode) break;
        void api
          .updateSettings({ color_mode: mode })
          .then((res) => {
            state.user = res.user;
            applyThemeFromUser();
            haptic('tap');
            render();
          })
          .catch(handleError);
        break;
      }
      case 'regen-ics': {
        if (!window.confirm('لینک جدید تقویم ساخته شود؟ لینک قبلی از کار می‌افتد.')) break;
        void api
          .regenerateIcs()
          .then((res) => {
            if (state.user) state.user = { ...state.user, ics_token: res.ics_token };
            haptic('success');
            render();
            toast('لینک تقویم جدید ساخته شد ✓');
          })
          .catch(handleError);
        break;
      }
      case 'regen-login': {
        if (!window.confirm('لینک ورود دائمی جدید ساخته شود؟ لینک‌های ورود قبلی باطل می‌شوند.')) break;
        void api
          .regenerateLoginLink()
          .then((res) => {
            if (state.user) state.user = { ...state.user, login_token: res.login_token };
            haptic('success');
            render();
            toast('لینک ورود جدید ساخته شد ✓');
          })
          .catch(handleError);
        break;
      }
      case 'export-backup': {
        void api
          .exportBackup()
          .then((payload) => {
            const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
            const url = URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            a.download = `ghestam-backup-${todayIso()}.json`;
            document.body.appendChild(a);
            a.click();
            a.remove();
            URL.revokeObjectURL(url);
            haptic('success');
            toast('فایل بکاپ دانلود شد ✓');
          })
          .catch(handleError);
        break;
      }
      case 'logout': {
        if (!window.confirm('از حساب خارج شوید؟')) break;
        void api
          .revoke()
          .catch(() => undefined)
          .then(() => fetch('/auth/logout', { method: 'POST' }).catch(() => undefined))
          .finally(() => {
            haptic('tap');
            setState({
              screen: 'login',
              user: null,
              plans: [],
              installments: [],
              locked: false,
              sheet: null,
              tab: 'dashboard',
            });
          });
        break;
      }
      default:
        break;
    }
  });

  document.addEventListener('submit', (event) => {
    const form = event.target as HTMLFormElement | null;
    const formName = form?.dataset.form;
    if (!form || !formName) return;
    event.preventDefault();
    switch (formName) {
      case 'unlock':
        void handleUnlock(form);
        break;
      case 'plan-create':
        void handlePlanCreate(form);
        break;
      case 'plan-edit':
        void handlePlanEdit(form);
        break;
      case 'installment':
        void handleInstallmentEdit(form);
        break;
      case 'settings-profile':
        void handleSettingsProfile(form);
        break;
      case 'pin-set':
        void handlePinSet(form);
        break;
      case 'pin-change':
        void handlePinChange(form);
        break;
      case 'pin-remove':
        void handlePinRemove(form);
        break;
      default:
        break;
    }
  });

  document.addEventListener('change', (event) => {
    const target = event.target as HTMLElement | null;
    if (!target) return;
    if (target instanceof HTMLInputElement && target.dataset.input === 'import-backup') {
      void handleImportBackup(target);
      return;
    }
    if (target instanceof HTMLSelectElement && target.name === 'plan_type') {
      const form = target.closest<HTMLFormElement>('form');
      if (form) syncPlanTypeBlocks(form);
      return;
    }
    if (target instanceof HTMLSelectElement && target.name === 'provider') {
      const form = target.closest<HTMLFormElement>('form');
      if (!form) return;
      const template = PROVIDER_TEMPLATES[target.value as keyof typeof PROVIDER_TEMPLATES];
      if (!template) return;
      const countEl = form.querySelector<HTMLInputElement>('[name="installment_count"]');
      const amountEl = form.querySelector<HTMLInputElement>('[name="default_amount"]');
      const titleEl = form.querySelector<HTMLInputElement>('[name="title"]');
      if (countEl) countEl.value = String(template.defaultCount);
      if (amountEl && !amountEl.value) amountEl.value = String(template.defaultAmount);
      if (titleEl && !titleEl.value.trim()) titleEl.value = template.defaultTitle;
    }
  });

  document.addEventListener('visibilitychange', () => {
    if (
      document.visibilityState === 'visible' &&
      state.screen === 'app' &&
      state.user?.pin_enabled &&
      !state.locked
    ) {
      lockError = '';
      setState({ locked: true });
    }
  });
}

onUnauthorized(() => {
  setState({ screen: 'login', user: null, plans: [], installments: [], locked: false, sheet: null });
});

onRender(draw);
applyTheme(savedPalette(), savedMode());
bindJalaliFields();
bindEvents();
initTelegram();
void boot();
