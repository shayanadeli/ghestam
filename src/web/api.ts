/**
 * Thin JSON client for the Ghestam REST API (docs/API_CONTRACT.md).
 * Sends the Telegram Mini App initData header on every request and routes
 * any 401 back to the login state.
 */

import type {
  AnalyticsResponse,
  ApiErrorBody,
  Installment,
  Plan,
  PlanShare,
  PlanType,
  User,
} from '../shared/types';
import { telegramInitData } from './telegram';

export class ApiError extends Error {
  readonly status: number;
  readonly code: string;

  constructor(message: string, status: number, code: string) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
  }
}

let unauthorizedHandler: (() => void) | null = null;

export function onUnauthorized(handler: () => void): void {
  unauthorizedHandler = handler;
}

interface RequestOptions {
  method?: 'GET' | 'POST' | 'PATCH' | 'DELETE';
  body?: unknown;
}

async function request<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const headers: Record<string, string> = { Accept: 'application/json' };
  const initData = telegramInitData();
  if (initData) headers['X-Telegram-Init-Data'] = initData;

  let body: string | undefined;
  if (options.body !== undefined) {
    headers['Content-Type'] = 'application/json';
    body = JSON.stringify(options.body);
  }

  let response: Response;
  try {
    response = await fetch(path, {
      method: options.method ?? 'GET',
      headers,
      body,
      credentials: 'same-origin',
      cache: 'no-store',
    });
  } catch {
    throw new ApiError('ارتباط با سرور برقرار نشد. اتصال اینترنت را بررسی کنید.', 0, 'NETWORK_ERROR');
  }

  if (response.status === 401) {
    unauthorizedHandler?.();
    throw new ApiError('نشست شما منقضی شده است. دوباره از ربات تلگرام وارد شوید.', 401, 'UNAUTHORIZED');
  }

  const raw = await response.text();
  let parsed: unknown = null;
  if (raw) {
    try {
      parsed = JSON.parse(raw) as unknown;
    } catch {
      parsed = null;
    }
  }

  if (!response.ok) {
    const errorBody = parsed as ApiErrorBody | null;
    const message = errorBody?.error || 'خطایی رخ داد. دوباره تلاش کنید.';
    const code = errorBody?.code || 'INTERNAL_ERROR';
    throw new ApiError(message, response.status, code);
  }

  return parsed as T;
}

export interface PlansPayload {
  plans: Plan[];
  installments: Installment[];
}

export interface InstallmentPatchResult extends PlansPayload {
  planCompleted: boolean;
  completedPlanTitle: string | null;
}

export interface CreatePlanInput {
  title: string;
  provider: string;
  plan_type: PlanType;
  first_due_date: string;
  default_amount: number;
  installment_count?: number;
  paid_count?: number;
  interval_months?: number;
  remaining_amounts?: number[];
  note?: string;
  sayadi_id?: string;
  recipient_name?: string;
  payment_info?: string;
}

export interface UpdatePlanInput {
  title?: string;
  provider?: string;
  note?: string;
  archived?: boolean;
  plan_type?: PlanType;
  sayadi_id?: string;
  recipient_name?: string;
  payment_info?: string;
}

export interface UpdateInstallmentInput {
  amount?: number;
  due_date?: string;
  paid?: boolean;
  receipt_note?: string;
  receipt_file_id?: string | null;
}

export interface CreatePlanShareInput {
  member_label?: string;
  share_ratio: number;
  role: 'viewer' | 'editor';
}

export interface CreatePlanShareResult extends PlanShare {
  share: PlanShare;
}

export interface PlanSharesPayload {
  shares: PlanShare[];
}

export interface AcceptPlanShareResult {
  share: PlanShare;
  plan: Plan;
  already_member: boolean;
}

export interface UpdateSettingsInput {
  theme?: User['theme'];
  color_mode?: User['color_mode'];
  name?: string;
  monthly_income?: number | null;
  remind_days?: number[];
  remind_hour?: number;
  weekly_summary?: boolean;
  overdue_reminder?: boolean;
}

export const api = {
  me(): Promise<{ user: User; devAuthBypass: boolean }> {
    return request('/api/me');
  },

  plans(): Promise<PlansPayload> {
    return request('/api/plans');
  },

  getAnalytics(): Promise<AnalyticsResponse> {
    return request('/api/analytics');
  },

  createPlan(input: CreatePlanInput): Promise<PlansPayload & { planId: number }> {
    return request('/api/plans', { method: 'POST', body: input });
  },

  updatePlan(id: number, input: UpdatePlanInput): Promise<PlansPayload> {
    return request(`/api/plans/${id}`, { method: 'PATCH', body: input });
  },

  deletePlan(id: number): Promise<PlansPayload> {
    return request(`/api/plans/${id}`, { method: 'DELETE' });
  },

  updateInstallment(id: number, input: UpdateInstallmentInput): Promise<InstallmentPatchResult> {
    return request(`/api/installments/${id}`, { method: 'PATCH', body: input });
  },

  getPlanShares(planId: number): Promise<PlanSharesPayload> {
    return request(`/api/plans/${planId}/shares`);
  },

  createPlanShare(planId: number, payload: CreatePlanShareInput): Promise<CreatePlanShareResult> {
    return request(`/api/plans/${planId}/shares`, { method: 'POST', body: payload });
  },

  deletePlanShare(planId: number, shareId: number): Promise<{ ok: boolean }> {
    return request(`/api/plans/${planId}/shares/${shareId}`, { method: 'DELETE' });
  },

  acceptPlanShare(token: string): Promise<AcceptPlanShareResult> {
    return request(`/api/shares/${encodeURIComponent(token)}/accept`, { method: 'POST', body: {} });
  },

  updateSettings(input: UpdateSettingsInput): Promise<{ user: User }> {
    return request('/api/settings', { method: 'PATCH', body: input });
  },

  setPin(pin: string, currentPin?: string): Promise<{ ok: boolean; pin_enabled: boolean }> {
    const body: { pin: string; current_pin?: string } = { pin };
    if (currentPin) body.current_pin = currentPin;
    return request('/api/settings/pin', { method: 'POST', body });
  },

  removePin(currentPin?: string): Promise<{ ok: boolean; pin_enabled: boolean }> {
    return request('/api/settings/pin', {
      method: 'DELETE',
      body: currentPin ? { current_pin: currentPin } : {},
    });
  },

  verifyPin(pin: string): Promise<{ valid: boolean }> {
    return request('/api/auth/verify-pin', { method: 'POST', body: { pin } });
  },

  regenerateIcs(): Promise<{ ics_token: string }> {
    return request('/api/ics/regenerate', { method: 'POST', body: {} });
  },

  regenerateLoginLink(): Promise<{ login_token: string }> {
    return request('/api/login-link/regenerate', { method: 'POST', body: {} });
  },

  exportBackup(): Promise<unknown> {
    return request('/api/backup/export');
  },

  importBackup(payload: unknown): Promise<PlansPayload & { importedCount: number }> {
    return request('/api/backup/import', { method: 'POST', body: payload });
  },

  revoke(): Promise<{ ok: boolean }> {
    return request('/api/auth/revoke', { method: 'POST', body: {} });
  },
};
