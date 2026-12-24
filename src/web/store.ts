/**
 * Single mutable app state + a render callback. Views are pure functions of
 * this state, so every mutation re-renders the shell.
 */

import type {
  AnalyticsResponse,
  Installment,
  Plan,
  PlanRole,
  PlanShare,
  PlanType,
  User,
} from '../shared/types';
import { todayIso } from './format';

export type TabId = 'dashboard' | 'plans' | 'analytics' | 'settings';
export type Screen = 'loading' | 'login' | 'app' | 'error';
export type PlansFilter = 'active' | 'archived';

export type SheetState =
  | { kind: 'create' }
  | { kind: 'edit'; planId: number }
  | { kind: 'share'; planId: number }
  | null;

export interface ToastState {
  text: string;
  kind: 'ok' | 'error';
}

export interface SimulatorFormState {
  title: string;
  amount: string;
  count: string;
  interval: string;
  firstDueDate: string;
}

export function defaultSimulatorForm(): SimulatorFormState {
  return {
    title: '',
    amount: '',
    count: '۶',
    interval: '۱',
    firstDueDate: todayIso(),
  };
}

export interface AppState {
  screen: Screen;
  screenError: string;
  user: User | null;
  plans: Plan[];
  installments: Installment[];
  analytics: AnalyticsResponse | null;
  analyticsLoading: boolean;
  analyticsError: string;
  analyticsSelectedMonth: string | null;
  simulator: SimulatorFormState;
  tab: TabId;
  plansFilter: PlansFilter;
  expandedPlanId: number | null;
  editingInstallmentId: number | null;
  editingReceiptId: number | null;
  sheet: SheetState;
  newPlanType: PlanType;
  locked: boolean;
  busy: boolean;
  toast: ToastState | null;
  shares: PlanShare[];
  sharesLoading: boolean;
  sharesError: string;
  shareCreated: PlanShare | null;
  pendingInviteToken: string | null;
  inviteBusy: boolean;
}

export const state: AppState = {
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
  pendingInviteToken: null,
  inviteBusy: false,
};

let renderFn: () => void = () => {};

export function onRender(fn: () => void): void {
  renderFn = fn;
}

export function render(): void {
  renderFn();
}

export function setState(patch: Partial<AppState>): void {
  Object.assign(state, patch);
  render();
}

let toastTimer: number | undefined;

export function toast(text: string, kind: 'ok' | 'error' = 'ok'): void {
  state.toast = { text, kind };
  render();
  if (toastTimer !== undefined) window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => {
    state.toast = null;
    toastTimer = undefined;
    render();
  }, 3400);
}

export function planById(id: number): Plan | undefined {
  return state.plans.find((plan) => plan.id === id);
}

export function installmentsOf(planId: number): Installment[] {
  return state.installments
    .filter((item) => item.plan_id === planId)
    .sort((a, b) => (a.due_date < b.due_date ? -1 : a.due_date > b.due_date ? 1 : a.id - b.id));
}

// ---------------------------------------------------------------------------
// Access-role helpers (owner / editor / viewer)
// ---------------------------------------------------------------------------

export function planRole(plan: Plan | undefined): PlanRole {
  if (!plan) return 'viewer';
  return plan.access_role === 'owner' || plan.access_role === 'editor' || plan.access_role === 'viewer'
    ? plan.access_role
    : 'owner';
}

/** Owners and editors may patch plan fields and installment rows. */
export function canEditPlan(plan: Plan | undefined): boolean {
  const role = planRole(plan);
  return Boolean(plan) && (role === 'owner' || role === 'editor');
}

/** Only the plan owner may delete the plan or manage its shares. */
export function canManageShares(plan: Plan | undefined): boolean {
  return Boolean(plan) && planRole(plan) === 'owner';
}

/** Owners see tokens; editors get a read-only member list; viewers cannot list. */
export function canViewMembers(plan: Plan | undefined): boolean {
  const role = planRole(plan);
  return Boolean(plan) && (role === 'owner' || role === 'editor');
}

export function planForInstallment(installmentId: number): Plan | undefined {
  const item = state.installments.find((entry) => entry.id === installmentId);
  return item ? planById(item.plan_id) : undefined;
}

export function canEditInstallment(installmentId: number): boolean {
  return canEditPlan(planForInstallment(installmentId));
}
