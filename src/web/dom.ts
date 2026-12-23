/**
 * Small DOM + escaping helpers. Every piece of user data rendered into HTML
 * must pass through `esc()` (or `text()`) — never interpolate raw strings.
 */

const HTML_ESCAPES: Record<string, string> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
};

export function esc(value: unknown): string {
  if (value === null || value === undefined) return '';
  return String(value).replace(/[&<>"']/g, (ch) => HTML_ESCAPES[ch] ?? ch);
}

export function qs<T extends Element = HTMLElement>(selector: string, root: ParentNode = document): T | null {
  return root.querySelector<T>(selector);
}

export function qsa<T extends Element = HTMLElement>(selector: string, root: ParentNode = document): T[] {
  return Array.from(root.querySelectorAll<T>(selector));
}

export function byId<T extends HTMLElement = HTMLElement>(id: string, root: ParentNode = document): T | null {
  return root.querySelector<T>(`#${id}`);
}

/** Reads a form control's trimmed string value. */
export function fieldValue(root: ParentNode, name: string): string {
  const el = root.querySelector<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>(
    `[name="${name}"]`,
  );
  return el ? el.value.trim() : '';
}

export function fieldChecked(root: ParentNode, name: string): boolean {
  const el = root.querySelector<HTMLInputElement>(`[name="${name}"]`);
  return el ? el.checked : false;
}

export function setError(container: ParentNode | null, message: string): void {
  if (!container) return;
  const node = container.querySelector<HTMLElement>('[data-error]');
  if (!node) return;
  node.textContent = message;
  node.classList.toggle('hidden', message.length === 0);
}

export function digitsOnly(value: string): string {
  return value.replace(/\D+/g, '');
}
