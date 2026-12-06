/** Seconden per km -> '5:32' */
export function formatPace(secPerKm: number | null | undefined): string {
  if (secPerKm == null || !isFinite(secPerKm) || secPerKm <= 0) return '–';
  const total = Math.round(secPerKm);
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

/** Seconden -> '1:02:05' of '25:30' */
export function formatDuration(sec: number | null | undefined): string {
  if (sec == null || !isFinite(sec) || sec <= 0) return '–';
  const total = Math.round(sec);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  if (h > 0) return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  return `${m}:${String(s).padStart(2, '0')}`;
}

/** Leest 'mm:ss' of 'uu:mm:ss' (of enkel minuten) en geeft seconden of null. */
export function parseDuration(input: string): number | null {
  const t = input.trim();
  if (!t) return null;
  const parts = t.split(':');
  if (parts.length > 3 || parts.some((p) => !/^\d+$/.test(p))) return null;
  const nums = parts.map(Number);
  let sec: number;
  if (nums.length === 1) sec = nums[0] * 60;
  else if (nums.length === 2) {
    if (nums[1] >= 60) return null;
    sec = nums[0] * 60 + nums[1];
  } else {
    if (nums[1] >= 60 || nums[2] >= 60) return null;
    sec = nums[0] * 3600 + nums[1] * 60 + nums[2];
  }
  return sec > 0 ? sec : null;
}

/** Leest een afstand met komma of punt: '21,1' -> 21.1 */
export function parseKm(input: string): number | null {
  const t = input.trim().replace(',', '.');
  if (!/^\d+(\.\d+)?$/.test(t)) return null;
  const n = Number(t);
  return n > 0 && n < 1000 ? n : null;
}

export function formatKm(km: number | null | undefined): string {
  if (km == null || !isFinite(km)) return '–';
  const rounded = Math.round(km * 10) / 10;
  return `${String(rounded).replace('.', ',')} km`;
}
