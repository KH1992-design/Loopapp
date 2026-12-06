import { addDays, mondayOf } from './dates';
import type { SkipReason, Workout } from './types';

// Trainingen verplaatsen en schrappen (bv. bij ziekte).

export const SKIP_LABELS: Record<SkipReason, { label: string; emoji: string }> = {
  ziek: { label: 'Ziek', emoji: '🤒' },
  blessure: { label: 'Blessure', emoji: '🩹' },
  andere: { label: 'Andere reden', emoji: '🚫' },
};

/** Trainingen die nog kunnen verschuiven of geschrapt worden. */
export function isOpen(w: Workout): boolean {
  return (w.status === 'gepland' || w.status === 'gemist') && w.type !== 'extra';
}

export function canMove(w: Workout): boolean {
  return isOpen(w) && w.type !== 'wedstrijd' && w.type !== 'voorbereiding';
}

export function canSkip(w: Workout): boolean {
  return isOpen(w) && w.type !== 'wedstrijd';
}

/** Voorgestelde datums: de rest van de eigen week en de week erna, niet in het verleden. */
export function moveSuggestions(w: Workout, today: string, raceDate: string | null): string[] {
  const start = mondayOf(w.date);
  const out: string[] = [];
  for (let i = 0; i < 14; i++) {
    const d = addDays(start, i);
    if (d === w.date || d < today) continue;
    if (raceDate && d >= raceDate) continue;
    out.push(d);
  }
  return out;
}

export function validateMove(w: Workout, newDate: string, today: string, raceDate: string | null): string | null {
  if (!canMove(w)) return 'Deze training kan niet verplaatst worden.';
  if (newDate < today) return 'Kies een datum vanaf vandaag.';
  if (raceDate && newDate >= raceDate) return 'Kies een datum vóór je doelwedstrijd.';
  if (newDate === w.date) return 'Dat is dezelfde dag.';
  return null;
}

/** Andere (open of geplande) training op die dag, waarmee gewisseld kan worden. */
export function conflictOn(workouts: Workout[], w: Workout, date: string): Workout | null {
  return (
    workouts.find(
      (o) =>
        o.id !== w.id && o.date === date && o.type !== 'extra' && o.status !== 'vervallen' && o.status !== 'geschrapt',
    ) ?? null
  );
}

/** Ids van de trainingen die in een periode geschrapt worden (doelwedstrijd nooit). */
export function skipRangeIds(workouts: Workout[], from: string, to: string): number[] {
  return workouts.filter((w) => canSkip(w) && w.date >= from && w.date <= to).map((w) => w.id);
}

export const COMEBACK_DAYS = 7;

/**
 * Herstart na ziekte of blessure: als er binnen 10 dagen 2 of meer trainingen
 * om die reden geschrapt zijn, wordt de week erna lichter.
 */
export function comebackWindow(workouts: Workout[]): { from: string; until: string } | null {
  const sick = workouts
    .filter((w) => w.status === 'geschrapt' && (w.skipReason === 'ziek' || w.skipReason === 'blessure'))
    .map((w) => w.date)
    .sort();
  if (sick.length < 2) return null;
  const last = sick[sick.length - 1];
  const recent = sick.filter((d) => d >= addDays(last, -10));
  if (recent.length < 2) return null;
  return { from: last, until: addDays(last, COMEBACK_DAYS) };
}
