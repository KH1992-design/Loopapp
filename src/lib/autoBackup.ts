// Automatische backups: één bestand per wijziging, de nieuwste worden bewaard.

export const AUTO_PREFIX = 'loopmaatje-auto-';
export const AUTO_KEEP = 10;

const pad = (n: number) => String(n).padStart(2, '0');

/** Bestandsnaam met lokale datum en tijd, bv. loopmaatje-auto-2026-12-06_20-35-12.json */
export function autoBackupName(now = new Date()): string {
  const d = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
  const t = `${pad(now.getHours())}-${pad(now.getMinutes())}-${pad(now.getSeconds())}`;
  return `${AUTO_PREFIX}${d}_${t}.json`;
}

const NAME_RE = /^loopmaatje-auto-(\d{4})-(\d{2})-(\d{2})_(\d{2})-(\d{2})-(\d{2})\.json$/;

export function isAutoBackupName(name: string): boolean {
  return NAME_RE.test(name);
}

/** Leesbare datum uit de bestandsnaam: { date: 'JJJJ-MM-DD', time: '20:35' } */
export function autoBackupMoment(name: string): { date: string; time: string } | null {
  const m = name.match(NAME_RE);
  if (!m) return null;
  return { date: `${m[1]}-${m[2]}-${m[3]}`, time: `${m[4]}:${m[5]}` };
}

/** Nieuwste eerst (de naam sorteert vanzelf chronologisch). */
export function sortNewestFirst(names: string[]): string[] {
  return names.filter(isAutoBackupName).sort().reverse();
}

/** Welke automatische backups weg mogen: alles behalve de `keep` nieuwste. */
export function namesToPrune(names: string[], keep = AUTO_KEEP): string[] {
  return sortNewestFirst(names).slice(keep);
}
