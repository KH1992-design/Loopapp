import React, { useMemo, useState } from 'react';
import { Alert, ScrollView, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { Button, Card, Chip, Input, Label, Muted } from '../components/ui';
import { createGoalWithPlan } from '../db/database';
import { runAutoBackup } from '../db/autoBackupService';
import { defaultLongDay, generatePlan, MAX_WEEKS, MIN_WEEKS, validateRunDays, weeksUntil } from '../lib/plan';
import { parseDutchDate, todayString } from '../lib/dates';
import { formatDuration, formatPace, parseDuration, parseKm } from '../lib/format';
import type { GoalInput, Level } from '../lib/types';
import { colors } from '../theme/theme';

const PRESETS = [
  { label: '5 km', km: 5 },
  { label: '10 km', km: 10 },
  { label: '15 km', km: 15 },
  { label: 'Halve marathon', km: 21.1 },
  { label: 'Marathon', km: 42.2 },
];

const WEEKDAYS = ['ma', 'di', 'wo', 'do', 'vr', 'za', 'zo'];
const WEEKDAYS_LANG = ['maandag', 'dinsdag', 'woensdag', 'donderdag', 'vrijdag', 'zaterdag', 'zondag'];

const LEVELS: { key: Level; label: string }[] = [
  { key: 'beginner', label: '🐣 Beginner' },
  { key: 'gemiddeld', label: '🏃 Gemiddeld' },
  { key: 'gevorderd', label: '🚀 Gevorderd' },
];

export default function DoelScherm() {
  const db = useSQLiteContext();
  const [preset, setPreset] = useState<number | 'eigen'>(10);
  const [customKm, setCustomKm] = useState('');
  const [name, setName] = useState('');
  const [raceDate, setRaceDate] = useState('');
  const [runDays, setRunDays] = useState<number[]>([1, 3, 4, 6]);
  const [longDay, setLongDay] = useState(6);
  const [level, setLevel] = useState<Level>('gemiddeld');
  const [refKm, setRefKm] = useState('');
  const [refTime, setRefTime] = useState('');
  const [weeklyKm, setWeeklyKm] = useState('');
  const [saving, setSaving] = useState(false);

  const distanceKm = preset === 'eigen' ? parseKm(customKm) : preset;
  const raceIso = parseDutchDate(raceDate);
  const today = todayString();

  const result = useMemo(() => {
    if (!distanceKm || !raceIso) return null;
    const refD = refKm ? parseKm(refKm) : null;
    const refT = refTime ? parseDuration(refTime) : null;
    const input: GoalInput = {
      name: name.trim() || defaultName(distanceKm),
      distanceKm,
      raceDate: raceIso,
      startDate: today,
      daysPerWeek: runDays.length,
      runDays,
      longRunDay: longDay,
      level,
      refDistanceKm: refD && refT ? refD : null,
      refTimeSec: refD && refT ? refT : null,
      weeklyKm: parseKm(weeklyKm) ?? 0,
    };
    try {
      return { input, plan: generatePlan(input), error: null as string | null };
    } catch (e) {
      return { input, plan: null, error: (e as Error).message };
    }
  }, [distanceKm, raceIso, name, runDays, longDay, level, refKm, refTime, weeklyKm, today]);

  async function save() {
    if (!result?.plan) return;
    setSaving(true);
    try {
      await runAutoBackup(db); // bewaar eerst de huidige toestand
      await createGoalWithPlan(db, result.input, result.plan.workouts);
      runAutoBackup(db);
      router.dismissTo('/');
    } catch (e) {
      Alert.alert('Oei', (e as Error).message);
    } finally {
      setSaving(false);
    }
  }

  function confirmSave() {
    Alert.alert(
      'Nieuw schema maken?',
      'Een eventueel huidig doel wordt gearchiveerd. Je ingevoerde trainingen blijven bewaard in je backup.',
      [
        { text: 'Annuleer', style: 'cancel' },
        { text: 'Doen! 🎉', onPress: save },
      ],
    );
  }

  function toggleDay(d: number) {
    const next = runDays.includes(d) ? runDays.filter((x) => x !== d) : [...runDays, d].sort((a, b) => a - b);
    setRunDays(next);
    if (next.length && !next.includes(longDay)) setLongDay(defaultLongDay(next));
  }
  const daysError = validateRunDays(runDays, longDay);

  const weeks = raceIso && raceIso > today ? weeksUntil(today, raceIso) : null;

  return (
    <ScrollView contentContainerStyle={styles.page} keyboardShouldPersistTaps="handled">
      <Card>
        <Label>Welke afstand?</Label>
        <View style={styles.wrap}>
          {PRESETS.map((p) => (
            <Chip
              key={p.km}
              label={p.label}
              selected={preset === p.km}
              onPress={() => setPreset(p.km)}
              color={colors.orange}
            />
          ))}
          <Chip
            label="✏️ Eigen afstand"
            selected={preset === 'eigen'}
            onPress={() => setPreset('eigen')}
            color={colors.orange}
          />
        </View>
        {preset === 'eigen' && (
          <Input
            placeholder="Afstand in km, bv. 7,5"
            keyboardType="decimal-pad"
            value={customKm}
            onChangeText={setCustomKm}
          />
        )}

        <Label>Wanneer is je wedstrijd of doeldag?</Label>
        <Input
          placeholder="dd-mm-jjjj"
          value={raceDate}
          onChangeText={setRaceDate}
          keyboardType="numbers-and-punctuation"
        />
        {raceDate.length >= 8 && !raceIso && <Text style={styles.error}>Gebruik dd-mm-jjjj, bv. 21-03-2027</Text>}
        {weeks != null && (
          <Muted style={{ marginTop: 6 }}>
            Dat is {weeks} weken trainen{weeks < MIN_WEEKS ? ' (te kort)' : weeks > MAX_WEEKS ? ' (te lang)' : ' 💪'}
          </Muted>
        )}

        <Label>Naam van je doel (optioneel)</Label>
        <Input
          placeholder={distanceKm ? defaultName(distanceKm) : 'bv. Stadsloop Gent'}
          value={name}
          onChangeText={setName}
        />
      </Card>

      <Card>
        <Label>Op welke dagen wil je lopen?</Label>
        <View style={styles.wrap}>
          {WEEKDAYS.map((d, i) => (
            <Chip key={d} label={d} selected={runDays.includes(i)} onPress={() => toggleDay(i)} color={colors.teal} />
          ))}
        </View>
        <Muted>
          {runDays.length} {runDays.length === 1 ? 'dag' : 'dagen'} per week
          {daysError ? '' : ' 👍'}
        </Muted>
        {daysError && <Text style={styles.error}>{daysError}</Text>}

        {runDays.length > 0 && (
          <>
            <Label>Op welke dag doe je je lange duurloop? 🦒</Label>
            <View style={styles.wrap}>
              {runDays.map((i) => (
                <Chip
                  key={i}
                  label={WEEKDAYS_LANG[i]}
                  selected={longDay === i}
                  onPress={() => setLongDay(i)}
                  color={colors.purple}
                />
              ))}
            </View>
          </>
        )}

        <Label>Hoe zou je jezelf omschrijven?</Label>
        <View style={styles.wrap}>
          {LEVELS.map((l) => (
            <Chip key={l.key} label={l.label} selected={level === l.key} onPress={() => setLevel(l.key)} />
          ))}
        </View>

        <Label>Recente prestatie (optioneel, maakt je tempo's preciezer)</Label>
        <View style={styles.row}>
          <Input
            style={{ flex: 1 }}
            placeholder="km, bv. 5"
            keyboardType="decimal-pad"
            value={refKm}
            onChangeText={setRefKm}
          />
          <Input
            style={{ flex: 1 }}
            placeholder="tijd, bv. 27:30"
            value={refTime}
            onChangeText={setRefTime}
            keyboardType="numbers-and-punctuation"
          />
        </View>

        <Label>Hoeveel km loop je nu per week? (ongeveer)</Label>
        <Input placeholder="bv. 15" keyboardType="decimal-pad" value={weeklyKm} onChangeText={setWeeklyKm} />
      </Card>

      {result?.error && (
        <Card style={{ backgroundColor: '#FFE3E3' }}>
          <Text style={styles.error}>{result.error}</Text>
        </Card>
      )}

      {result?.plan && (
        <Card style={{ backgroundColor: '#E6FBF8' }}>
          <Text style={styles.previewTitle}>Je schema in een notendop ✨</Text>
          <Muted>
            {result.plan.totalWeeks} weken · {result.plan.workouts.length} trainingen
          </Muted>
          <Muted>Verwachte eindtijd: {formatDuration(result.plan.predictedSec)}</Muted>
          <Muted>
            Rustig {formatPace(result.plan.paces.rustig)}/km · Tempo {formatPace(result.plan.paces.tempo)}/km · Interval{' '}
            {formatPace(result.plan.paces.interval)}/km
          </Muted>
        </Card>
      )}

      <Button
        title={saving ? 'Even geduld…' : 'Maak mijn schema! 🎉'}
        onPress={confirmSave}
        disabled={!result?.plan || saving}
      />
    </ScrollView>
  );
}

function defaultName(km: number): string {
  if (Math.abs(km - 42.2) < 0.3) return 'Mijn marathon';
  if (Math.abs(km - 21.1) < 0.2) return 'Mijn halve marathon';
  return `Mijn ${String(km).replace('.', ',')} km`;
}

const styles = StyleSheet.create({
  page: { padding: 16, gap: 16, paddingBottom: 40 },
  wrap: { flexDirection: 'row', flexWrap: 'wrap' },
  row: { flexDirection: 'row', gap: 10 },
  error: { color: colors.red, fontWeight: '700', marginTop: 6 },
  previewTitle: { fontSize: 17, fontWeight: '900', color: colors.ink, marginBottom: 4 },
});
