import { addDays, daysBetween, mondayOf, toUtc } from './dates';
import type { GoalInput, Level, Phase, PlannedWorkout, WorkoutType } from './types';

// ---------------------------------------------------------------------------
// Niveau en tempo's
// ---------------------------------------------------------------------------

/** Geschatte 5 km-tijd (sec) per niveau als er geen recente prestatie is. */
const LEVEL_5K: Record<Level, number> = {
  beginner: 35 * 60,
  gemiddeld: 28 * 60,
  gevorderd: 22 * 60,
};

/** Formule van Riegel: voorspelt een tijd op een andere afstand. */
export function riegel(timeSec: number, fromKm: number, toKm: number): number {
  return timeSec * Math.pow(toKm / fromKm, 1.06);
}

export function fiveKEquivalent(input: Pick<GoalInput, 'level' | 'refDistanceKm' | 'refTimeSec'>): number {
  if (input.refDistanceKm && input.refTimeSec) {
    return riegel(input.refTimeSec, input.refDistanceKm, 5);
  }
  return LEVEL_5K[input.level];
}

export interface Paces {
  rustig: number;
  lang: number;
  tempo: number;
  interval: number;
  wedstrijd: number;
}

/** Trainingstempo's in sec/km, afgeleid van de 5 km-equivalente tijd. */
export function pacesFor(fiveKSec: number, goalKm: number): Paces {
  const p5 = fiveKSec / 5;
  return {
    rustig: p5 * 1.25,
    lang: p5 * 1.28,
    tempo: p5 * 1.08,
    interval: p5 * 0.98,
    wedstrijd: riegel(fiveKSec, 5, goalKm) / goalKm,
  };
}

export function predictedTime(input: GoalInput): number {
  return riegel(fiveKEquivalent(input), 5, input.distanceKm);
}

// ---------------------------------------------------------------------------
// Opbouw van het schema
// ---------------------------------------------------------------------------

export const MIN_WEEKS = 3;
export const MAX_WEEKS = 30;

/** Aantal (kalender)weken van de week van de start tot en met de week van de wedstrijd. */
export function weeksUntil(startDate: string, raceDate: string): number {
  return Math.floor(daysBetween(mondayOf(startDate), mondayOf(raceDate)) / 7) + 1;
}

function round05(km: number): number {
  return Math.max(0, Math.round(km * 2) / 2);
}

function taperWeeks(goalKm: number, totalWeeks: number): number {
  const wanted = goalKm <= 10 ? 1 : goalKm <= 21.1 ? 2 : 3;
  return Math.max(1, Math.min(wanted, Math.floor(totalWeeks / 3)));
}

export function phasesFor(totalWeeks: number, goalKm: number): Phase[] {
  const taper = taperWeeks(goalKm, totalWeeks);
  const rest = totalWeeks - taper;
  const piek = Math.max(rest >= 3 ? 1 : 0, Math.round(rest * 0.2));
  const opbouw = Math.max(rest >= 2 ? 1 : 0, Math.round(rest * 0.4));
  const basis = Math.max(0, rest - piek - opbouw);
  return [
    ...Array<Phase>(basis).fill('basis'),
    ...Array<Phase>(opbouw).fill('opbouw'),
    ...Array<Phase>(piek).fill('piek'),
    ...Array<Phase>(taper).fill('afbouw'),
  ];
}

/** Gewenst piekvolume per week (km) voor een doelafstand. */
function peakTarget(goalKm: number, daysPerWeek: number): number {
  const base = goalKm * 1.6 + 15;
  const perDayCap = daysPerWeek * 16;
  return Math.min(base, perDayCap, 95);
}

function longRunCap(goalKm: number): number {
  if (goalKm <= 5) return 10;
  if (goalKm <= 10) return 14;
  if (goalKm <= 21.1) return Math.min(22, goalKm + 1);
  return 32;
}

/** Weekvolumes: max. +10% per week, elke 4e week een rustweek, daarna afbouw. */
export function weeklyVolumes(input: GoalInput, phases: Phase[]): number[] {
  const n = input.daysPerWeek;
  const start = Math.max(input.weeklyKm, n * 3, 8);
  const target = Math.max(start, peakTarget(input.distanceKm, n));
  const volumes: number[] = [];
  let current = start;
  let lastBuild = start;
  phases.forEach((phase, i) => {
    if (phase === 'afbouw') {
      const taperIndex = i - phases.indexOf('afbouw');
      const taperTotal = phases.length - phases.indexOf('afbouw');
      const isRaceWeek = i === phases.length - 1;
      const factor = isRaceWeek ? 0.5 : taperTotal - taperIndex === 2 ? 0.7 : 0.8;
      volumes.push(lastBuild * factor);
      return;
    }
    const weekNo = i + 1;
    if (weekNo % 4 === 0 && i > 0) {
      volumes.push(lastBuild * 0.8); // rustweek
      return;
    }
    if (i > 0) current = Math.min(target, lastBuild * 1.1);
    lastBuild = current;
    volumes.push(current);
  });
  return volumes;
}

/** Standaard loopdagen (0 = ma ... 6 = zo) als je zelf geen dagen kiest. */
export function runDays(daysPerWeek: number): number[] {
  switch (daysPerWeek) {
    case 3:
      return [1, 3, 6];
    case 4:
      return [1, 3, 4, 6];
    case 5:
      return [0, 1, 3, 4, 6];
    default:
      return [0, 1, 2, 3, 4, 6];
  }
}

/** Standaard dag voor de lange duurloop: zondag, anders zaterdag, anders de laatste loopdag. */
export function defaultLongDay(days: number[]): number {
  if (days.includes(6)) return 6;
  if (days.includes(5)) return 5;
  return Math.max(...days);
}

/** Afstand in dagen tussen twee weekdagen, rond de week heen (zo -> ma = 1). */
function dayGap(a: number, b: number): number {
  const d = Math.abs(a - b);
  return Math.min(d, 7 - d);
}

/**
 * Kiest de dagen voor de zware trainingen: nooit vlak voor of na de lange
 * duurloop en nooit twee zware dagen na elkaar, zolang dat kan.
 */
export function qualityDays(days: number[], longDay: number): number[] {
  const others = days.filter((d) => d !== longDay).sort((a, b) => a - b);
  const pick = (taken: number[], strict: boolean) =>
    others.find(
      (d) => !taken.includes(d) && taken.every((t) => dayGap(t, d) > 1) && (!strict || dayGap(d, longDay) > 1),
    );
  const first = pick([], true) ?? pick([], false) ?? others[0];
  const result = first != null ? [first] : [];
  if (others.length >= 3) {
    const second = pick(result, true) ?? pick(result, false);
    if (second != null) result.push(second);
  }
  return result;
}

/** Welke soorten trainingen in een week, in dezelfde volgorde als `days`. */
function weekTypes(phase: Phase, days: number[], longDay: number, weekNo: number): WorkoutType[] {
  const types: WorkoutType[] = days.map((d) => (d === longDay ? 'lang' : 'rustig'));
  const [d1, d2] = qualityDays(days, longDay);
  const q1 = d1 != null ? days.indexOf(d1) : -1;
  const q2 = d2 != null ? days.indexOf(d2) : -1;
  if (q1 < 0) return types;
  if (phase === 'basis') {
    if (weekNo % 2 === 0) types[q1] = 'tempo';
  } else if (phase === 'opbouw') {
    types[q1] = 'tempo';
    if (q2 >= 0) types[q2] = 'interval';
  } else if (phase === 'piek') {
    types[q1] = 'interval';
    if (q2 >= 0) types[q2] = 'tempo';
    else if (weekNo % 2 === 0) types[q1] = 'tempo';
  } else {
    types[q1] = 'tempo';
  }
  return types;
}

/** Controleert gekozen loopdagen. Geeft een foutmelding of null. */
export function validateRunDays(days: number[], longDay: number): string | null {
  if (days.length < 3) return 'Kies minstens 3 loopdagen.';
  if (days.length > 6) return 'Kies hoogstens 6 loopdagen: één rustdag per week is echt nodig.';
  if (!days.includes(longDay)) return 'De lange duurloop moet op een van je loopdagen vallen.';
  return null;
}

const TITLES: Record<WorkoutType, string> = {
  rustig: 'Rustige duurloop',
  tempo: 'Tempoloop',
  interval: 'Intervaltraining',
  lang: 'Lange duurloop',
  wedstrijd: 'Wedstrijddag!',
  voorbereiding: 'Voorbereidingswedstrijd',
  extra: 'Losse loop',
};

function describe(type: WorkoutType, km: number, goalKm: number): string {
  switch (type) {
    case 'rustig':
      return 'Ontspannen lopen op een tempo waarbij je nog makkelijk kunt praten.';
    case 'lang':
      return 'Rustig en gelijkmatig. Neem water mee als het langer dan een uur duurt.';
    case 'tempo': {
      const core = Math.max(1, round05(km - 3));
      return `1,5 km inlopen, ${String(core).replace('.', ',')} km op tempo (stevig maar vol te houden), 1,5 km uitlopen.`;
    }
    case 'interval': {
      const rep = goalKm <= 10 ? 400 : 800;
      const reps = Math.max(4, Math.min(12, Math.round(((km - 3) * 1000) / (rep * 1.5))));
      return `1,5 km inlopen, ${reps} × ${rep} m snel met telkens 200 m wandelen of dribbelen, 1,5 km uitlopen.`;
    }
    case 'wedstrijd':
      return 'Geniet ervan! Start rustig en hou je wedstrijdtempo vast. Jij kunt dit!';
    default:
      return '';
  }
}

export interface PlanResult {
  workouts: PlannedWorkout[];
  totalWeeks: number;
  paces: Paces;
  predictedSec: number;
}

export function generatePlan(input: GoalInput): PlanResult {
  const totalWeeks = weeksUntil(input.startDate, input.raceDate);
  if (toUtc(input.raceDate) <= toUtc(input.startDate)) {
    throw new Error('De wedstrijddatum moet na vandaag liggen.');
  }
  if (totalWeeks < MIN_WEEKS) {
    throw new Error(`Plan minstens ${MIN_WEEKS} weken vooruit.`);
  }
  if (totalWeeks > MAX_WEEKS) {
    throw new Error(`Een schema kan maximaal ${MAX_WEEKS} weken lang zijn.`);
  }
  const days = [...(input.runDays?.length ? input.runDays : runDays(input.daysPerWeek))].sort((a, b) => a - b);
  const longDay = input.longRunDay != null && days.includes(input.longRunDay) ? input.longRunDay : defaultLongDay(days);
  const daysError = validateRunDays(days, longDay);
  if (daysError) throw new Error(daysError);
  const fiveK = fiveKEquivalent(input);
  const paces = pacesFor(fiveK, input.distanceKm);
  const phases = phasesFor(totalWeeks, input.distanceKm);
  const volumes = weeklyVolumes({ ...input, daysPerWeek: days.length }, phases);
  const firstMonday = mondayOf(input.startDate);
  const workouts: PlannedWorkout[] = [];

  phases.forEach((phase, i) => {
    const weekNo = i + 1;
    const monday = addDays(firstMonday, i * 7);
    const isRaceWeek = weekNo === totalWeeks;
    const volume = volumes[i];

    if (isRaceWeek) {
      const raceDay = daysBetween(monday, input.raceDate);
      // Twee korte rustige loopjes eerder in de week, dan de wedstrijd.
      const before = days.filter((d) => d < raceDay - 1).slice(0, 2);
      const easyKm = round05(Math.max(3, Math.min(6, volume * 0.2)));
      before.forEach((d, idx) => {
        const date = addDays(monday, d);
        if (date < input.startDate) return;
        const type: WorkoutType = idx === 0 && before.length > 1 ? 'tempo' : 'rustig';
        const km = type === 'tempo' ? Math.max(4, easyKm) : easyKm;
        workouts.push({
          date,
          week: weekNo,
          phase,
          type,
          title: type === 'tempo' ? 'Korte opfrisser' : TITLES.rustig,
          description:
            type === 'tempo'
              ? 'Rustig lopen met 4 × 1 minuut op wedstrijdtempo. Fris blijven is nu het doel.'
              : describe('rustig', km, input.distanceKm),
          baseDistanceKm: km,
          basePace: paces.rustig,
        });
      });
      workouts.push({
        date: input.raceDate,
        week: weekNo,
        phase,
        type: 'wedstrijd',
        title: TITLES.wedstrijd,
        description: describe('wedstrijd', input.distanceKm, input.distanceKm),
        baseDistanceKm: input.distanceKm,
        basePace: paces.wedstrijd,
      });
      return;
    }

    const types = weekTypes(phase, days, longDay, weekNo);
    const longKm = round05(Math.min(longRunCap(input.distanceKm), Math.max(5, volume * 0.33)));
    const fixed: Record<number, number> = {};
    let used = longKm;
    types.forEach((t, idx) => {
      if (t === 'tempo') fixed[idx] = round05(Math.max(5, volume * 0.2));
      if (t === 'interval') fixed[idx] = round05(Math.max(5, volume * 0.18));
      if (fixed[idx]) used += fixed[idx];
    });
    const easyCount = types.filter((t) => t === 'rustig').length;
    const easyKm = easyCount > 0 ? round05(Math.max(3, Math.min(longKm * 0.85, (volume - used) / easyCount))) : 0;

    types.forEach((type, idx) => {
      const date = addDays(monday, days[idx]);
      if (date < input.startDate) return; // dagen vóór de start overslaan
      const km = type === 'lang' ? longKm : type === 'rustig' ? easyKm : fixed[idx];
      workouts.push({
        date,
        week: weekNo,
        phase,
        type,
        title: TITLES[type],
        description: describe(type, km, input.distanceKm),
        baseDistanceKm: km,
        basePace: paces[type as keyof Paces],
      });
    });
  });

  return { workouts, totalWeeks, paces, predictedSec: riegel(fiveK, 5, input.distanceKm) };
}

export const PHASE_LABELS: Record<Phase, { label: string; emoji: string }> = {
  basis: { label: 'Basis', emoji: '🌱' },
  opbouw: { label: 'Opbouw', emoji: '🧱' },
  piek: { label: 'Piek', emoji: '⛰️' },
  afbouw: { label: 'Afbouw', emoji: '🏁' },
};

export const TYPE_STYLE: Record<WorkoutType, { emoji: string; color: string }> = {
  rustig: { emoji: '🐢', color: '#4ECDC4' },
  lang: { emoji: '🦒', color: '#7B61FF' },
  tempo: { emoji: '🔥', color: '#FF6B35' },
  interval: { emoji: '⚡', color: '#FF3D7F' },
  wedstrijd: { emoji: '🏆', color: '#FFB800' },
  voorbereiding: { emoji: '🏅', color: '#2EC27E' },
  extra: { emoji: '✨', color: '#3BA4FF' },
};
