/**
 * Shared domain types for Ghestam v2 (worker + shared code).
 * API shapes follow docs/API_CONTRACT.md — keep client and server in sync.
 */

export type ThemeId = 'navy' | 'green' | 'teal' | 'graphite';
export type ColorMode = 'auto' | 'light' | 'dark';
export type ProviderId = 'bank_loan' | 'store' | 'digipay' | 'snapppay' | 'car' | 'other';
export type PlanType = 'installment' | 'check' | 'single';
export type PlanRole = 'owner' | 'editor' | 'viewer';

export interface JalaliDate {
  jy: number;
  jm: number;
  jd: number;
}

export interface IsoDateParts {
  gy: number;
  gm: number;
  gd: number;
}

export interface TehranNow {
  isoDate: string;
  hour: number;
  minute: number;
  weekdayShort: string;
  isFriday: boolean;
}

/** User as exposed by the API. Never contains `pin_hash`. */
export interface User {
  id: number;
  telegram_id: number;
  chat_id: number;
  name: string;
  monthly_income: number | null;
  remind_days: number[];
  remind_hour: number;
  weekly_summary: boolean;
  theme: ThemeId;
  color_mode: ColorMode;
  ics_token: string;
  login_token: string;
  overdue_reminder: boolean;
  pin_enabled: boolean;
  created_at: string;
}

export interface Plan {
  id: number;
  user_id: number;
  title: string;
  provider: string;
  plan_type: PlanType;
  sayadi_id: string;
  recipient_name: string;
  payment_info: string;
  installment_count: number;
  first_due_date: string;
  interval_months: number;
  default_amount: number;
  note: string;
  archived: boolean;
  created_at: string;
  /** Actor's role on this plan. Additive in v2 Phase 4; defaults to `owner` for owned plans. */
  access_role?: PlanRole;
  /** Actor's share ratio (1 for owned plans, member's share_ratio for shared plans). */
  share_ratio?: number;
  /** Owner display name, present on shared plans. */
  owner_name?: string;
}

export interface PlanShare {
  id: number;
  plan_id: number;
  /** Raw invite token. Only ever returned to plan owners. */
  share_token?: string;
  /** Invite deep link. Only ever returned to plan owners. */
  share_url?: string;
  member_user_id: number | null;
  member_name?: string | null;
  member_label: string;
  share_ratio: number;
  role: 'viewer' | 'editor';
  created_at: string;
}

export interface Installment {
  id: number;
  plan_id: number;
  due_date: string;
  amount: number;
  paid_at: string | null;
  snoozed_until: string | null;
  plan_title: string;
  provider: string;
  archived: boolean;
  receipt_note: string;
  receipt_file_id: string | null;
  /** Derived read-only convenience indicator (`receipt_file_id !== null`) on REST responses. */
  has_receipt?: boolean;
}

export type ApiErrorCode =
  | 'VALIDATION_ERROR'
  | 'INVALID_TOKEN'
  | 'UNAUTHORIZED'
  | 'INVALID_TELEGRAM_AUTH'
  | 'INVALID_CREDENTIALS'
  | 'FORBIDDEN'
  | 'PIN_REQUIRED'
  | 'PIN_INVALID'
  | 'NOT_FOUND'
  | 'CONFLICT'
  | 'TOO_MANY_ATTEMPTS'
  | 'INTERNAL_ERROR';

export interface ApiErrorBody {
  error: string;
  code: ApiErrorCode;
}

/** Cloudflare Worker environment bindings. Secrets are optional at type level (configured on Cloudflare). */
export interface Env {
  // Cloudflare binding types live in @cloudflare/workers-types (worker tsconfig only);
  // keep these loose here so shared files also typecheck in the DOM-only web build.
  DB: any;
  ASSETS?: any;
  AI?: any;
  APP_URL?: string;
  BOT_TOKEN?: string;
  WEBHOOK_SECRET?: string;
  DEV_AUTH_BYPASS?: string;
  DEV_MOCK_TELEGRAM?: string;
}

export type AuthMethod = 'telegram' | 'bearer' | 'cookie' | 'dev';

export type AppVariables = {
  user: User;
  authMethod: AuthMethod;
  sessionId: string | null;
};

export type AppEnv = {
  Bindings: Env;
  Variables: AppVariables;
};

export type MonthlyLoadStatus = 'safe' | 'warning' | 'danger';

export interface MonthlyLoadBucket {
  month_key: string;
  label: string;
  jalali_year: number;
  jalali_month: number;
  total_amount: number;
  paid_amount: number;
  unpaid_amount: number;
  installment_count: number;
  income_ratio: number | null;
  status: MonthlyLoadStatus;
  is_red_month: boolean;
}

export interface ReliefMilestone {
  month_key: string;
  label: string;
  freed_amount: number;
  finished_plan_titles: string[];
}

export interface DebtFreedomSummary {
  is_debt_free: boolean;
  debt_free_date: string | null;
  debt_free_jalali: string | null;
  days_remaining: number;
  total_remaining_debt: number;
  total_paid_debt: number;
  progress_percent: number;
  next_relief: ReliefMilestone | null;
  relief_milestones: ReliefMilestone[];
}

export interface AnalyticsResponse {
  generated_at: string;
  today_iso: string;
  monthly_income: number | null;
  red_month_threshold: number;
  months: MonthlyLoadBucket[];
  freedom: DebtFreedomSummary;
}

export interface SimulationDraft {
  title?: string;
  amount: number;
  installment_count: number;
  first_due_date: string;
  interval_months: number;
}

export interface SimulationResult {
  months: MonthlyLoadBucket[];
  red_months_count: number;
  new_red_months_count: number;
  max_ratio: number | null;
  verdict: 'safe' | 'caution' | 'risky';
}

/** A D1 row with loosely-typed columns. */
export type DbRow = Record<string, unknown>;
