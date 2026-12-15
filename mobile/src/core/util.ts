// Small shared helpers ported from ../../store.js / ../../sync.js.
export const newId = (): string =>
  (globalThis.crypto?.randomUUID?.() ??
    'e-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 9));
// --- CSV (RFC4180-ish) ---
const esc = (v: unknown): string => {
  const s = v == null ? '' : String(v);
  return /[",\n]/.test(s) ? '"' + s.replaceAll('"', '""') + '"' : s;
};
export function toCsv(rows: Record<string, unknown>[], fields: string[]): string {
  return [fields.join(','), ...rows.map(e => fields.map(f => esc(e[f])).join(','))].join('\n') + '\n';
}
export const numOrNull = (v: unknown): number | null =>
  (v === '' || v == null || Number.isNaN(Number(v)) ? null : Number(v));
