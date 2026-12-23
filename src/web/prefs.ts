/**
 * Local UI preferences that must survive reloads without a server round-trip:
 * Quick Blur and the last known palette / color mode (avoids a theme flash).
 */

import type { ColorMode, ThemeId } from '../shared/types';

const BLUR_KEY = 'ghestam.blur';
const PALETTE_KEY = 'ghestam.palette';
const MODE_KEY = 'ghestam.mode';

const THEMES: ThemeId[] = ['navy', 'green', 'teal', 'graphite'];
const MODES: ColorMode[] = ['auto', 'light', 'dark'];

function read(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function write(key: string, value: string): void {
  try {
    localStorage.setItem(key, value);
  } catch {
    /* private mode / storage disabled */
  }
}

export function isBlurred(): boolean {
  return read(BLUR_KEY) === '1';
}

export function setBlurred(value: boolean): void {
  write(BLUR_KEY, value ? '1' : '0');
}

function isTheme(value: string | null): value is ThemeId {
  return value !== null && (THEMES as string[]).includes(value);
}

function isMode(value: string | null): value is ColorMode {
  return value !== null && (MODES as string[]).includes(value);
}

export function savedPalette(): ThemeId {
  const stored = read(PALETTE_KEY);
  return isTheme(stored) ? stored : 'navy';
}

export function savedMode(): ColorMode {
  const stored = read(MODE_KEY);
  return isMode(stored) ? stored : 'auto';
}

export function persistPalette(theme: ThemeId): void {
  write(PALETTE_KEY, theme);
}

export function persistMode(mode: ColorMode): void {
  write(MODE_KEY, mode);
}

/** Applies data-palette / data-mode on <html>; the CSS variables follow. */
export function applyTheme(theme: ThemeId, mode: ColorMode): void {
  const root = document.documentElement;
  root.setAttribute('data-palette', theme);
  root.setAttribute('data-mode', mode);
  persistPalette(theme);
  persistMode(mode);
}
