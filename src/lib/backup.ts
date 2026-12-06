import type { Goal, Workout } from './types';

export const BACKUP_APP = 'loopmaatje';
export const BACKUP_VERSION = 1;

export interface BackupData {
  app: typeof BACKUP_APP;
  version: number;
  exportedAt: string;
  goals: Goal[];
  workouts: Workout[];
}

export function createBackup(goals: Goal[], workouts: Workout[], now = new Date()): BackupData {
  return { app: BACKUP_APP, version: BACKUP_VERSION, exportedAt: now.toISOString(), goals, workouts };
}

export function backupFileName(now = new Date()): string {
  const d = now.toISOString().slice(0, 10);
  return `loopmaatje-backup-${d}.json`;
}

const isDate = (v: unknown) => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v);
const isNum = (v: unknown) => typeof v === 'number' && isFinite(v);
const isNumOrNull = (v: unknown) => v === null || isNum(v);
const isStrOrNull = (v: unknown) => v === null || typeof v === 'string';

/**
 * Controleert een ingelezen backupbestand. Geeft de gegevens terug of gooit
 * een fout met een begrijpelijke (Nederlandse) uitleg.
 */
export function parseBackup(text: string): BackupData {
  let data: any;
  try {
    data = JSON.parse(text);
  } catch {
    throw new Error('Dit bestand is geen geldige backup (geen leesbare JSON).');
  }
  if (!data || data.app !== BACKUP_APP) {
    throw new Error('Dit bestand is geen backup van Loopmaatje.');
  }
  if (!isNum(data.version) || data.version > BACKUP_VERSION) {
    throw new Error('Deze backup komt van een nieuwere versie van de app. Werk de app eerst bij.');
  }
  if (!Array.isArray(data.goals) || !Array.isArray(data.workouts)) {
    throw new Error('De backup is onvolledig.');
  }
  data.goals.forEach((g: any, i: number) => {
    const ok =
      isNum(g.id) &&
      typeof g.name === 'string' &&
      isNum(g.distanceKm) &&
      isDate(g.raceDate) &&
      isDate(g.startDate) &&
      isNum(g.daysPerWeek) &&
      ['beginner', 'gemiddeld', 'gevorderd'].includes(g.level) &&
      isNumOrNull(g.refDistanceKm) &&
      isNumOrNull(g.refTimeSec) &&
      isNum(g.weeklyKm) &&
      (g.runDays === undefined ||
        (Array.isArray(g.runDays) &&
          g.runDays.every((d: unknown) => Number.isInteger(d) && (d as number) >= 0 && (d as number) <= 6))) &&
      (g.longRunDay === undefined || (Number.isInteger(g.longRunDay) && g.longRunDay >= 0 && g.longRunDay <= 6)) &&
      typeof g.active === 'boolean';
    if (!ok) throw new Error(`Doel ${i + 1} in de backup is beschadigd.`);
  });
  const goalIds = new Set(data.goals.map((g: Goal) => g.id));
  data.workouts.forEach((w: any, i: number) => {
    const ok =
      isNum(w.id) &&
      (w.goalId === null || goalIds.has(w.goalId)) &&
      isDate(w.date) &&
      isNum(w.week) &&
      ['rustig', 'tempo', 'interval', 'lang', 'wedstrijd', 'voorbereiding', 'extra'].includes(w.type) &&
      ['gepland', 'gedaan', 'gemist', 'vervallen', 'geschrapt'].includes(w.status) &&
      (w.skipReason == null || ['ziek', 'blessure', 'andere'].includes(w.skipReason)) &&
      (w.movedFrom == null || isDate(w.movedFrom)) &&
      (w.adjustedBy == null || isNum(w.adjustedBy)) &&
      (w.original == null || typeof w.original === 'string') &&
      typeof w.title === 'string' &&
      isNum(w.baseDistanceKm) &&
      isNumOrNull(w.basePace) &&
      isNumOrNull(w.actualDistanceKm) &&
      isNumOrNull(w.actualTimeSec) &&
      isNumOrNull(w.effort) &&
      isStrOrNull(w.note);
    if (!ok) throw new Error(`Training ${i + 1} in de backup is beschadigd.`);
  });
  return data as BackupData;
}
