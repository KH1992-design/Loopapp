import { useCallback, useState } from 'react';
import { useFocusEffect } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { getActiveGoal, getWorkoutsForGoal } from './database';
import { computeAdjustment, EMPTY_ADJUSTMENT, type Adjustment } from '../lib/adapt';
import { todayString } from '../lib/dates';
import type { Goal, Workout } from '../lib/types';

export interface GoalData {
  loading: boolean;
  goal: Goal | null;
  workouts: Workout[];
  adj: Adjustment;
  today: string;
  reload: () => Promise<void>;
}

const EMPTY_ADJ: Adjustment = EMPTY_ADJUSTMENT;

/** Laadt het actieve doel met trainingen en berekent de bijsturing. Herlaadt bij focus. */
export function useGoalData(): GoalData {
  const db = useSQLiteContext();
  const [state, setState] = useState<Omit<GoalData, 'reload'>>({
    loading: true,
    goal: null,
    workouts: [],
    adj: EMPTY_ADJ,
    today: todayString(),
  });

  const reload = useCallback(async () => {
    const today = todayString();
    const goal = await getActiveGoal(db);
    const all = goal ? await getWorkoutsForGoal(db, goal.id) : [];
    const workouts = all.filter((w) => w.status !== 'vervallen'); // vervangen door een voorbereidingswedstrijd
    setState({ loading: false, goal, workouts, adj: computeAdjustment(workouts, today), today });
  }, [db]);

  useFocusEffect(
    useCallback(() => {
      reload();
    }, [reload]),
  );

  return { ...state, reload };
}
