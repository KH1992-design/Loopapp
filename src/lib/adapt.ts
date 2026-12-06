import { addDays, mondayOf } from './dates';
import { comebackWindow } from './reschedule';
import type { Workout, WorkoutType } from './types';

// Het plan wordt bijgestuurd met twee factoren:
//  - paceFactor  < 1 = sneller tempo, > 1 = trager tempo
//  - volumeFactor < 1 = kortere afstanden
// Ze worden altijd opnieuw berekend uit alle ingevoerde trainingen, zodat het
// aanpassen of wissen van een training het plan correct terugzet.

export interface Adjustment {
  paceFactor: number;
  volumeFactor: number;
  messages: AdjustMessage[];
  /** Lichtere herstartweek na ziekte of blessure */
  comeback?: { from: string; until: string } | null;
}

export const COMEBACK_KM = 0.7;
export const COMEBACK_PACE = 1.05;

export const EMPTY_ADJUSTMENT: Adjustment = { paceFactor: 1, volumeFactor: 1, messages: [], comeback: null };

export interface AdjustMessage {
  date: string;
  emoji: string;
  text: string;
}

const EXPECTED_EFFORT: Record<WorkoutType, number> = {
  rustig: 4,
  lang: 5,
  tempo: 7,
  interval: 8,
  wedstrijd: 9,
  voorbereiding: 9,
  extra: 5,
};

const BLOCK = 3; // beoordeel telkens per 3 ingevoerde trainingen
const PACE_MIN = 0.9;
const PACE_MAX = 1.15;
const VOL_MIN = 0.7;
const VOL_MAX = 1.0;

/** Score per training: +1 = ging vlot, 0 = zoals gepland, -1 = te zwaar. */
export function scoreWorkout(w: Workout): number {
  if (w.status !== 'gedaan' || w.type === 'extra' || w.type === 'wedstrijd' || w.type === 'voorbereiding') return 0;
  const planned = w.loggedPlannedKm ?? w.baseDistanceKm;
  const target = w.loggedTargetPace ?? w.basePace;
  const effort = w.effort ?? EXPECTED_EFFORT[w.type];
  const expected = EXPECTED_EFFORT[w.type];
  let score = 0;

  if (w.actualDistanceKm != null && planned > 0 && w.actualDistanceKm / planned < 0.8) {
    score -= 1;
  }
  if (target && w.actualTimeSec && w.actualDistanceKm) {
    const ratio = w.actualTimeSec / w.actualDistanceKm / target;
    if (ratio <= 0.97 && effort <= expected) score += 1;
    else if (ratio >= 1.06) score -= 1;
  }
  if (effort >= expected + 2) score -= 1;
  else if (effort <= expected - 2 && score === 0) score += 0.5;

  return Math.max(-1, Math.min(1, score));
}

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const byDate = (a: Workout, b: Workout) => (a.date < b.date ? -1 : a.date > b.date ? 1 : a.id - b.id);

export function computeAdjustment(workouts: Workout[], today: string): Adjustment {
  let paceFactor = 1;
  let volumeFactor = 1;
  const messages: AdjustMessage[] = [];

  const isRace = (w: Workout) => w.type === 'wedstrijd' || w.type === 'voorbereiding';
  const done = workouts.filter((w) => w.status === 'gedaan' && w.type !== 'extra' && !isRace(w)).sort(byDate);

  // Tijdlijn: blokken van 3 trainingen en ingevoerde voorbereidingswedstrijden.
  type Event = { date: string; order: number; block?: Workout[]; race?: Workout };
  const events: Event[] = [];
  for (let i = BLOCK; i <= done.length; i += BLOCK) {
    const block = done.slice(i - BLOCK, i);
    const last = block[block.length - 1];
    events.push({ date: last.date, order: last.id, block });
  }
  workouts
    .filter(
      (w) => w.type === 'voorbereiding' && w.status === 'gedaan' && w.actualTimeSec && w.actualDistanceKm && w.basePace,
    )
    .forEach((w) => events.push({ date: w.date, order: w.id, race: w }));
  events.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : a.order - b.order));

  for (const ev of events) {
    if (ev.race) {
      // 1a) Een voorbereidingswedstrijd is de beste meting van je vorm: het tempo
      //     wordt rechtstreeks op dat resultaat afgestemd.
      const w = ev.race;
      const ratio = w.actualTimeSec! / w.actualDistanceKm! / w.basePace!;
      const before = paceFactor;
      paceFactor = clamp(ratio, PACE_MIN, PACE_MAX);
      const faster = paceFactor < before - 0.005;
      const slower = paceFactor > before + 0.005;
      messages.push({
        date: ev.date,
        emoji: '🏅',
        text: faster
          ? 'Sterke voorbereidingswedstrijd! Je tempo’s zijn aangepast aan je nieuwe vorm.'
          : slower
            ? 'Voorbereidingswedstrijd verwerkt: je tempo’s zijn wat rustiger gezet. Elke wedstrijd is leerrijk!'
            : 'Voorbereidingswedstrijd verwerkt: je zit precies op schema. Top!',
      });
      continue;
    }
    // 1b) Tempo en volume op basis van blokken van 3 trainingen.
    const block = ev.block!;
    const avg = block.reduce((s, w) => s + scoreWorkout(w), 0) / BLOCK;
    const date = ev.date;
    if (avg >= 0.5) {
      const before = paceFactor;
      paceFactor = clamp(paceFactor * 0.98, PACE_MIN, PACE_MAX);
      volumeFactor = clamp(volumeFactor * 1.05, VOL_MIN, VOL_MAX);
      if (paceFactor !== before) {
        messages.push({ date, emoji: '🚀', text: 'Je loopt sterk! Je tempo’s zijn iets sneller gezet.' });
      }
    } else if (avg <= -0.5) {
      paceFactor = clamp(paceFactor * 1.03, PACE_MIN, PACE_MAX);
      volumeFactor = clamp(volumeFactor * 0.92, VOL_MIN, VOL_MAX);
      messages.push({
        date,
        emoji: '🫶',
        text: 'Het was even pittig. Tempo’s en afstanden zijn wat lichter gemaakt.',
      });
    } else if (volumeFactor < 1) {
      volumeFactor = clamp(volumeFactor * 1.04, VOL_MIN, VOL_MAX);
    }
  }

  // 2) Gemiste trainingen: per afgelopen week met 2 of meer gemiste trainingen
  //    wordt het volume tijdelijk lager gezet.
  const missedByWeek = new Map<string, number>();
  workouts
    .filter((w) => isMissed(w, today))
    .forEach((w) => {
      const wk = mondayOf(w.date);
      missedByWeek.set(wk, (missedByWeek.get(wk) ?? 0) + 1);
    });
  const recentLimit = addDays(mondayOf(today), -14);
  [...missedByWeek.entries()]
    .sort(([a], [b]) => (a < b ? -1 : 1))
    .forEach(([wk, count]) => {
      if (count >= 2 && wk >= recentLimit) {
        volumeFactor = clamp(volumeFactor * 0.9, VOL_MIN, VOL_MAX);
        messages.push({
          date: addDays(wk, 6),
          emoji: '🔄',
          text: `${count} trainingen gemist. Geen stress: de komende weken zijn iets rustiger.`,
        });
      }
    });

  // 3) Herstart na ziekte of blessure
  const comeback = comebackWindow(workouts);
  if (comeback && comeback.until >= today) {
    messages.push({
      date: comeback.from,
      emoji: '🤒',
      text: 'Beterschap! De week na je ziekte of blessure is lichter gemaakt, zodat je rustig kunt herstarten.',
    });
  }

  return {
    comeback,
    paceFactor: round3(paceFactor),
    volumeFactor: round3(volumeFactor),
    messages: messages.sort((a, b) => (a.date < b.date ? 1 : -1)),
  };
}

function round3(n: number) {
  return Math.round(n * 1000) / 1000;
}

/** Een geplande training in het verleden die niet is ingevoerd, telt als gemist. */
export function isMissed(w: Workout, today: string): boolean {
  return w.status === 'gemist' || (w.status === 'gepland' && w.date < today);
}

/** Valt deze training in de lichtere herstartweek? */
export function inComeback(w: Workout, adj: Adjustment): boolean {
  return !!adj.comeback && w.status === 'gepland' && w.date > adj.comeback.from && w.date <= adj.comeback.until;
}

export function effectiveStatus(w: Workout, today: string) {
  return isMissed(w, today) ? 'gemist' : w.status;
}

/** Afstand en tempo zoals de app ze nu toont. */
export function effectiveTargets(w: Workout, adj: Adjustment, today: string) {
  if (w.status === 'gedaan') {
    return { km: w.loggedPlannedKm ?? w.baseDistanceKm, pace: w.loggedTargetPace ?? w.basePace };
  }
  const isFuture = w.date >= today;
  if (!isFuture || w.type === 'extra') {
    return { km: w.baseDistanceKm, pace: w.basePace };
  }
  if (w.type === 'wedstrijd' || w.type === 'voorbereiding') {
    // De wedstrijdafstand blijft, het verwachte tempo beweegt mee.
    return { km: w.baseDistanceKm, pace: w.basePace != null ? w.basePace * adj.paceFactor : null };
  }
  const cb = adj.comeback && w.date > adj.comeback.from && w.date <= adj.comeback.until;
  const km = Math.max(2, Math.round(w.baseDistanceKm * adj.volumeFactor * (cb ? COMEBACK_KM : 1) * 2) / 2);
  const pace = w.basePace != null ? w.basePace * adj.paceFactor * (cb ? COMEBACK_PACE : 1) : null;
  return { km, pace };
}
