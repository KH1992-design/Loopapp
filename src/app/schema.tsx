import React from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { useGoalData } from '../db/useGoalData';
import { Button, Card, Muted } from '../components/ui';
import { router } from 'expo-router';
import { WorkoutRow } from '../components/WorkoutRow';
import { PHASE_LABELS } from '../lib/plan';
import { effectiveTargets } from '../lib/adapt';
import { formatKm } from '../lib/format';
import { mondayOf } from '../lib/dates';
import { colors } from '../theme/theme';

export default function SchemaScherm() {
  const { goal, workouts, adj, today } = useGoalData();
  if (!goal) {
    return (
      <View style={styles.page}>
        <Muted>Nog geen schema. Stel eerst een doel in.</Muted>
      </View>
    );
  }

  // Groepeer per kalenderweek (losse lopen komen in de week waarin ze vallen).
  const weeks = new Map<string, typeof workouts>();
  workouts.forEach((w) => {
    const key = mondayOf(w.date);
    weeks.set(key, [...(weeks.get(key) ?? []), w]);
  });
  const currentMonday = mondayOf(today);

  return (
    <ScrollView contentContainerStyle={styles.page}>
      <Button
        title="Voorbereidingswedstrijd toevoegen 🏅"
        color={colors.green}
        onPress={() => router.push('/voorbereiding')}
      />
      {[...weeks.entries()].map(([monday, list], i) => {
        const phase = list.find((w) => w.phase)?.phase;
        const km = list
          .filter((w) => w.type !== 'extra' && w.status !== 'geschrapt')
          .reduce((s, w) => s + effectiveTargets(w, adj, today).km, 0);
        const isNow = monday === currentMonday;
        return (
          <Card key={monday} style={isNow ? { borderWidth: 3, borderColor: colors.yellow } : undefined}>
            <View style={styles.header}>
              <Text style={styles.week}>
                Week {i + 1}
                {isNow ? ' · nu' : ''}
              </Text>
              {phase && (
                <Text style={styles.phase}>
                  {PHASE_LABELS[phase].emoji} {PHASE_LABELS[phase].label}
                </Text>
              )}
            </View>
            <Muted>Gepland: {formatKm(km)}</Muted>
            {list.map((w) => (
              <WorkoutRow key={w.id} w={w} adj={adj} today={today} />
            ))}
          </Card>
        );
      })}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  page: { padding: 16, gap: 14, paddingBottom: 40 },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  week: { fontSize: 18, fontWeight: '900', color: colors.ink },
  phase: { fontWeight: '800', color: colors.purple },
});
