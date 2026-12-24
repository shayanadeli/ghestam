/**
 * Ghestam web / Telegram Mini App shell.
 * Bootstraps auth via GET /api/me, loads plans, and wires all delegated UI
 * events (navigation, Quick Blur, PIN lock, plans CRUD, installments, settings).
 */

import '@fontsource-variable/vazirmatn/index.css';
import './styles.css';
import type { ColorMode, PlanType, ThemeId } from '../shared/types';
import { toEnglishDigits } from '../shared/persian';
import {
  ApiError,
  api,
  onUnauthorized,
  type CreatePlanInput,
  type CreatePlanShareInput,
  type UpdatePlanInput,
  type UpdateSettingsInput,
} from './api';
import { esc, fieldValue, setError } from './dom';
import { faNum, parseAmount, parseCount, todayIso } from './format';
import { icon } from './icons';
import { applyTheme, isBlurred, setBlurred } from './prefs';
import { bindJalaliFields, readJalaliField } from './jalali-field';
import { haptic, initTelegram } from './telegram';
import { clearRuntimeCaches, initOfflineBanner, registerServiceWorker } from './pwa';
import {
  defaultSimulatorForm,
  onRender,
  planById,
  canEditInstallment,
  canEditPlan,
  canManageShares,
  canViewMembers,
  render,
  setState,
  state,
  toast,
  type TabId,
} from './store';
import { analyticsView, syncSimulatorForm } from './views/analytics';
import { dashboardView } from './views/dashboard';
import { plansView } from './views/plans';
import { settingsView } from './views/settings';
import { applyPlanTypeVisibility, planSheetView } from './views/plan-sheet';
import { parseSharePercent } from './views/plan-shared';

const THEME_IDS: ThemeId[] = ['navy', 'green', 'teal', 'graphite'];
const MODE_IDS: ColorMode[] = ['auto', 'light', 'dark'];
const PLAN_TYPES: PlanType[] = ['installment', 'check', 'single'];
const INVITE_STORAGE_KEY = 'ghestam.pendingInvite';

function readStoredInvite(): string | null {
  try {
    const value = sessionStorage.getItem(INVITE_STORAGE_KEY);
    const token = value?.trim() ?? '';
    return token || null;
  } catch {
    return null;
  }
}

function clearStoredInvite(): void {
  try {
    sessionStorage.removeItem(INVITE_STORAGE_KEY);
  } catch {
    /* storage unavailable */
  }
}

/** Captures `/share/:token` on load and preserves it in sessionStorage until login. */
function captureInviteRoute(): string | null {
  const match = window.location.pathname.match(/^\/share\/([^/]+)\/?$/);
  if (match) {
    let token = match[1];
    try {
      token = decodeURIComponent(token);
    } catch {
      /* keep raw segment */
    }
    token = token.trim();
    if (token) {
      try {
        sessionStorage.setItem(INVITE_STORAGE_KEY, token);
      } catch {
        /* storage unavailable */
      }
      return token;
    }
  }
  return readStoredInvite();
}

function replaceInviteUrl(): void {
  if (window.location.pathname.startsWith('/share/')) {
    window.history.replaceState(null, '', '/');
  }
}

function closedSheetPatch() {
  return {
    sheet: null,
    shares: [],
    sharesLoading: false,
    sharesError: '',
    shareCreated: null,
  };
}

const TABS: { id: TabId; label: string; icon: 'home' | 'list' | 'chart' | 'settings' }[] = [
  { id: 'dashboard', label: 'خانه', icon: 'home' },
  { id: 'plans', label: 'اقساط', icon: 'list' },
  { id: 'analytics', label: 'تحلیل', icon: 'chart' },
  { id: 'settings', label: 'تنظیمات', icon: 'settings' },
];

function errorMessage(err: unknown): string {
  if (err instanceof ApiError) return err.message;
  if (err instanceof Error && err.message) return err.message;
  return 'خطایی رخ داد. دوباره تلاش کنید.';
}

function normalizeDigits(raw: string): string {
  return toEnglishDigits(raw).trim();
}

function isThemeId(value: string | undefined): value is ThemeId {
  return value !== undefined && (THEME_IDS as string[]).includes(value);
}

function isColorMode(value: string | undefined): value is ColorMode {
  return value !== undefined && (MODE_IDS as string[]).includes(value);
}

function isPlanType(value: string): value is PlanType {
  return (PLAN_TYPES as string[]).includes(value);
}

// ---------------------------------------------------------------------------
// Boot / screens
// ---------------------------------------------------------------------------

async function bootstrap(): Promise<void> {
  const pendingInviteToken = captureInviteRoute();
  setState({
    screen: 'loading',
    screenError: '',
    user: null,
    plans: [],
    installments: [],
    analytics: null,
    analyticsLoading: false,
    analyticsError: '',
    analyticsSelectedMonth: null,
    simulator: defaultSimulatorForm(),
    tab: 'dashboard',
    plansFilter: 'active',
    expandedPlanId: null,
    editingInstallmentId: null,
    editingReceiptId: null,
    sheet: null,
    newPlanType: 'installment',
    locked: false,
    busy: false,
    toast: null,
    shares: [],
    sharesLoading: false,
    sharesError: '',
    shareCreated: null,
    pendingInviteToken,
    inviteBusy: false,
  });

  try {
    const me = await api.me();
    applyTheme(me.user.theme, me.user.color_mode);
    setState({ user: me.user, locked: me.user.pin_enabled });
    if (me.user.pin_enabled) clearRuntimeCaches();
    const data = await api.plans();
    setState({ screen: 'app', plans: data.plans, installments: data.installments });
    if (!state.locked) {
      void refreshAnalytics();
      if (state.pendingInviteToken) void acceptPendingInvite();
    }
  } catch (err) {
    if (err instanceof ApiError && err.status === 401) {
      setState({
        screen: 'login',
        user: null,
        locked: false,
        plans: [],
        installments: [],
        analytics: null,
        analyticsLoading: false,
        analyticsError: '',
        analyticsSelectedMonth: null,
        simulator: defaultSimulatorForm(),
      });
      return;
    }
    setState({ screen: 'error', screenError: errorMessage(err) });
  }
}

function bootView(): string {
  return `
    <div class="boot-screen">
      <div class="boot-mark">قسطم</div>
      <div class="boot-spinner" aria-hidden="true"></div>
    </div>`;
}

function loginView(): string {
  return `
    <div class="centered">
      <div class="auth-card">
        <div class="auth-mark">ق</div>
        <h1 class="auth-title">ورود به قسطم</h1>
        <p class="auth-text">برای دیدن طرح‌ها و اقساط خود، از ربات تلگرام وارد شوید.</p>
        <ol class="steps">
          <li>ربات <strong>@ghestmbot</strong> را در تلگرام باز کنید.</li>
          <li>دستور <code>/start</code> یا <code>/link</code> را بفرستید.</li>
          <li>دکمه «باز کردن قسطم» را بزنید تا مینی‌اپ باز شود.</li>
        </ol>
        <p class="auth-text" style="font-size:11.5px">
          اگر قبلاً وارد شده بودید، ممکن است نشست شما منقضی شده باشد؛ مینی‌اپ را دوباره از ربات باز کنید.
        </p>
        ${
          state.pendingInviteToken
            ? '<p class="auth-text invite-hint">دعوت اشتراک طرح ثبت شد؛ پس از ورود، عضویت شما به‌طور خودکار فعال می‌شود.</p>'
            : ''
        }
        <div class="auth-actions">
          <a class="btn btn-primary" href="https://t.me/ghestmbot" target="_blank" rel="noopener noreferrer">
            ${icon('external')} باز کردن ربات در تلگرام
          </a>
          <button type="button" class="btn btn-ghost" data-action="retry-boot">
            ${icon('refresh')} تلاش دوباره
          </button>
        </div>
      </div>
    </div>`;
}

function errorView(): string {
  return `
    <div class="centered">
      <div class="auth-card">
        <div class="auth-mark">ق</div>
        <h1 class="auth-title">مشکلی پیش آمد</h1>
        <p class="auth-text">${esc(state.screenError || 'ارتباط با سرور برقرار نشد.')}</p>
        <div class="auth-actions">
          <button type="button" class="btn btn-primary" data-action="retry-boot">
            ${icon('refresh')} تلاش دوباره
          </button>
        </div>
      </div>
    </div>`;
}

function lockView(): string {
  return `
    <div class="lock-screen" role="dialog" aria-modal="true" aria-labelledby="lock-title">
      <form class="lock-card" data-form="lock" novalidate>
        <div class="lock-icon">${icon('lock')}</div>
        <h1 class="lock-title" id="lock-title">قسطم قفل است</h1>
        <p class="lock-text">برای دیدن اطلاعات، رمز ۴ تا ۸ رقمی خود را وارد کنید.</p>
        <input
          class="pin-input"
          name="pin"
          type="password"
          inputmode="numeric"
          autocomplete="off"
          dir="ltr"
          aria-label="رمز قفل"
          placeholder="••••"
        />
        <p class="error-text hidden" data-error role="alert" style="margin-top:8px"></p>
        <button type="submit" class="btn btn-primary btn-block" style="margin-top:14px">
          ${icon('lock')} باز کردن قفل
        </button>
        <p class="tiny" style="margin-top:12px">این قفل حریم خصوصی فقط روی همین دستگاه فعال است.</p>
      </form>
    </div>`;
}

// ---------------------------------------------------------------------------
// App shell
// ---------------------------------------------------------------------------

function topbarView(): string {
  const blurred = isBlurred();
  const name = state.user?.name?.trim() || 'دوست عزیز';
  const blurLabel = blurred ? 'نمایش مبالغ' : 'پنهان‌کردن مبالغ';
  return `
    <header class="topbar">
      <div class="topbar-inner">
        <div class="brand">
          <div class="brand-mark">ق</div>
          <div class="brand-text">
            <div class="brand-title">قسطم</div>
            <div class="brand-sub">سلام، ${esc(name)}</div>
          </div>
        </div>
        <div class="topbar-actions">
          <button
            type="button"
            class="icon-btn${blurred ? ' is-on' : ''}"
            data-action="toggle-blur"
            aria-pressed="${blurred ? 'true' : 'false'}"
            aria-label="${blurLabel}"
            title="${blurLabel}"
          >${icon(blurred ? 'eyeOff' : 'eye')}</button>
          ${
            state.user?.pin_enabled
              ? `<button
                  type="button"
                  class="icon-btn"
                  data-action="lock"
                  aria-label="قفل کردن برنامه"
                  title="قفل کردن برنامه"
                >${icon('lock')}</button>`
              : ''
          }
        </div>
      </div>
    </header>`;
}

function tabbarView(): string {
  return `
    <nav class="tabbar" aria-label="ناوبری اصلی">
      <div class="tabbar-inner">
        ${TABS.map(
          (tab) => `
            <button
              type="button"
              class="tab${state.tab === tab.id ? ' is-active' : ''}"
              data-action="tab"
              data-tab="${tab.id}"
              aria-current="${state.tab === tab.id ? 'page' : 'false'}"
            >
              ${icon(tab.icon)}
              <span>${tab.label}</span>
            </button>`,
        ).join('')}
      </div>
    </nav>`;
}

function toastView(): string {
  if (!state.toast) return '';
  const isError = state.toast.kind === 'error';
  return `
    <div class="toast-wrap" aria-live="polite">
      <div class="toast${isError ? ' is-error' : ''}" role="status">
        ${icon(isError ? 'alert' : 'check')}
        <span>${esc(state.toast.text)}</span>
      </div>
    </div>`;
}

function appView(): string {
  const content =
    state.tab === 'dashboard'
      ? dashboardView()
      : state.tab === 'plans'
        ? plansView()
        : state.tab === 'analytics'
          ? analyticsView()
          : settingsView();
  return `
    <div class="shell">
      ${topbarView()}
      ${state.busy ? '<div class="busy-line" aria-hidden="true"></div>' : ''}
      ${
        state.inviteBusy
          ? `<div class="invite-banner" role="status">${icon('link')} <span>در حال پذیرش دعوت اشتراک…</span></div>`
          : ''
      }
      ${content}
      ${tabbarView()}
      ${planSheetView()}
      ${toastView()}
    </div>`;
}

function renderApp(): void {
  const root = document.getElementById('app');
  if (!root) return;

  if (state.screen === 'loading') {
    root.innerHTML = bootView();
    return;
  }
  if (state.screen === 'login') {
    root.innerHTML = loginView();
    return;
  }
  if (state.screen === 'error') {
    root.innerHTML = errorView();
    return;
  }
  if (state.locked && state.user?.pin_enabled) {
    root.innerHTML = lockView();
    const input = root.querySelector<HTMLInputElement>('.pin-input');
    if (input && document.activeElement !== input) input.focus();
    return;
  }
  root.innerHTML = appView();
}

// ---------------------------------------------------------------------------
// PIN re-lock on focus / visibility change
// ---------------------------------------------------------------------------

let filePickerOpen = false;
let suppressLockUntil = 0;

function lockIfNeeded(): void {
  if (filePickerOpen) {
    filePickerOpen = false;
    suppressLockUntil = Date.now() + 800;
    return;
  }
  if (Date.now() < suppressLockUntil) return;
  if (state.screen !== 'app' || !state.user?.pin_enabled || state.locked) return;
  clearRuntimeCaches();
  setState(lockedStatePatch());
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

async function copyText(text: string): Promise<boolean> {
  if (!text) return false;
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    /* fall through to the legacy path */
  }
  try {
    const area = document.createElement('textarea');
    area.value = text;
    area.setAttribute('readonly', '');
    area.style.position = 'fixed';
    area.style.top = '-1000px';
    area.style.opacity = '0';
    document.body.appendChild(area);
    area.select();
    area.setSelectionRange(0, text.length);
    const ok = document.execCommand('copy');
    area.remove();
    return ok;
  } catch {
    return false;
  }
}

function setFormBusy(form: HTMLFormElement, busy: boolean): void {
  form.querySelectorAll<HTMLButtonElement>('button[type="submit"]').forEach((button) => {
    button.disabled = busy;
    button.setAttribute('aria-busy', busy ? 'true' : 'false');
  });
}

async function runAction(task: () => Promise<void>): Promise<void> {
  if (state.busy) return;
  setState({ busy: true });
  try {
    await task();
  } catch (err) {
    if (err instanceof ApiError && err.status === 401) return;
    haptic('error');
    toast(errorMessage(err), 'error');
  } finally {
    setState({ busy: false });
  }
}

let analyticsRequestSeq = 0;

async function refreshAnalytics(): Promise<void> {
  if (!state.user || state.screen !== 'app' || state.locked) return;
  const seq = ++analyticsRequestSeq;
  setState({ analyticsLoading: true, analyticsError: '' });
  try {
    const data = await api.getAnalytics();
    if (seq !== analyticsRequestSeq) return;
    setState({ analytics: data, analyticsLoading: false, analyticsError: '' });
  } catch (err) {
    if (seq !== analyticsRequestSeq) return;
    if (err instanceof ApiError && err.status === 401) return;
    setState({ analyticsLoading: false, analyticsError: errorMessage(err) });
  }
}

let inviteAttemptToken: string | null = null;

async function acceptPendingInvite(): Promise<void> {
  const token = state.pendingInviteToken;
  if (!token || state.screen !== 'app' || state.locked || state.inviteBusy) return;
  if (inviteAttemptToken === token) return;
  inviteAttemptToken = token;
  setState({ inviteBusy: true });
  try {
    const res = await api.acceptPlanShare(token);
    clearStoredInvite();
    replaceInviteUrl();
    inviteAttemptToken = null;
    setState({ pendingInviteToken: null });
    const planTitle = res.plan?.title ? `«${res.plan.title}»` : 'طرح';
    const role =
      res.plan?.access_role === 'editor'
        ? 'ویرایشگر'
        : res.plan?.access_role === 'viewer'
          ? 'مشاهده‌گر'
          : '';
    const successMessage = res.already_member
      ? `شما از قبل عضو ${planTitle} هستید.`
      : `به ${planTitle}${role ? ` با نقش ${role}` : ''} اضافه شدید.`;
    try {
      const data = await api.plans();
      setState({
        inviteBusy: false,
        plans: data.plans,
        installments: data.installments,
      });
      void refreshAnalytics();
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) throw err;
      setState({ inviteBusy: false });
    }
    haptic('success');
    toast(successMessage);
  } catch (err) {
    if (err instanceof ApiError && err.status === 401) {
      inviteAttemptToken = null;
      setState({ inviteBusy: false });
      return;
    }
    if (err instanceof ApiError && (err.status === 404 || err.status === 409)) {
      clearStoredInvite();
      replaceInviteUrl();
      inviteAttemptToken = null;
      setState({ pendingInviteToken: null, inviteBusy: false });
      haptic('error');
      toast(
        err.status === 404
          ? 'لینک دعوت نامعتبر یا منقضی است.'
          : 'قبلاً عضو این طرح هستید یا مالک طرح هستید.',
        'error',
      );
      return;
    }
    setState({ inviteBusy: false });
    haptic('error');
    toast(errorMessage(err), 'error');
  }
}

async function loadShares(planId: number): Promise<void> {
  if (state.sheet?.kind !== 'share' || state.sheet.planId !== planId) return;
  setState({ sharesLoading: true, sharesError: '' });
  try {
    const res = await api.getPlanShares(planId);
    if (state.sheet?.kind !== 'share' || state.sheet.planId !== planId) return;
    setState({ shares: res.shares, sharesLoading: false, sharesError: '' });
  } catch (err) {
    if (err instanceof ApiError && err.status === 401) return;
    if (state.sheet?.kind !== 'share' || state.sheet.planId !== planId) return;
    setState({ sharesLoading: false, sharesError: errorMessage(err) });
  }
}

function lockedStatePatch() {
  analyticsRequestSeq++;
  return {
    locked: true,
    sheet: null,
    editingInstallmentId: null,
    editingReceiptId: null,
    shares: [],
    sharesLoading: false,
    sharesError: '',
    shareCreated: null,
    analytics: null,
    analyticsLoading: false,
    analyticsError: '',
    analyticsSelectedMonth: null,
    simulator: defaultSimulatorForm(),
  };
}

function signedOutPatch() {
  analyticsRequestSeq++;
  return {
    screen: 'login' as const,
    user: null,
    plans: [],
    installments: [],
    analytics: null,
    analyticsLoading: false,
    analyticsError: '',
    analyticsSelectedMonth: null,
    simulator: defaultSimulatorForm(),
    sheet: null,
    shares: [],
    sharesLoading: false,
    sharesError: '',
    shareCreated: null,
    inviteBusy: false,
    locked: false,
    busy: false,
    expandedPlanId: null,
    editingInstallmentId: null,
    editingReceiptId: null,
    toast: null,
  };
}

// ---------------------------------------------------------------------------
// Theme / mode
// ---------------------------------------------------------------------------

async function changeTheme(next: ThemeId): Promise<void> {
  const user = state.user;
  if (!user || user.theme === next) return;
  const previous = user.theme;
  applyTheme(next, user.color_mode);
  setState({ user: { ...user, theme: next } });
  try {
    const res = await api.updateSettings({ theme: next });
    setState({ user: res.user });
    haptic('success');
  } catch (err) {
    if (err instanceof ApiError && err.status === 401) return;
    applyTheme(previous, user.color_mode);
    setState({ user });
    haptic('error');
    toast(errorMessage(err), 'error');
  }
}

async function changeMode(next: ColorMode): Promise<void> {
  const user = state.user;
  if (!user || user.color_mode === next) return;
  const previous = user.color_mode;
  applyTheme(user.theme, next);
  setState({ user: { ...user, color_mode: next } });
  try {
    const res = await api.updateSettings({ color_mode: next });
    setState({ user: res.user });
    haptic('success');
  } catch (err) {
    if (err instanceof ApiError && err.status === 401) return;
    applyTheme(user.theme, previous);
    setState({ user });
    haptic('error');
    toast(errorMessage(err), 'error');
  }
}

// ---------------------------------------------------------------------------
// Provider template autofill (create sheet only)
// ---------------------------------------------------------------------------

function numericValue(raw: string): string {
  return toEnglishDigits(raw).replace(/[,\s٬،]/g, '');
}

function applyProviderTemplate(select: HTMLSelectElement, form: HTMLFormElement): void {
  if (select.dataset.edit === 'true') return;
  const option = select.selectedOptions[0];
  if (!option) return;
  const previousId = select.dataset.prev ?? '';
  const previous = Array.from(select.options).find((item) => item.value === previousId);

  const fillText = (name: string, previousValue: string, nextValue: string): void => {
    const input = form.querySelector<HTMLInputElement>(`[name="${name}"]`);
    if (!input) return;
    const current = input.value.trim();
    if (current === '' || current === previousValue) input.value = nextValue;
  };
  const fillNumber = (name: string, previousValue: string, nextValue: string): void => {
    const input = form.querySelector<HTMLInputElement>(`[name="${name}"]`);
    if (!input) return;
    const current = input.value.trim();
    if (current === '' || numericValue(current) === previousValue) input.value = faNum(Number(nextValue));
  };
  const fillValue = (name: string, previousValue: string, nextValue: string): void => {
    const input = form.querySelector<HTMLInputElement | HTMLSelectElement>(`[name="${name}"]`);
    if (!input) return;
    if (input.value === previousValue) input.value = nextValue;
  };

  if (previous) {
    fillText('title', previous.dataset.title ?? '', option.dataset.title ?? '');
    fillNumber('default_amount', previous.dataset.amount ?? '', option.dataset.amount ?? '');
    fillNumber('installment_count', previous.dataset.count ?? '', option.dataset.count ?? '');
    fillValue('interval_months', previous.dataset.interval ?? '1', option.dataset.interval ?? '1');
  } else {
    fillText('title', '', option.dataset.title ?? '');
    fillNumber('default_amount', '', option.dataset.amount ?? '');
    fillNumber('installment_count', '', option.dataset.count ?? '');
    fillValue('interval_months', '', option.dataset.interval ?? '1');
  }
  select.dataset.prev = select.value;
}

// ---------------------------------------------------------------------------
// Clicks
// ---------------------------------------------------------------------------

async function handleClick(event: MouseEvent): Promise<void> {
  const target = event.target as HTMLElement | null;
  if (!target) return;

  if (target.classList.contains('sheet-backdrop')) {
    setState(closedSheetPatch());
    return;
  }

  const button = target.closest<HTMLElement>('[data-action]');
  if (!button || button.hasAttribute('disabled')) return;
  const action = button.dataset.action;

  switch (action) {
    case 'tab': {
      const tab = button.dataset.tab;
      if (tab !== 'dashboard' && tab !== 'plans' && tab !== 'analytics' && tab !== 'settings') {
        return;
      }
      haptic('tap');
      setState({
        tab,
        ...closedSheetPatch(),
        editingInstallmentId: null,
        editingReceiptId: null,
      });
      if (tab === 'analytics' && !state.analytics && !state.analyticsLoading) {
        void refreshAnalytics();
      }
      return;
    }

    case 'retry-analytics': {
      haptic('tap');
      void refreshAnalytics();
      return;
    }

    case 'reset-simulator': {
      haptic('tap');
      setState({ simulator: defaultSimulatorForm() });
      return;
    }

    case 'toggle-blur': {
      const next = !isBlurred();
      setBlurred(next);
      render();
      haptic('tap');
      toast(next ? 'مبالغ پنهان شد' : 'مبالغ نمایش داده می‌شود');
      return;
    }

    case 'lock': {
      haptic('tap');
      clearRuntimeCaches();
      setState(lockedStatePatch());
      return;
    }

    case 'logout': {
      const confirmed = window.confirm(
        'از حساب خارج شوید؟ برای ورود دوباره باید از ربات تلگرام یا لینک ورود استفاده کنید.',
      );
      if (!confirmed) return;
      await runAction(async () => {
        try {
          await api.revoke();
        } catch (err) {
          if (err instanceof ApiError && err.status === 401) return;
          throw err;
        }
        clearRuntimeCaches();
        setState(signedOutPatch());
        haptic('success');
      });
      return;
    }

    case 'retry-boot': {
      void bootstrap();
      return;
    }

    case 'filter-plans': {
      const filter = button.dataset.filter;
      if (filter !== 'active' && filter !== 'archived') return;
      setState({ plansFilter: filter, expandedPlanId: null, editingInstallmentId: null, editingReceiptId: null });
      return;
    }

    case 'open-create': {
      haptic('tap');
      setState({
        sheet: { kind: 'create' },
        newPlanType: 'installment',
        editingInstallmentId: null,
        editingReceiptId: null,
        shares: [],
        sharesLoading: false,
        sharesError: '',
        shareCreated: null,
      });
      return;
    }

    case 'open-edit': {
      const id = Number(button.dataset.id);
      const plan = planById(id);
      if (!Number.isFinite(id) || !plan || !canEditPlan(plan)) return;
      haptic('tap');
      setState({
        sheet: { kind: 'edit', planId: id },
        editingInstallmentId: null,
        editingReceiptId: null,
        shares: [],
        sharesLoading: false,
        sharesError: '',
        shareCreated: null,
      });
      return;
    }

    case 'open-share': {
      const id = Number(button.dataset.id);
      const plan = planById(id);
      if (!Number.isFinite(id) || !plan || !canViewMembers(plan)) return;
      haptic('tap');
      setState({
        sheet: { kind: 'share', planId: id },
        editingInstallmentId: null,
        editingReceiptId: null,
        shares: [],
        sharesLoading: true,
        sharesError: '',
        shareCreated: null,
      });
      void loadShares(id);
      return;
    }

    case 'retry-shares': {
      const id = Number(button.dataset.id);
      const plan = planById(id);
      if (!Number.isFinite(id) || !plan || !canViewMembers(plan)) return;
      haptic('tap');
      void loadShares(id);
      return;
    }

    case 'revoke-share': {
      const planId = Number(button.dataset.planId);
      const shareId = Number(button.dataset.id);
      const plan = planById(planId);
      if (!Number.isFinite(planId) || !Number.isFinite(shareId) || !plan || !canManageShares(plan)) {
        return;
      }
      const confirmed = window.confirm(
        'اشتراک این عضو لغو شود؟ دسترسی او به این طرح فوراً قطع می‌شود و لینک دعوتش از کار می‌افتد.',
      );
      if (!confirmed) return;
      await runAction(async () => {
        await api.deletePlanShare(planId, shareId);
        if (state.sheet?.kind === 'share' && state.sheet.planId === planId) {
          setState({
            shares: state.shares.filter((share) => share.id !== shareId),
            shareCreated: state.shareCreated?.id === shareId ? null : state.shareCreated,
          });
        }
        haptic('success');
        toast('اشتراک لغو شد');
      });
      return;
    }

    case 'close-sheet': {
      setState(closedSheetPatch());
      return;
    }

    case 'toggle-plan': {
      const id = Number(button.dataset.id);
      if (!Number.isFinite(id)) return;
      setState({
        expandedPlanId: state.expandedPlanId === id ? null : id,
        editingInstallmentId: null,
        editingReceiptId: null,
      });
      return;
    }

    case 'edit-inst': {
      const id = Number(button.dataset.id);
      if (!Number.isFinite(id) || !canEditInstallment(id)) return;
      setState({
        editingInstallmentId: state.editingInstallmentId === id ? null : id,
        editingReceiptId: null,
      });
      return;
    }

    case 'close-inst-edit': {
      setState({ editingInstallmentId: null });
      return;
    }

    case 'edit-receipt': {
      const id = Number(button.dataset.id);
      if (!Number.isFinite(id) || !canEditInstallment(id)) return;
      setState({
        editingReceiptId: state.editingReceiptId === id ? null : id,
        editingInstallmentId: null,
      });
      return;
    }

    case 'close-receipt-edit': {
      setState({ editingReceiptId: null });
      return;
    }

    case 'toggle-paid': {
      const id = Number(button.dataset.id);
      const item = state.installments.find((entry) => entry.id === id);
      if (!item || !canEditInstallment(id)) return;
      const nextPaid = item.paid_at === null;
      await runAction(async () => {
        const res = await api.updateInstallment(id, { paid: nextPaid });
        setState({ plans: res.plans, installments: res.installments });
        void refreshAnalytics();
        if (nextPaid && res.planCompleted) {
          haptic('success');
          toast(`تبریک! همه اقساط طرح «${res.completedPlanTitle || item.plan_title}» پرداخت شد.`);
        } else {
          haptic('success');
          toast(nextPaid ? 'پرداخت ثبت شد' : 'به پرداخت‌نشده برگردانده شد');
        }
      });
      return;
    }

    case 'archive-plan': {
      const id = Number(button.dataset.id);
      const plan = planById(id);
      if (!plan || !canEditPlan(plan)) return;
      const nextArchived = !plan.archived;
      await runAction(async () => {
        const res = await api.updatePlan(id, { archived: nextArchived });
        setState({
          plans: res.plans,
          installments: res.installments,
          expandedPlanId: nextArchived && state.expandedPlanId === id ? null : state.expandedPlanId,
          editingInstallmentId: nextArchived ? null : state.editingInstallmentId,
          editingReceiptId: nextArchived ? null : state.editingReceiptId,
        });
        void refreshAnalytics();
        haptic('success');
        toast(nextArchived ? 'طرح بایگانی شد' : 'طرح به حالت جاری برگشت');
      });
      return;
    }

    case 'delete-plan': {
      const id = Number(button.dataset.id);
      const plan = planById(id);
      if (!plan || !canManageShares(plan)) return;
      const confirmed = window.confirm(
        `طرح «${plan.title}» و همه اقساط آن برای همیشه حذف شود؟ این کار قابل بازگشت نیست.`,
      );
      if (!confirmed) return;
      await runAction(async () => {
        const res = await api.deletePlan(id);
        setState({
          plans: res.plans,
          installments: res.installments,
          expandedPlanId: state.expandedPlanId === id ? null : state.expandedPlanId,
          editingInstallmentId: null,
          editingReceiptId: null,
          sheet: state.sheet?.kind === 'edit' && state.sheet.planId === id ? null : state.sheet,
          ...(state.sheet?.kind === 'share' && state.sheet.planId === id ? closedSheetPatch() : {}),
        });
        void refreshAnalytics();
        haptic('success');
        toast('طرح حذف شد');
      });
      return;
    }

    case 'copy': {
      const rawCopy = button.dataset.copy ?? '';
      let text = rawCopy;
      if (button.dataset.copyEncoded === 'true') {
        try {
          text = decodeURIComponent(rawCopy);
        } catch {
          text = rawCopy;
        }
      }
      const ok = await copyText(text);
      if (ok) {
        haptic('success');
        toast(button.dataset.copyKind === 'invite' ? 'لینک دعوت کپی شد' : 'متن کپی شد');
      } else {
        haptic('error');
        toast('کپی انجام نشد؛ متن را دستی کپی کنید.', 'error');
      }
      return;
    }

    case 'set-theme': {
      if (isThemeId(button.dataset.theme)) await changeTheme(button.dataset.theme);
      return;
    }

    case 'set-mode': {
      if (isColorMode(button.dataset.mode)) await changeMode(button.dataset.mode);
      return;
    }

    case 'toggle-setting': {
      const field = button.dataset.field;
      const user = state.user;
      if (!user || (field !== 'weekly_summary' && field !== 'overdue_reminder')) return;
      const next = !user[field];
      const payload: UpdateSettingsInput =
        field === 'weekly_summary' ? { weekly_summary: next } : { overdue_reminder: next };
      await runAction(async () => {
        const res = await api.updateSettings(payload);
        setState({ user: res.user });
        haptic('success');
        const label = field === 'weekly_summary' ? 'خلاصه هفتگی' : 'یادآوری سررسید گذشته';
        toast(`${label} ${next ? 'فعال شد' : 'غیرفعال شد'}`);
      });
      return;
    }

    case 'regenerate-ics': {
      const user = state.user;
      if (!user) return;
      await runAction(async () => {
        const res = await api.regenerateIcs();
        setState({ user: { ...user, ics_token: res.ics_token } });
        haptic('success');
        toast('لینک فید تقویم دوباره ساخته شد');
      });
      return;
    }

    case 'regenerate-login': {
      const user = state.user;
      if (!user) return;
      await runAction(async () => {
        const res = await api.regenerateLoginLink();
        setState({ user: { ...user, login_token: res.login_token } });
        haptic('success');
        toast('لینک ورود دائمی دوباره ساخته شد');
      });
      return;
    }

    case 'export-backup': {
      await runAction(async () => {
        const data = await api.exportBackup();
        const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        const anchor = document.createElement('a');
        anchor.href = url;
        anchor.download = `ghestam-backup-${todayIso()}.json`;
        document.body.appendChild(anchor);
        anchor.click();
        anchor.remove();
        window.setTimeout(() => URL.revokeObjectURL(url), 1000);
        haptic('success');
        toast('فایل پشتیبان دانلود شد');
      });
      return;
    }

    case 'import-backup': {
      if (state.busy) return;
      const input = document.getElementById('backup-file') as HTMLInputElement | null;
      if (!input) return;
      filePickerOpen = true;
      suppressLockUntil = Date.now() + 1500;
      input.value = '';
      input.click();
      window.setTimeout(() => {
        filePickerOpen = false;
      }, 60_000);
      return;
    }

    default:
      return;
  }
}

// ---------------------------------------------------------------------------
// Change events
// ---------------------------------------------------------------------------

async function handleBackupFile(input: HTMLInputElement): Promise<void> {
  filePickerOpen = false;
  suppressLockUntil = Date.now() + 600;
  const file = input.files?.[0];
  try {
    if (!file) return;
    let parsed: unknown;
    try {
      parsed = JSON.parse(await file.text()) as unknown;
    } catch {
      haptic('error');
      toast('فایل انتخاب‌شده یک JSON معتبر نیست.', 'error');
      return;
    }
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      haptic('error');
      toast('ساختار فایل پشتیبان معتبر نیست.', 'error');
      return;
    }
    await runAction(async () => {
      const res = await api.importBackup(parsed);
      setState({
        plans: res.plans,
        installments: res.installments,
        expandedPlanId: null,
        editingInstallmentId: null,
        sheet: null,
      });
      void refreshAnalytics();
      haptic('success');
      toast(`${faNum(res.importedCount)} طرح با موفقیت بازیابی شد.`);
    });
  } catch (err) {
    if (!(err instanceof ApiError && err.status === 401)) {
      haptic('error');
      toast(errorMessage(err), 'error');
    }
  } finally {
    input.value = '';
  }
}

function handleChange(event: Event): void {
  const target = event.target as HTMLElement | null;
  if (!target) return;

  if (target instanceof HTMLInputElement && target.id === 'backup-file') {
    void handleBackupFile(target);
    return;
  }

  const simulatorForm = target.closest<HTMLFormElement>('form[data-form="simulator"]');
  if (simulatorForm) {
    syncSimulatorForm(simulatorForm);
    return;
  }

  if (target.matches('[data-plan-type-select]')) {
    const form = target.closest('form');
    if (form) applyPlanTypeVisibility(form);
    return;
  }

  if (target instanceof HTMLSelectElement && target.matches('[data-provider-select]')) {
    const form = target.closest('form');
    if (form) applyProviderTemplate(target, form);
  }
}

function handleInput(event: Event): void {
  const target = event.target as HTMLElement | null;
  if (!target) return;
  const form = target.closest<HTMLFormElement>('form[data-form="simulator"]');
  if (form) syncSimulatorForm(form);
}

// ---------------------------------------------------------------------------
// Form submissions
// ---------------------------------------------------------------------------

async function handleLockSubmit(form: HTMLFormElement): Promise<void> {
  const input = form.querySelector<HTMLInputElement>('[name="pin"]');
  const pin = normalizeDigits(input?.value ?? '');
  setError(form, '');
  if (!/^\d{4,8}$/.test(pin)) {
    haptic('error');
    setError(form, 'رمز باید بین ۴ تا ۸ رقم باشد.');
    input?.focus();
    return;
  }
  if (form.dataset.busy === '1') return;
  form.dataset.busy = '1';
  setFormBusy(form, true);
  try {
    const res = await api.verifyPin(pin);
    if (res.valid) {
      haptic('success');
      setState({ locked: false });
      void refreshAnalytics();
      if (state.pendingInviteToken) void acceptPendingInvite();
    } else {
      haptic('error');
      setError(form, 'رمز اشتباه است. دوباره تلاش کنید.');
      if (input) {
        input.value = '';
        input.focus();
      }
    }
  } catch (err) {
    if (err instanceof ApiError && err.status === 401) return;
    haptic('error');
    setError(form, errorMessage(err));
  } finally {
    delete form.dataset.busy;
    setFormBusy(form, false);
  }
}

async function handlePlanSubmit(form: HTMLFormElement): Promise<void> {
  const isEdit = Boolean(form.dataset.id);
  const planId = isEdit ? Number(form.dataset.id) : 0;
  const fail = (message: string): void => {
    haptic('error');
    setError(form, message);
  };

  setError(form, '');
  const title = fieldValue(form, 'title');
  const provider = fieldValue(form, 'provider') || 'other';
  const typeRaw = fieldValue(form, 'plan_type');
  const note = fieldValue(form, 'note');
  const paymentInfo = fieldValue(form, 'payment_info');
  const sayadiRaw = fieldValue(form, 'sayadi_id');
  const recipientRaw = fieldValue(form, 'recipient_name');

  if (!title) return fail('عنوان طرح را وارد کنید.');
  if (title.length > 120) return fail('عنوان طرح نمی‌تواند بیشتر از ۱۲۰ کاراکتر باشد.');
  if (!isPlanType(typeRaw)) return fail('نوع طرح معتبر نیست.');
  const type: PlanType = typeRaw;
  if (note.length > 500) return fail('یادداشت نمی‌تواند بیشتر از ۵۰۰ کاراکتر باشد.');
  if (paymentInfo.length > 500) return fail('اطلاعات پرداخت نمی‌تواند بیشتر از ۵۰۰ کاراکتر باشد.');
  const sayadiId = type === 'check' ? sayadiRaw : '';
  const recipientName = type === 'check' || type === 'single' ? recipientRaw : '';
  if (sayadiId.length > 32) return fail('شناسه صیادی نمی‌تواند بیشتر از ۳۲ کاراکتر باشد.');
  if (recipientName.length > 120) return fail('نام در وجه نمی‌تواند بیشتر از ۱۲۰ کاراکتر باشد.');

  const common = {
    title,
    provider,
    plan_type: type,
    note,
    sayadi_id: sayadiId,
    recipient_name: recipientName,
    payment_info: paymentInfo,
  };

  if (!isEdit) {
    const firstDue = readJalaliField(form, 'first_due_date');
    if (!firstDue) return fail('تاریخ سررسید را انتخاب کنید.');
    const amount = parseAmount(fieldValue(form, 'default_amount'));
    if (amount === null) return fail('مبلغ را به تومان و به‌صورت عدد صحیح مثبت وارد کنید.');

    const input: CreatePlanInput = {
      ...common,
      first_due_date: firstDue,
      default_amount: amount,
    };

    if (type === 'installment') {
      const count = parseCount(fieldValue(form, 'installment_count'), null);
      if (count === null || count < 1 || count > 120) {
        return fail('تعداد اقساط باید بین ۱ تا ۱۲۰ باشد.');
      }
      const paidCount = parseCount(fieldValue(form, 'paid_count'), 0);
      if (paidCount === null || paidCount < 0 || paidCount >= count) {
        return fail('تعداد اقساط پرداخت‌شده باید بین ۰ و کمتر از کل اقساط باشد.');
      }
      const interval = parseCount(fieldValue(form, 'interval_months'), 1);
      if (interval === null || interval < 1 || interval > 12) {
        return fail('فاصله اقساط باید بین ۱ تا ۱۲ ماه باشد.');
      }
      input.installment_count = count;
      input.paid_count = paidCount;
      input.interval_months = interval;
    }

    if (form.dataset.busy === '1') return;
    form.dataset.busy = '1';
    setFormBusy(form, true);
    try {
      const res = await api.createPlan(input);
      haptic('success');
      setState({
        plans: res.plans,
        installments: res.installments,
        sheet: null,
        plansFilter: 'active',
        expandedPlanId: res.planId,
        editingInstallmentId: null,
      });
      void refreshAnalytics();
      toast('طرح با موفقیت ثبت شد');
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) return;
      fail(errorMessage(err));
    } finally {
      delete form.dataset.busy;
      setFormBusy(form, false);
    }
    return;
  }

  // Edit: PATCH /api/plans/:id only accepts the fields below.
  if (!Number.isFinite(planId) || planId <= 0) return fail('طرح موردنظر پیدا نشد.');
  const editPlan = planById(planId);
  if (!editPlan || !canEditPlan(editPlan)) return fail('دسترسی ویرایش این طرح را ندارید.');
  const input: UpdatePlanInput = { ...common };
  if (form.dataset.busy === '1') return;
  form.dataset.busy = '1';
  setFormBusy(form, true);
  try {
    const res = await api.updatePlan(planId, input);
    haptic('success');
    setState({ plans: res.plans, installments: res.installments, sheet: null });
    void refreshAnalytics();
    toast('تغییرات طرح ذخیره شد');
  } catch (err) {
    if (err instanceof ApiError && err.status === 401) return;
    fail(errorMessage(err));
  } finally {
    delete form.dataset.busy;
    setFormBusy(form, false);
  }
}

async function handleInstallmentSubmit(form: HTMLFormElement): Promise<void> {
  const fail = (message: string): void => {
    haptic('error');
    setError(form, message);
  };
  setError(form, '');
  const id = Number(form.dataset.id);
  if (!Number.isFinite(id)) return fail('قسط موردنظر پیدا نشد.');
  if (!canEditInstallment(id)) return fail('دسترسی ویرایش این قسط را ندارید.');
  const amount = parseAmount(fieldValue(form, 'amount'));
  if (amount === null) return fail('مبلغ قسط باید عددی صحیح و مثبت باشد.');
  const dueDate = readJalaliField(form, 'due_date');
  if (!dueDate) return fail('تاریخ سررسید را انتخاب کنید.');
  const receiptNote = fieldValue(form, 'receipt_note');
  if (receiptNote.length > 500) return fail('یادداشت رسید نمی‌تواند بیشتر از ۵۰۰ کاراکتر باشد.');

  if (form.dataset.busy === '1') return;
  form.dataset.busy = '1';
  setFormBusy(form, true);
  try {
    const res = await api.updateInstallment(id, {
      amount,
      due_date: dueDate,
      receipt_note: receiptNote,
    });
    haptic('success');
    setState({
      plans: res.plans,
      installments: res.installments,
      editingInstallmentId: null,
    });
    void refreshAnalytics();
    toast('قسط به‌روزرسانی شد');
  } catch (err) {
    if (err instanceof ApiError && err.status === 401) return;
    fail(errorMessage(err));
  } finally {
    delete form.dataset.busy;
    setFormBusy(form, false);
  }
}

async function handleReceiptSubmit(form: HTMLFormElement): Promise<void> {
  const fail = (message: string): void => {
    haptic('error');
    setError(form, message);
  };
  setError(form, '');
  const id = Number(form.dataset.id);
  if (!Number.isFinite(id)) return fail('قسط موردنظر پیدا نشد.');
  if (!canEditInstallment(id)) return fail('دسترسی ویرایش این قسط را ندارید.');
  const receiptNote = fieldValue(form, 'receipt_note');
  if (receiptNote.length > 500) return fail('یادداشت رسید نمی‌تواند بیشتر از ۵۰۰ کاراکتر باشد.');

  if (form.dataset.busy === '1') return;
  form.dataset.busy = '1';
  setFormBusy(form, true);
  try {
    const res = await api.updateInstallment(id, { receipt_note: receiptNote });
    haptic('success');
    setState({
      plans: res.plans,
      installments: res.installments,
      editingReceiptId: null,
    });
    toast('یادداشت رسید ذخیره شد');
  } catch (err) {
    if (err instanceof ApiError && err.status === 401) return;
    fail(errorMessage(err));
  } finally {
    delete form.dataset.busy;
    setFormBusy(form, false);
  }
}

async function handleShareSubmit(form: HTMLFormElement): Promise<void> {
  const fail = (message: string): void => {
    haptic('error');
    setError(form, message);
  };
  setError(form, '');
  const planId = Number(form.dataset.id);
  const plan = planById(planId);
  if (!Number.isFinite(planId) || !plan || !canManageShares(plan)) {
    return fail('فقط مالک طرح می‌تواند لینک دعوت بسازد.');
  }
  const memberLabel = fieldValue(form, 'member_label');
  if (memberLabel.length > 120) return fail('برچسب عضو نمی‌تواند بیشتر از ۱۲۰ کاراکتر باشد.');
  const ratio = parseSharePercent(fieldValue(form, 'share_ratio'));
  if (ratio === null) return fail('درصد سهم باید عددی بین ۰ تا ۱۰۰ باشد.');
  const roleRaw = fieldValue(form, 'role');
  if (roleRaw !== 'viewer' && roleRaw !== 'editor') return fail('نقش دسترسی معتبر نیست.');

  if (form.dataset.busy === '1') return;
  form.dataset.busy = '1';
  setFormBusy(form, true);
  try {
    const payload: CreatePlanShareInput = {
      member_label: memberLabel,
      share_ratio: ratio,
      role: roleRaw,
    };
    const res = await api.createPlanShare(planId, payload);
    const share = res.share ?? res;
    haptic('success');
    if (state.sheet?.kind === 'share' && state.sheet.planId === planId) {
      setState({
        shares: [...state.shares.filter((entry) => entry.id !== share.id), share],
        shareCreated: share,
        sharesError: '',
      });
    }
    toast('لینک دعوت ساخته شد');
  } catch (err) {
    if (err instanceof ApiError && err.status === 401) return;
    fail(errorMessage(err));
  } finally {
    delete form.dataset.busy;
    setFormBusy(form, false);
  }
}

async function handleProfileSubmit(form: HTMLFormElement): Promise<void> {
  const fail = (message: string): void => {
    haptic('error');
    setError(form, message);
  };
  setError(form, '');
  const name = fieldValue(form, 'name');
  if (!name) return fail('نام نمایشی نمی‌تواند خالی باشد.');
  const incomeRaw = fieldValue(form, 'monthly_income');
  let monthlyIncome: number | null = null;
  if (incomeRaw !== '') {
    const normalized = numericValue(incomeRaw);
    if (!/^\d+$/.test(normalized)) {
      return fail('درآمد ماهانه باید عددی صحیح و نامنفی باشد.');
    }
    const value = Number(normalized);
    if (!Number.isSafeInteger(value)) {
      return fail('عدد درآمد ماهانه بسیار بزرگ است.');
    }
    monthlyIncome = value;
  }
  if (form.dataset.busy === '1') return;
  form.dataset.busy = '1';
  setFormBusy(form, true);
  try {
    const res = await api.updateSettings({ name, monthly_income: monthlyIncome });
    haptic('success');
    setState({ user: res.user });
    void refreshAnalytics();
    toast('مشخصات ذخیره شد');
  } catch (err) {
    if (err instanceof ApiError && err.status === 401) return;
    fail(errorMessage(err));
  } finally {
    delete form.dataset.busy;
    setFormBusy(form, false);
  }
}

async function handleRemindersSubmit(form: HTMLFormElement): Promise<void> {
  const fail = (message: string): void => {
    haptic('error');
    setError(form, message);
  };
  setError(form, '');
  const daysRaw = normalizeDigits(fieldValue(form, 'remind_days'));
  const days: number[] = [];
  if (daysRaw !== '') {
    const tokens = daysRaw.split(/[،,\s]+/).filter((token) => token.length > 0);
    if (tokens.length === 0) return fail('روزهای یادآوری باید عددهایی بین ۰ تا ۳۰ باشند.');
    for (const token of tokens) {
      if (!/^\d+$/.test(token)) {
        return fail('روزهای یادآوری باید عددهایی بین ۰ تا ۳۰ باشند.');
      }
      const value = Number(token);
      if (!Number.isSafeInteger(value) || value < 0 || value > 30) {
        return fail('روزهای یادآوری باید بین ۰ تا ۳۰ باشند.');
      }
      days.push(value);
    }
  }
  const uniqueDays = Array.from(new Set(days)).sort((a, b) => b - a);
  const hourRaw = normalizeDigits(fieldValue(form, 'remind_hour'));
  const hour = Number(hourRaw);
  if (!/^\d+$/.test(hourRaw) || !Number.isSafeInteger(hour) || hour < 0 || hour > 23) {
    return fail('ساعت یادآوری باید بین ۰ تا ۲۳ باشد.');
  }

  if (form.dataset.busy === '1') return;
  form.dataset.busy = '1';
  setFormBusy(form, true);
  try {
    const res = await api.updateSettings({ remind_days: uniqueDays, remind_hour: hour });
    haptic('success');
    setState({ user: res.user });
    toast('یادآوری‌ها ذخیره شد');
  } catch (err) {
    if (err instanceof ApiError && err.status === 401) return;
    fail(errorMessage(err));
  } finally {
    delete form.dataset.busy;
    setFormBusy(form, false);
  }
}

async function handlePinSet(form: HTMLFormElement): Promise<void> {
  const fail = (message: string): void => {
    haptic('error');
    setError(form, message);
  };
  setError(form, '');
  const user = state.user;
  if (!user) return;
  const currentPin = normalizeDigits(fieldValue(form, 'current_pin'));
  const pin = normalizeDigits(fieldValue(form, 'pin'));
  const confirmPin = normalizeDigits(fieldValue(form, 'pin_confirm'));

  if (!/^\d{4,8}$/.test(pin)) return fail('رمز باید بین ۴ تا ۸ رقم باشد.');
  if (pin !== confirmPin) return fail('تکرار رمز با رمز جدید یکسان نیست.');
  if (user.pin_enabled && !currentPin) return fail('برای تغییر رمز، رمز فعلی را وارد کنید.');
  if (user.pin_enabled && !/^\d{4,8}$/.test(currentPin)) {
    return fail('رمز باید بین ۴ تا ۸ رقم باشد.');
  }

  if (form.dataset.busy === '1') return;
  form.dataset.busy = '1';
  setFormBusy(form, true);
  try {
    const res = await api.setPin(pin, user.pin_enabled ? currentPin : undefined);
    haptic('success');
    setState({ user: { ...user, pin_enabled: res.pin_enabled } });
    toast(user.pin_enabled ? 'رمز تغییر کرد' : 'رمز تنظیم شد');
  } catch (err) {
    if (err instanceof ApiError && err.status === 401) return;
    fail(errorMessage(err));
  } finally {
    delete form.dataset.busy;
    setFormBusy(form, false);
  }
}

async function handlePinRemove(form: HTMLFormElement): Promise<void> {
  const fail = (message: string): void => {
    haptic('error');
    setError(form, message);
  };
  setError(form, '');
  const user = state.user;
  if (!user) return;
  const currentPin = normalizeDigits(fieldValue(form, 'current_pin'));
  if (user.pin_enabled && !currentPin) return fail('رمز فعلی را وارد کنید.');
  if (user.pin_enabled && !/^\d{4,8}$/.test(currentPin)) {
    return fail('رمز باید بین ۴ تا ۸ رقم باشد.');
  }

  if (form.dataset.busy === '1') return;
  form.dataset.busy = '1';
  setFormBusy(form, true);
  try {
    const res = await api.removePin(user.pin_enabled ? currentPin : undefined);
    haptic('success');
    setState({ user: { ...user, pin_enabled: res.pin_enabled } });
    toast('رمز حذف شد');
  } catch (err) {
    if (err instanceof ApiError && err.status === 401) return;
    fail(errorMessage(err));
  } finally {
    delete form.dataset.busy;
    setFormBusy(form, false);
  }
}

function handleSubmit(event: SubmitEvent): void {
  const form = event.target as HTMLFormElement | null;
  if (!form || !form.matches('form[data-form]')) return;
  event.preventDefault();
  const kind = form.dataset.form;
  const runner = (): Promise<void> => {
    switch (kind) {
      case 'lock':
        return handleLockSubmit(form);
      case 'plan':
        return handlePlanSubmit(form);
      case 'installment':
        return handleInstallmentSubmit(form);
      case 'receipt':
        return handleReceiptSubmit(form);
      case 'share':
        return handleShareSubmit(form);
      case 'profile':
        return handleProfileSubmit(form);
      case 'reminders':
        return handleRemindersSubmit(form);
      case 'pin-set':
        return handlePinSet(form);
      case 'pin-remove':
        return handlePinRemove(form);
      case 'simulator':
        return Promise.resolve();
      default:
        return Promise.resolve();
    }
  };
  void runner().catch((err: unknown) => {
    if (!(err instanceof ApiError && err.status === 401)) {
      toast(errorMessage(err), 'error');
    }
  });
}

// ---------------------------------------------------------------------------
// Init
// ---------------------------------------------------------------------------

function init(): void {
  initTelegram();
  initOfflineBanner();
  registerServiceWorker();
  bindJalaliFields();
  onRender(renderApp);
  onUnauthorized(() => {
    clearRuntimeCaches();
    setState(signedOutPatch());
  });

  document.addEventListener('click', (event) => {
    void handleClick(event).catch((err: unknown) => {
      if (!(err instanceof ApiError && err.status === 401)) {
        haptic('error');
        toast(errorMessage(err), 'error');
      }
    });
  });
  document.addEventListener('change', handleChange);
  document.addEventListener('input', handleInput);
  document.addEventListener('submit', (event) => handleSubmit(event as SubmitEvent));
  document.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape') return;
    if (state.sheet) {
      setState(closedSheetPatch());
    } else if (state.editingReceiptId !== null) {
      setState({ editingReceiptId: null });
    }
  });
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') lockIfNeeded();
  });
  window.addEventListener('focus', () => lockIfNeeded());

  render();
  void bootstrap();
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', init, { once: true });
} else {
  init();
}
