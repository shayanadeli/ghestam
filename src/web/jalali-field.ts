/**
 * Jalali date input built from three native selects (year / month / day) with
 * Persian numerals. Emits/reads Gregorian ISO `YYYY-MM-DD` through the shared
 * Jalali helpers; day options follow the selected month length.
 */

import {
  gregorianToJalali,
  jalaliToGregorianIso,
  getJalaliMonthName,
} from '../shared/jalali';
import { toPersianDigits } from '../shared/persian';
import { esc } from './dom';

function currentJalaliYear(): number {
  return gregorianToJalali(new Date().toISOString().slice(0, 10)).jy;
}

/** Month length derived only from shared helpers (31st clamps to the real last day). */
export function jalaliMonthLength(jy: number, jm: number): number {
  const iso = jalaliToGregorianIso(jy, jm, 31);
  return gregorianToJalali(iso).jd;
}

function yearOptions(selected: number): string {
  const base = currentJalaliYear();
  const from = Math.min(base - 2, selected - 1);
  const to = Math.max(base + 6, selected + 1);
  let html = '';
  for (let y = from; y <= to; y++) {
    html += `<option value="${y}"${y === selected ? ' selected' : ''}>${toPersianDigits(y)}</option>`;
  }
  return html;
}

function monthOptions(selected: number): string {
  let html = '';
  for (let m = 1; m <= 12; m++) {
    html += `<option value="${m}"${m === selected ? ' selected' : ''}>${getJalaliMonthName(m)}</option>`;
  }
  return html;
}

function dayOptions(jy: number, jm: number, selected: number): string {
  const length = jalaliMonthLength(jy, jm);
  const clamped = Math.min(Math.max(1, selected), length);
  let html = '';
  for (let d = 1; d <= length; d++) {
    html += `<option value="${d}"${d === clamped ? ' selected' : ''}>${toPersianDigits(d)}</option>`;
  }
  return html;
}

/** Renders the three selects. `name` is used for reading and for data attributes. */
export function jalaliFieldHtml(name: string, iso: string, label = ''): string {
  const { jy, jm, jd } = gregorianToJalali(iso);
  const aria = label ? ` aria-label="${esc(label)}"` : '';
  return `
    <div class="jalali-field" data-jalali="${esc(name)}"${aria}>
      <select class="select" data-jalali-part="day" aria-label="روز">${dayOptions(jy, jm, jd)}</select>
      <select class="select" data-jalali-part="month" aria-label="ماه">${monthOptions(jm)}</select>
      <select class="select" data-jalali-part="year" aria-label="سال">${yearOptions(jy)}</select>
    </div>`;
}

/** Reads a Jalali field inside `root` and returns a Gregorian ISO date. */
export function readJalaliField(root: ParentNode, name: string): string | null {
  const field = root.querySelector<HTMLElement>(`[data-jalali="${name}"]`);
  if (!field) return null;
  const jy = Number(field.querySelector<HTMLSelectElement>('[data-jalali-part="year"]')?.value);
  const jm = Number(field.querySelector<HTMLSelectElement>('[data-jalali-part="month"]')?.value);
  const jd = Number(field.querySelector<HTMLSelectElement>('[data-jalali-part="day"]')?.value);
  if (!Number.isFinite(jy) || !Number.isFinite(jm) || !Number.isFinite(jd)) return null;
  return jalaliToGregorianIso(jy, jm, jd);
}

/** Keeps the day options in sync when month/year changes (delegated at document level). */
export function syncJalaliField(field: HTMLElement): void {
  const daySelect = field.querySelector<HTMLSelectElement>('[data-jalali-part="day"]');
  const monthSelect = field.querySelector<HTMLSelectElement>('[data-jalali-part="month"]');
  const yearSelect = field.querySelector<HTMLSelectElement>('[data-jalali-part="year"]');
  if (!daySelect || !monthSelect || !yearSelect) return;
  const jy = Number(yearSelect.value);
  const jm = Number(monthSelect.value);
  const previous = Number(daySelect.value) || 1;
  const html = dayOptions(jy, jm, previous);
  if (daySelect.innerHTML !== html) daySelect.innerHTML = html;
}

/** Call once: updates day selects whenever any Jalali month/year select changes. */
export function bindJalaliFields(): void {
  document.addEventListener('change', (event) => {
    const target = event.target as HTMLElement | null;
    if (!target?.matches?.('[data-jalali-part="month"], [data-jalali-part="year"]')) return;
    const field = target.closest<HTMLElement>('.jalali-field');
    if (field) syncJalaliField(field);
  });
}
