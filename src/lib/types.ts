export type Level = 'beginner' | 'gemiddeld' | 'gevorderd';

export type Phase = 'basis' | 'opbouw' | 'piek' | 'afbouw';

export type WorkoutType = 'rustig' | 'tempo' | 'interval' | 'lang' | 'wedstrijd' | 'voorbereiding' | 'extra';

// 'vervallen' = vervangen door een voorbereidingswedstrijd (verborgen, telt niet als gemist)
// 'geschrapt' = zelf geschrapt, bv. door ziekte (zichtbaar, telt niet als gemist)
export type WorkoutStatus = 'gepland' | 'gedaan' | 'gemist' | 'vervallen' | 'geschrapt';

export type SkipReason = 'ziek' | 'blessure' | 'andere';

export interface Goal {
  id: number;
  name: string;
  distanceKm: number;
  raceDate: string; // JJJJ-MM-DD
  startDate: string; // JJJJ-MM-DD
  daysPerWeek: number; // 3..6
  runDays?: number[]; // gekozen weekdagen, 0 = maandag ... 6 = zondag
  longRunDay?: number; // weekdag van de lange duurloop
  level: Level;
  refDistanceKm: number | null; // recente prestatie (optioneel)
  refTimeSec: number | null;
  weeklyKm: number; // huidig weekvolume
  active: boolean;
  createdAt: string;
}

export interface Workout {
  id: number;
  goalId: number | null; // null = losse loop zonder doel
  date: string;
  week: number; // 1..n, 0 voor losse lopen
  phase: Phase | null;
  type: WorkoutType;
  title: string;
  description: string;
  baseDistanceKm: number; // oorspronkelijk geplande afstand
  basePace: number | null; // oorspronkelijk doeltempo in sec/km
  status: WorkoutStatus;
  actualDistanceKm: number | null;
  actualTimeSec: number | null;
  effort: number | null; // 1..10
  note: string | null;
  loggedTargetPace: number | null; // doeltempo zoals getoond bij het invoeren
  loggedPlannedKm: number | null; // geplande afstand zoals getoond bij het invoeren
  loggedAt: string | null;
  adjustedBy?: number | null; // id van de voorbereidingswedstrijd die deze training aanpaste
  original?: string | null; // JSON van de training vóór die aanpassing (om terug te zetten)
  skipReason?: SkipReason | null; // reden bij een geschrapte training
  movedFrom?: string | null; // oorspronkelijke datum als de training verplaatst is
}

/** Een training zoals de app hem nu wil (zonder id/goal/status-velden). */
export interface PlannedWorkout {
  date: string;
  week: number;
  phase: Phase;
  type: WorkoutType;
  title: string;
  description: string;
  baseDistanceKm: number;
  basePace: number | null;
}

export interface GoalInput {
  name: string;
  distanceKm: number;
  raceDate: string;
  startDate: string;
  daysPerWeek: number;
  runDays?: number[];
  longRunDay?: number;
  level: Level;
  refDistanceKm: number | null;
  refTimeSec: number | null;
  weeklyKm: number;
}
