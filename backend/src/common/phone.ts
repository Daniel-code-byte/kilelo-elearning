/** Normalise Kenyan phone numbers to 2547XXXXXXXX / 2541XXXXXXXX. */
export function normalizePhone(input?: string | null): string {
  if (!input) return '';
  let p = String(input).replace(/[^\d+]/g, '').replace(/^\+/, '');
  if (p.startsWith('0') && p.length === 10) p = '254' + p.slice(1);
  if ((p.startsWith('7') || p.startsWith('1')) && p.length === 9) p = '254' + p;
  return p;
}

/** Today's date (YYYY-MM-DD) in Kenya time, regardless of server timezone. */
export function todayKE(offsetDays = 0): string {
  return new Date(Date.now() + 3 * 3600e3 + offsetDays * 864e5).toISOString().slice(0, 10);
}
