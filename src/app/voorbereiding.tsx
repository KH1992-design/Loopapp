import React, { useMemo, useState } from 'react';
import { Alert, ScrollView, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { Button, Card, Chip, Input, Label, Muted } from '../components/ui';
import { useGoalData } from '../db/useGoalData';
import { addTuneUp, getWorkoutsForGoal } from '../db/database';
import { runAutoBackup } from '../db/autoBackupService';
import { planTuneUp, validateTuneUp } from '../lib/tuneup';
import { addDays, formatLong, formatShort, parseDutchDate, toDutchDate } from '../lib/dates';
import { formatDuration, formatKm, parseKm } from '../lib/format';
import type { Workout } from '../lib/types';
import { colors } from '../theme/theme';

const PRESETS = [
  { label: '5 km', km: 5 },
  { label: '10 km', km: 10 },
  { label: '15 km', km: 15 },
  { label: 'Halve marathon', km: 21.1 },
];

export default function VoorbereidingScherm() {
  const db = useSQLiteContext();
  const { goal, workouts, adj, today } = useGoalData();
  const [preset, setPreset] = useState<number | 'eigen'>(10);
  const [customKm, setCustomKm] = useState('');
  const [name, setName] = useState('');
  const [date, setDate] = useState('');
  const [saving, setSaving] = useState(false);

  const km = preset === 'eigen' ? parseKm(customKm) : preset;
  const iso = parseDutchDate(date);
  const race = workouts.find((w) => w.type === 'wedstrijd');
  const existing = workouts.filter((w) => w.type === 'voorbereiding');

  const result = useMemo(() => {
    if (!goal || !km || !iso) return null;
    const input = { name, date: iso, distanceKm: km };
    const error = validateTuneUp(workouts, input, today);
    if (error) return { error, plan: null };
    return { error: null, plan: planTuneUp(workouts, input) };
  }, [goal, km, iso, name, workouts, today]);

  if (!goal || !race) {
    return (
      <View style={styles.page}>
        <Muted>Stel eerst een doel in. Daarna kun je voorbereidingswedstrijden toevoegen.</Muted>
      </View>
    );
  }

  // Suggestie: zo'n 3 à 6 weken voor de doelwedstrijd, op dezelfde weekdag.
  const suggestion = addDays(race.date, race.baseDistanceKm > 21.1 ? -35 : -21);

  async function save() {
    if (!goal || !result?.plan) return;
    setSaving(true);
    try {
      // Altijd met de meest recente gegevens plannen
      const fresh = (await getWorkoutsForGoal(db, goal.id)).filter((w: Workout) => w.status !== 'vervallen');
      const input = { name, date: iso!, distanceKm: km! };
      const err = validateTuneUp(fresh, input, today);
      if (err) throw new Error(err);
      await addTuneUp(db, goal.id, planTuneUp(fresh, input));
      runAutoBackup(db);
      router.back();
    } catch (e) {
      Alert.alert('Oei', (e as Error).message);
    } finally {
      setSaving(false);
    }
  }

  const expected = result?.plan?.workout.basePace && km ? result.plan.workout.basePace * adj.paceFactor * km : null;
  const byId = new Map(workouts.map((w) => [w.id, w]));

  return (
    <ScrollView contentContainerStyle={styles.page} keyboardShouldPersistTaps="handled">
      <Card style={{ backgroundColor: '#E3F9EE' }}>
        <Text style={styles.intro}>🏅 Een generale repetitie</Text>
        <Muted>
          Een kortere wedstrijd een paar weken voor je doel is ideaal om je wedstrijdroutine te testen. Je tijd is ook
          de beste meting van je vorm: de app stelt je tempo’s erop af.
        </Muted>
      </Card>

      {existing.length > 0 && (
        <Card>
          <Text style={styles.section}>Al gepland</Text>
          {existing.map((w) => (
            <Text key={w.id} style={styles.existing} onPress={() => router.push(`/training/${w.id}`)}>
              🏅 {w.title} · {formatShort(w.date)} · {formatKm(w.baseDistanceKm)} ›
            </Text>
          ))}
        </Card>
      )}

      <Card>
        <Label>Welke afstand?</Label>
        <View style={styles.wrap}>
          {PRESETS.filter((p) => p.km <= race.baseDistanceKm).map((p) => (
            <Chip
              key={p.km}
              label={p.label}
              selected={preset === p.km}
              onPress={() => setPreset(p.km)}
              color={colors.green}
            />
          ))}
          <Chip
            label="✏️ Eigen afstand"
            selected={preset === 'eigen'}
            onPress={() => setPreset('eigen')}
            color={colors.green}
          />
        </View>
        {preset === 'eigen' && (
          <Input
            placeholder="Afstand in km, bv. 8"
            keyboardType="decimal-pad"
            value={customKm}
            onChangeText={setCustomKm}
          />
        )}

        <Label>Wanneer?</Label>
        <Input placeholder="dd-mm-jjjj" value={date} onChangeText={setDate} keyboardType="numbers-and-punctuation" />
        {date.length >= 8 && !iso && <Text style={styles.error}>Gebruik dd-mm-jjjj, bv. 14-02-2027</Text>}
        {!date && suggestion > today && (
          <Text style={styles.suggest} onPress={() => setDate(toDutchDate(suggestion))}>
            💡 Tip: {formatLong(suggestion)} (tik om te kiezen)
          </Text>
        )}

        <Label>Naam (optioneel)</Label>
        <Input placeholder="bv. Veldloop Brugge" value={name} onChangeText={setName} />
      </Card>

      {result?.error && (
        <Card style={{ backgroundColor: '#FFE3E3' }}>
          <Text style={styles.error}>{result.error}</Text>
        </Card>
      )}

      {result?.plan && (
        <Card>
          <Text style={styles.section}>Zo past je plan zich aan ✨</Text>
          {expected && <Muted>Verwachte tijd met je huidige vorm: {formatDuration(expected)}</Muted>}
          {result.plan.patches.length === 0 ? (
            <Muted style={{ marginTop: 6 }}>Geen andere trainingen hoeven te veranderen.</Muted>
          ) : (
            result.plan.patches.map((p) => {
              const w = byId.get(p.id);
              return w ? (
                <Text key={p.id} style={styles.change}>
                  • {formatShort(w.date)} {w.title}: {p.reason}
                </Text>
              ) : null;
            })
          )}
          <Muted style={{ marginTop: 8, fontSize: 12 }}>
            Haal je de wedstrijd later weer uit je plan, dan wordt alles teruggezet.
          </Muted>
        </Card>
      )}

      <Button
        title={saving ? 'Even geduld…' : 'Toevoegen aan mijn plan 🏅'}
        color={colors.green}
        onPress={save}
        disabled={!result?.plan || saving}
      />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  page: { padding: 16, gap: 16, paddingBottom: 40 },
  wrap: { flexDirection: 'row', flexWrap: 'wrap' },
  intro: { fontSize: 18, fontWeight: '900', color: colors.ink, marginBottom: 4 },
  section: { fontSize: 17, fontWeight: '900', color: colors.ink, marginBottom: 6 },
  existing: { fontWeight: '800', color: colors.ink, paddingVertical: 6 },
  change: { color: colors.ink, marginTop: 6, lineHeight: 20 },
  suggest: { color: colors.purple, fontWeight: '800', marginTop: 8 },
  error: { color: colors.red, fontWeight: '700', marginTop: 6 },
});
