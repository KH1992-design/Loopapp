// Datums worden overal bewaard als 'JJJJ-MM-DD' (lokale kalenderdag).
// Rekenen gebeurt in UTC zodat zomer-/wintertijd geen dagen doet verspringen.

const DAY_MS = 24 * 60 * 60 * 1000;

export function toUtc(date: string): number {
  const [y, m, d] = date.split('-').map(Number);
  return Date.UTC(y, m - 1, d);
}

export function fromUtc(ms: number): string {
  const d = new Date(ms);
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, '0');
  const day = String(d.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function todayString(now: Date = new Date()): string {
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function addDays(date: string, days: number): string {
  return fromUtc(toUtc(date) + days * DAY_MS);
}

export function daysBetween(from: string, to: string): number {
  return Math.round((toUtc(to) - toUtc(from)) / DAY_MS);
}

/** 0 = maandag ... 6 = zondag */
export function weekdayIndex(date: string): number {
  const js = new Date(toUtc(date)).getUTCDay(); // 0 = zondag
  return (js + 6) % 7;
}

export function mondayOf(date: string): string {
  return addDays(date, -weekdayIndex(date));
}

const DAGEN = ['ma', 'di', 'wo', 'do', 'vr', 'za', 'zo'];
const DAGEN_LANG = ['maandag', 'dinsdag', 'woensdag', 'donderdag', 'vrijdag', 'zaterdag', 'zondag'];
const MAANDEN = ['jan', 'feb', 'mrt', 'apr', 'mei', 'jun', 'jul', 'aug', 'sep', 'okt', 'nov', 'dec'];

export function formatShort(date: string): string {
  const [, m, d] = date.split('-').map(Number);
  return `${DAGEN[weekdayIndex(date)]} ${d} ${MAANDEN[m - 1]}`;
}

export function formatLong(date: string): string {
  const [y, m, d] = date.split('-').map(Number);
  return `${DAGEN_LANG[weekdayIndex(date)]} ${d} ${MAANDEN[m - 1]} ${y}`;
}

/** Leest 'dd-mm-jjjj' (ook met / of .) en geeft 'JJJJ-MM-DD' of null. */
export function parseDutchDate(input: string): string | null {
  const m = input.trim().match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})$/);
  if (!m) return null;
  const d = Number(m[1]);
  const mo = Number(m[2]);
  const y = Number(m[3]);
  if (mo < 1 || mo > 12 || d < 1 || d > 31) return null;
  const iso = `${y}-${String(mo).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
  // Controleer of de datum echt bestaat (bv. geen 31-02).
  if (fromUtc(toUtc(iso)) !== iso) return null;
  return iso;
}

export function toDutchDate(date: string): string {
  const [y, m, d] = date.split('-');
  return `${d}-${m}-${y}`;
}
