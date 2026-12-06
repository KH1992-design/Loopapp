import { addDays, daysBetween, mondayOf } from './dates';
import type { Phase, Workout, WorkoutType } from './types';

// Een voorbereidingswedstrijd ("tune-up") in een bestaand plan zetten.
//  - trainingen op dezelfde dag vervallen;
//  - de dag ervoor wordt een kort, rustig loopje ("losse benen");
//  - zware trainingen in de 2 dagen erna worden een rustige herstelloop;
//  - bij een wedstrijd van 10 km of meer telt de wedstrijd als lange duurloop
//    van die week: de lange duurloop wordt een korte herstelloop.
// Alles wat verandert, krijgt een kopie van het origineel mee, zodat het bij
// het verwijderen van de wedstrijd exact terug kan.

export interface TuneUpInput {
  name: string;
  date: string;
  distanceKm: number;
}

export interface WorkoutPatch {
  id: number;
  hide?: boolean; // status 'vervallen'
  type?: WorkoutType;
  title?: string;
  description?: string;
  baseDistanceKm?: number;
  basePace?: number | null;
  reason: string; // uitleg voor de gebruiker
}

export interface TuneUpPlan {
  workout: {
    date: string;
    week: number;
    phase: Phase | null;
    type: 'voorbereiding';
    title: string;
    description: string;
    baseDistanceKm: number;
    basePace: number | null;
  };
  patches: WorkoutPatch[];
}

const QUALITY: WorkoutType[] = ['tempo', 'interval'];

/** Verwacht wedstrijdtempo op een andere afstand, afgeleid van het doeltempo (Riegel). */
export function tuneUpPace(raceBasePace: number, raceKm: number, tuneKm: number): number {
  const raceTime = raceBasePace * raceKm;
  return (raceTime * Math.pow(tuneKm / raceKm, 1.06)) / tuneKm;
}

/** Controleert de invoer. Geeft een foutmelding of null. */
export function validateTuneUp(workouts: Workout[], input: TuneUpInput, today: string): string | null {
  const race = workouts.find((w) => w.type === 'wedstrijd');
  if (!race) return 'Je plan heeft geen doelwedstrijd.';
  if (!input.distanceKm || input.distanceKm <= 0) return 'Vul een geldige afstand in.';
  if (input.date < today) return 'De datum ligt in het verleden.';
  if (daysBetween(input.date, race.date) < 7) {
    return 'Plan een voorbereidingswedstrijd minstens een week vóór je doelwedstrijd.';
  }
  if (input.distanceKm > race.baseDistanceKm) {
    return 'Een voorbereidingswedstrijd is best niet langer dan je doelwedstrijd.';
  }
  if (
    workouts.some(
      (w) => w.type === 'voorbereiding' && w.status !== 'vervallen' && Math.abs(daysBetween(w.date, input.date)) < 7,
    )
  ) {
    return 'Er staat al een voorbereidingswedstrijd binnen een week van die datum.';
  }
  return null;
}

const round05 = (km: number) => Math.max(2, Math.round(km * 2) / 2);

export function planTuneUp(workouts: Workout[], input: TuneUpInput): TuneUpPlan {
  const race = workouts.find((w) => w.type === 'wedstrijd');
  const active = workouts.filter((w) => w.status === 'gepland' && w.type !== 'wedstrijd' && w.type !== 'voorbereiding');
  const sameWeek = workouts.filter((w) => mondayOf(w.date) === mondayOf(input.date) && w.phase);
  const patches: WorkoutPatch[] = [];
  const touched = new Set<number>();

  // Zelfde dag: vervalt
  active
    .filter((w) => w.date === input.date)
    .forEach((w) => {
      patches.push({ id: w.id, hide: true, reason: 'vervalt (wedstrijddag)' });
      touched.add(w.id);
    });

  // Dag ervoor: kort en rustig
  active
    .filter((w) => w.date === addDays(input.date, -1) && !touched.has(w.id))
    .forEach((w) => {
      const km = Math.min(w.baseDistanceKm, 4);
      patches.push({
        id: w.id,
        type: 'rustig',
        title: 'Losse benen',
        description: 'Kort en heel rustig, met eventueel 3 korte versnellingen. Morgen is het wedstrijd!',
        baseDistanceKm: round05(km),
        reason: `wordt een kort loopje van ${String(round05(km)).replace('.', ',')} km`,
      });
      touched.add(w.id);
    });

  // 1-2 dagen erna: zware trainingen worden herstel
  active
    .filter((w) => w.date > input.date && w.date <= addDays(input.date, 2) && !touched.has(w.id))
    .filter((w) => QUALITY.includes(w.type) || w.type === 'lang')
    .forEach((w) => {
      const km = round05(w.baseDistanceKm * 0.6);
      patches.push({
        id: w.id,
        type: 'rustig',
        title: 'Herstelloop',
        description: 'Heel rustig herstellen na je wedstrijd. Luister naar je benen.',
        baseDistanceKm: km,
        reason: `wordt een herstelloop van ${String(km).replace('.', ',')} km`,
      });
      touched.add(w.id);
    });

  // Lange wedstrijd: de lange duurloop van die week wordt korter
  if (input.distanceKm >= 10) {
    active
      .filter((w) => w.type === 'lang' && mondayOf(w.date) === mondayOf(input.date) && !touched.has(w.id))
      .forEach((w) => {
        const km = round05(w.baseDistanceKm * 0.5);
        patches.push({
          id: w.id,
          type: 'rustig',
          title: 'Rustige duurloop',
          description: 'Je wedstrijd telt deze week als lange duurloop. Vandaag dus rustig en korter.',
          baseDistanceKm: km,
          reason: `wordt korter (${String(km).replace('.', ',')} km): de wedstrijd telt als lange duurloop`,
        });
        touched.add(w.id);
      });
  }

  const ref = sameWeek[0];
  const week = ref?.week ?? 0;
  const pace = race && race.basePace ? tuneUpPace(race.basePace, race.baseDistanceKm, input.distanceKm) : null;
  return {
    workout: {
      date: input.date,
      week,
      phase: ref?.phase ?? null,
      type: 'voorbereiding',
      title: input.name.trim() || 'Voorbereidingswedstrijd',
      description:
        'Een generale repetitie! Loop stevig maar gecontroleerd en test je wedstrijdroutine: ontbijt, schoenen, opwarming. Je tijd stuurt je tempo’s bij.',
      baseDistanceKm: input.distanceKm,
      basePace: pace,
    },
    patches,
  };
}

/** Snapshot van wat een patch kan veranderen, om later terug te zetten. */
export function snapshot(w: Workout): string {
  return JSON.stringify({
    status: w.status,
    type: w.type,
    title: w.title,
    description: w.description,
    baseDistanceKm: w.baseDistanceKm,
    basePace: w.basePace,
  });
}

export function applyPatch(w: Workout, p: WorkoutPatch, tuneUpId: number): Workout {
  return {
    ...w,
    status: p.hide ? 'vervallen' : w.status,
    type: p.type ?? w.type,
    title: p.title ?? w.title,
    description: p.description ?? w.description,
    baseDistanceKm: p.baseDistanceKm ?? w.baseDistanceKm,
    basePace: p.type ? (p.type === 'rustig' ? restPace(w) : w.basePace) : w.basePace,
    adjustedBy: tuneUpId,
    original: w.original ?? snapshot(w),
  };
}

/** Rustig tempo afleiden uit het oorspronkelijke tempo (zelfde verhoudingen als in plan.ts). */
function restPace(w: Workout): number | null {
  if (w.basePace == null) return null;
  if (w.type === 'tempo') return w.basePace * (1.25 / 1.08);
  if (w.type === 'interval') return w.basePace * (1.25 / 0.98);
  if (w.type === 'lang') return w.basePace * (1.25 / 1.28);
  return w.basePace;
}

/** Zet een aangepaste training terug naar het origineel. */
export function restore(w: Workout): Workout {
  if (!w.original) return w;
  // Al ingevoerd? Dan blijft de training zoals hij gelopen is.
  if (w.status === 'gedaan') return { ...w, adjustedBy: null, original: null };
  const o = JSON.parse(w.original);
  return { ...w, ...o, adjustedBy: null, original: null };
}
