/**
 * Single mutable app state + a render callback. Views are pure functions of
 * this state, so every mutation re-renders the shell.
 */

import type {
  AnalyticsResponse,
  Installment,
  Plan,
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
  sheet: SheetState;
  newPlanType: PlanType;
  locked: boolean;
  busy: boolean;
  toast: ToastState | null;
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
  sheet: null,
  newPlanType: 'installment',
  locked: false,
  busy: false,
  toast: null,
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
