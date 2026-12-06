import type { SQLiteDatabase } from 'expo-sqlite';
import type { Goal, GoalInput, PlannedWorkout, SkipReason, Workout } from '../lib/types';
import { applyPatch, restore, type TuneUpPlan } from '../lib/tuneup';

export const DB_NAME = 'loopmaatje.db';
const DB_VERSION = 5;

/** Maakt of werkt de database bij. Wordt bij het opstarten aangeroepen. */
export async function migrate(db: SQLiteDatabase): Promise<void> {
  await db.execAsync('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;');
  const row = await db.getFirstAsync<{ user_version: number }>('PRAGMA user_version');
  let version = row?.user_version ?? 0;
  if (version >= DB_VERSION) return;

  if (version === 0) {
    await db.execAsync(`
      CREATE TABLE IF NOT EXISTS goals (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT NOT NULL,
        distance_km REAL NOT NULL,
        race_date TEXT NOT NULL,
        start_date TEXT NOT NULL,
        days_per_week INTEGER NOT NULL,
        level TEXT NOT NULL,
        ref_distance_km REAL,
        ref_time_sec INTEGER,
        weekly_km REAL NOT NULL,
        active INTEGER NOT NULL DEFAULT 1,
        created_at TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS workouts (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        goal_id INTEGER REFERENCES goals(id) ON DELETE CASCADE,
        date TEXT NOT NULL,
        week INTEGER NOT NULL,
        phase TEXT,
        type TEXT NOT NULL,
        title TEXT NOT NULL,
        description TEXT NOT NULL DEFAULT '',
        base_distance_km REAL NOT NULL,
        base_pace REAL,
        status TEXT NOT NULL DEFAULT 'gepland',
        actual_distance_km REAL,
        actual_time_sec INTEGER,
        effort INTEGER,
        note TEXT,
        logged_target_pace REAL,
        logged_planned_km REAL,
        logged_at TEXT
      );
      CREATE INDEX IF NOT EXISTS idx_workouts_goal_date ON workouts(goal_id, date);
    `);
    version = 1;
  }
  if (version === 1) {
    // Versie 2: zelf gekozen loopdagen en dag van de lange duurloop
    await db.execAsync(`
      ALTER TABLE goals ADD COLUMN run_days TEXT;
      ALTER TABLE goals ADD COLUMN long_run_day INTEGER;
    `);
    version = 2;
  }
  if (version === 2) {
    // Versie 3: instellingen (bv. de gekozen backupmap). Zit bewust niet in de backup zelf.
    await db.execAsync('CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT)');
    version = 3;
  }
  if (version === 3) {
    // Versie 4: voorbereidingswedstrijden (aangepaste trainingen onthouden hun origineel)
    await db.execAsync(`
      ALTER TABLE workouts ADD COLUMN adjusted_by INTEGER;
      ALTER TABLE workouts ADD COLUMN original TEXT;
    `);
    version = 4;
  }
  if (version === 4) {
    // Versie 5: trainingen schrappen (met reden) en verplaatsen
    await db.execAsync(`
      ALTER TABLE workouts ADD COLUMN skip_reason TEXT;
      ALTER TABLE workouts ADD COLUMN moved_from TEXT;
    `);
    version = 5;
  }
  // Toekomstige migraties: if (version === 5) { ...; version = 6; }

  await db.execAsync(`PRAGMA user_version = ${DB_VERSION}`);
}

// ---------------------------------------------------------------------------
// Omzetten tussen database-rijen en app-objecten
// ---------------------------------------------------------------------------

type GoalRow = {
  id: number;
  name: string;
  distance_km: number;
  race_date: string;
  start_date: string;
  days_per_week: number;
  level: Goal['level'];
  ref_distance_km: number | null;
  ref_time_sec: number | null;
  weekly_km: number;
  run_days: string | null;
  long_run_day: number | null;
  active: number;
  created_at: string;
};

type WorkoutRow = {
  id: number;
  goal_id: number | null;
  date: string;
  week: number;
  phase: Workout['phase'];
  type: Workout['type'];
  title: string;
  description: string;
  base_distance_km: number;
  base_pace: number | null;
  status: Workout['status'];
  actual_distance_km: number | null;
  actual_time_sec: number | null;
  effort: number | null;
  note: string | null;
  logged_target_pace: number | null;
  logged_planned_km: number | null;
  logged_at: string | null;
  adjusted_by: number | null;
  original: string | null;
  skip_reason: Workout['skipReason'];
  moved_from: string | null;
};

const toGoal = (r: GoalRow): Goal => ({
  id: r.id,
  name: r.name,
  distanceKm: r.distance_km,
  raceDate: r.race_date,
  startDate: r.start_date,
  daysPerWeek: r.days_per_week,
  level: r.level,
  refDistanceKm: r.ref_distance_km,
  refTimeSec: r.ref_time_sec,
  weeklyKm: r.weekly_km,
  runDays: r.run_days ? r.run_days.split(',').map(Number) : undefined,
  longRunDay: r.long_run_day ?? undefined,
  active: r.active === 1,
  createdAt: r.created_at,
});

const toWorkout = (r: WorkoutRow): Workout => ({
  id: r.id,
  goalId: r.goal_id,
  date: r.date,
  week: r.week,
  phase: r.phase,
  type: r.type,
  title: r.title,
  description: r.description,
  baseDistanceKm: r.base_distance_km,
  basePace: r.base_pace,
  status: r.status,
  actualDistanceKm: r.actual_distance_km,
  actualTimeSec: r.actual_time_sec,
  effort: r.effort,
  note: r.note,
  loggedTargetPace: r.logged_target_pace,
  loggedPlannedKm: r.logged_planned_km,
  loggedAt: r.logged_at,
  adjustedBy: r.adjusted_by,
  original: r.original,
  skipReason: r.skip_reason ?? null,
  movedFrom: r.moved_from ?? null,
});

// ---------------------------------------------------------------------------
// Doelen
// ---------------------------------------------------------------------------

export async function getActiveGoal(db: SQLiteDatabase): Promise<Goal | null> {
  const r = await db.getFirstAsync<GoalRow>('SELECT * FROM goals WHERE active = 1 ORDER BY id DESC LIMIT 1');
  return r ? toGoal(r) : null;
}

export async function getAllGoals(db: SQLiteDatabase): Promise<Goal[]> {
  const rows = await db.getAllAsync<GoalRow>('SELECT * FROM goals ORDER BY id');
  return rows.map(toGoal);
}

/** Bewaart een nieuw doel met zijn schema. Een vorig actief doel wordt gearchiveerd. */
export async function createGoalWithPlan(
  db: SQLiteDatabase,
  input: GoalInput,
  plan: PlannedWorkout[],
): Promise<number> {
  let goalId = 0;
  await db.withTransactionAsync(async () => {
    await db.runAsync('UPDATE goals SET active = 0 WHERE active = 1');
    const res = await db.runAsync(
      `INSERT INTO goals (name, distance_km, race_date, start_date, days_per_week, level,
         ref_distance_km, ref_time_sec, weekly_km, run_days, long_run_day, active, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?)`,
      input.name,
      input.distanceKm,
      input.raceDate,
      input.startDate,
      input.daysPerWeek,
      input.level,
      input.refDistanceKm,
      input.refTimeSec,
      input.weeklyKm,
      input.runDays?.length ? input.runDays.join(',') : null,
      input.longRunDay ?? null,
      new Date().toISOString(),
    );
    goalId = res.lastInsertRowId;
    for (const w of plan) {
      await db.runAsync(
        `INSERT INTO workouts (goal_id, date, week, phase, type, title, description,
           base_distance_km, base_pace, status)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'gepland')`,
        goalId,
        w.date,
        w.week,
        w.phase,
        w.type,
        w.title,
        w.description,
        w.baseDistanceKm,
        w.basePace,
      );
    }
  });
  return goalId;
}

export async function stopActiveGoal(db: SQLiteDatabase): Promise<void> {
  await db.runAsync('UPDATE goals SET active = 0 WHERE active = 1');
}

// ---------------------------------------------------------------------------
// Trainingen
// ---------------------------------------------------------------------------

export async function getWorkoutsForGoal(db: SQLiteDatabase, goalId: number): Promise<Workout[]> {
  const rows = await db.getAllAsync<WorkoutRow>('SELECT * FROM workouts WHERE goal_id = ? ORDER BY date, id', goalId);
  return rows.map(toWorkout);
}

export async function getAllWorkouts(db: SQLiteDatabase): Promise<Workout[]> {
  const rows = await db.getAllAsync<WorkoutRow>('SELECT * FROM workouts ORDER BY date, id');
  return rows.map(toWorkout);
}

export async function getWorkout(db: SQLiteDatabase, id: number): Promise<Workout | null> {
  const r = await db.getFirstAsync<WorkoutRow>('SELECT * FROM workouts WHERE id = ?', id);
  return r ? toWorkout(r) : null;
}

export interface LogInput {
  actualDistanceKm: number;
  actualTimeSec: number | null;
  effort: number;
  note: string | null;
  loggedTargetPace: number | null;
  loggedPlannedKm: number | null;
}

export async function logWorkout(db: SQLiteDatabase, id: number, log: LogInput): Promise<void> {
  await db.runAsync(
    `UPDATE workouts SET status = 'gedaan', actual_distance_km = ?, actual_time_sec = ?, effort = ?,
       note = ?, logged_target_pace = ?, logged_planned_km = ?, logged_at = ? WHERE id = ?`,
    log.actualDistanceKm,
    log.actualTimeSec,
    log.effort,
    log.note,
    log.loggedTargetPace,
    log.loggedPlannedKm,
    new Date().toISOString(),
    id,
  );
}

export async function markMissed(db: SQLiteDatabase, id: number): Promise<void> {
  await db.runAsync(
    `UPDATE workouts SET status = 'gemist', actual_distance_km = NULL, actual_time_sec = NULL,
       effort = NULL, logged_target_pace = NULL, logged_planned_km = NULL, logged_at = NULL WHERE id = ?`,
    id,
  );
}

export async function resetWorkout(db: SQLiteDatabase, id: number): Promise<void> {
  await db.runAsync(
    `UPDATE workouts SET status = 'gepland', actual_distance_km = NULL, actual_time_sec = NULL,
       effort = NULL, note = NULL, logged_target_pace = NULL, logged_planned_km = NULL, logged_at = NULL,
       skip_reason = NULL
     WHERE id = ?`,
    id,
  );
}

/** Een losse loop die niet in het schema stond. */
export async function addExtraRun(
  db: SQLiteDatabase,
  goalId: number | null,
  date: string,
  log: Omit<LogInput, 'loggedTargetPace' | 'loggedPlannedKm'>,
): Promise<void> {
  await db.runAsync(
    `INSERT INTO workouts (goal_id, date, week, phase, type, title, description, base_distance_km,
       base_pace, status, actual_distance_km, actual_time_sec, effort, note, logged_at)
     VALUES (?, ?, 0, NULL, 'extra', 'Losse loop', '', ?, NULL, 'gedaan', ?, ?, ?, ?, ?)`,
    goalId,
    date,
    log.actualDistanceKm,
    log.actualDistanceKm,
    log.actualTimeSec,
    log.effort,
    log.note,
    new Date().toISOString(),
  );
}

export async function deleteWorkout(db: SQLiteDatabase, id: number): Promise<void> {
  await db.runAsync('DELETE FROM workouts WHERE id = ?', id);
}

// ---------------------------------------------------------------------------
// Backup terugzetten: alles vervangen in één transactie
// ---------------------------------------------------------------------------

export async function replaceAll(db: SQLiteDatabase, goals: Goal[], workouts: Workout[]): Promise<void> {
  await db.withTransactionAsync(async () => {
    await db.runAsync('DELETE FROM workouts');
    await db.runAsync('DELETE FROM goals');
    for (const g of goals) {
      await db.runAsync(
        `INSERT INTO goals (id, name, distance_km, race_date, start_date, days_per_week, level,
           ref_distance_km, ref_time_sec, weekly_km, run_days, long_run_day, active, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        g.id,
        g.name,
        g.distanceKm,
        g.raceDate,
        g.startDate,
        g.daysPerWeek,
        g.level,
        g.refDistanceKm,
        g.refTimeSec,
        g.weeklyKm,
        g.runDays?.length ? g.runDays.join(',') : null,
        g.longRunDay ?? null,
        g.active ? 1 : 0,
        g.createdAt,
      );
    }
    for (const w of workouts) {
      await db.runAsync(
        `INSERT INTO workouts (id, goal_id, date, week, phase, type, title, description,
           base_distance_km, base_pace, status, actual_distance_km, actual_time_sec, effort, note,
           logged_target_pace, logged_planned_km, logged_at, adjusted_by, original, skip_reason, moved_from)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        w.id,
        w.goalId,
        w.date,
        w.week,
        w.phase,
        w.type,
        w.title,
        w.description ?? '',
        w.baseDistanceKm,
        w.basePace,
        w.status,
        w.actualDistanceKm,
        w.actualTimeSec,
        w.effort,
        w.note,
        w.loggedTargetPace ?? null,
        w.loggedPlannedKm ?? null,
        w.loggedAt ?? null,
        w.adjustedBy ?? null,
        w.original ?? null,
        w.skipReason ?? null,
        w.movedFrom ?? null,
      );
    }
  });
}

// ---------------------------------------------------------------------------
// Instellingen
// ---------------------------------------------------------------------------

export type SettingKey = 'backupFolderUri' | 'lastAutoBackupAt' | 'lastFolderError';

export async function getSetting(db: SQLiteDatabase, key: SettingKey): Promise<string | null> {
  const r = await db.getFirstAsync<{ value: string | null }>('SELECT value FROM settings WHERE key = ?', key);
  return r?.value ?? null;
}

export async function setSetting(db: SQLiteDatabase, key: SettingKey, value: string | null): Promise<void> {
  if (value === null) {
    await db.runAsync('DELETE FROM settings WHERE key = ?', key);
  } else {
    await db.runAsync(
      'INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value',
      key,
      value,
    );
  }
}

// ---------------------------------------------------------------------------
// Voorbereidingswedstrijden
// ---------------------------------------------------------------------------

async function saveWorkoutShape(db: SQLiteDatabase, w: Workout): Promise<void> {
  await db.runAsync(
    `UPDATE workouts SET status = ?, type = ?, title = ?, description = ?, base_distance_km = ?, base_pace = ?,
       adjusted_by = ?, original = ? WHERE id = ?`,
    w.status,
    w.type,
    w.title,
    w.description,
    w.baseDistanceKm,
    w.basePace,
    w.adjustedBy ?? null,
    w.original ?? null,
    w.id,
  );
}

export async function addTuneUp(db: SQLiteDatabase, goalId: number, plan: TuneUpPlan): Promise<number> {
  let id = 0;
  await db.withTransactionAsync(async () => {
    const t = plan.workout;
    const res = await db.runAsync(
      `INSERT INTO workouts (goal_id, date, week, phase, type, title, description, base_distance_km, base_pace, status)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'gepland')`,
      goalId,
      t.date,
      t.week,
      t.phase,
      t.type,
      t.title,
      t.description,
      t.baseDistanceKm,
      t.basePace,
    );
    id = res.lastInsertRowId;
    for (const p of plan.patches) {
      const w = await getWorkout(db, p.id);
      if (w) await saveWorkoutShape(db, applyPatch(w, p, id));
    }
  });
  return id;
}

/** Verwijdert een voorbereidingswedstrijd en zet de aangepaste trainingen terug. */
export async function removeTuneUp(db: SQLiteDatabase, id: number): Promise<void> {
  await db.withTransactionAsync(async () => {
    const rows = await db.getAllAsync<WorkoutRow>('SELECT * FROM workouts WHERE adjusted_by = ?', id);
    for (const r of rows) await saveWorkoutShape(db, restore(toWorkout(r)));
    await db.runAsync('DELETE FROM workouts WHERE id = ?', id);
  });
}

// ---------------------------------------------------------------------------
// Schrappen en verplaatsen
// ---------------------------------------------------------------------------

export async function skipWorkouts(db: SQLiteDatabase, ids: number[], reason: SkipReason): Promise<void> {
  await db.withTransactionAsync(async () => {
    for (const id of ids) {
      await db.runAsync(
        `UPDATE workouts SET status = 'geschrapt', skip_reason = ?, actual_distance_km = NULL, actual_time_sec = NULL,
           effort = NULL, logged_target_pace = NULL, logged_planned_km = NULL, logged_at = NULL WHERE id = ?`,
        reason,
        id,
      );
    }
  });
}

/** Verplaatst een training. Met `swapWith` wisselt de andere training naar de oude datum. */
export async function moveWorkout(db: SQLiteDatabase, id: number, newDate: string, swapWith?: number): Promise<void> {
  await db.withTransactionAsync(async () => {
    const w = await getWorkout(db, id);
    if (!w) return;
    const oldDate = w.date;
    await db.runAsync(
      `UPDATE workouts SET date = ?, moved_from = COALESCE(moved_from, ?),
         status = CASE WHEN status = 'gemist' THEN 'gepland' ELSE status END WHERE id = ?`,
      newDate,
      oldDate,
      id,
    );
    if (swapWith != null) {
      await db.runAsync(
        `UPDATE workouts SET date = ?, moved_from = COALESCE(moved_from, ?),
           status = CASE WHEN status = 'gemist' THEN 'gepland' ELSE status END WHERE id = ?`,
        oldDate,
        newDate,
        swapWith,
      );
    }
    // Terug op de oorspronkelijke dag? Dan is hij niet meer "verplaatst".
    await db.runAsync('UPDATE workouts SET moved_from = NULL WHERE moved_from = date');
  });
}
