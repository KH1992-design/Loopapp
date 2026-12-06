import React, { useCallback, useState } from 'react';
import { Alert, ScrollView, StyleSheet, Text, View } from 'react-native';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { Stack } from 'expo-router/stack';
import { useSQLiteContext } from 'expo-sqlite';
import { Button, Card, Chip, EffortPicker, Input, Label, Muted } from '../../components/ui';
import {
  deleteWorkout,
  getWorkout,
  getWorkoutsForGoal,
  logWorkout,
  markMissed,
  moveWorkout,
  removeTuneUp,
  resetWorkout,
  skipWorkouts,
} from '../../db/database';
import { runAutoBackup } from '../../db/autoBackupService';
import {
  computeAdjustment,
  effectiveStatus,
  effectiveTargets,
  EMPTY_ADJUSTMENT,
  inComeback,
  type Adjustment,
} from '../../lib/adapt';
import { formatLong, formatShort, parseDutchDate, todayString } from '../../lib/dates';
import { canMove, canSkip, conflictOn, moveSuggestions, SKIP_LABELS, validateMove } from '../../lib/reschedule';
import { formatDuration, formatKm, formatPace, parseDuration, parseKm } from '../../lib/format';
import { PHASE_LABELS, TYPE_STYLE } from '../../lib/plan';
import type { SkipReason, Workout } from '../../lib/types';
import { colors } from '../../theme/theme';

export default function TrainingScherm() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const db = useSQLiteContext();
  const [w, setW] = useState<Workout | null>(null);
  const [adj, setAdj] = useState<Adjustment>(EMPTY_ADJUSTMENT);
  const [all, setAll] = useState<Workout[]>([]);
  const [moving, setMoving] = useState(false);
  const [customDate, setCustomDate] = useState('');
  const [km, setKm] = useState('');
  const [time, setTime] = useState('');
  const [effort, setEffort] = useState(5);
  const [note, setNote] = useState('');
  const today = todayString();

  useFocusEffect(
    useCallback(() => {
      (async () => {
        const workout = await getWorkout(db, Number(id));
        setW(workout);
        if (!workout) return;
        const list = workout.goalId ? await getWorkoutsForGoal(db, workout.goalId) : [workout];
        setAll(list);
        setMoving(false);
        setCustomDate('');
        const a = computeAdjustment(list, today);
        setAdj(a);
        const t = effectiveTargets(workout, a, today);
        setKm(String(workout.actualDistanceKm ?? t.km).replace('.', ','));
        setTime(workout.actualTimeSec ? formatDuration(workout.actualTimeSec) : '');
        setEffort(workout.effort ?? 5);
        setNote(workout.note ?? '');
      })();
    }, [db, id, today]),
  );

  if (!w) return <View style={styles.page} />;

  const style = TYPE_STYLE[w.type];
  const status = effectiveStatus(w, today);
  const t = effectiveTargets(w, adj, today);
  const kmNum = parseKm(km);
  const timeNum = time ? parseDuration(time) : null;
  const pace = kmNum && timeNum ? timeNum / kmNum : null;
  const isFuture = w.date > today;
  const skipped = w.status === 'geschrapt';
  const raceDate = all.find((x) => x.type === 'wedstrijd')?.date ?? null;

  async function done(action: () => Promise<void>) {
    await action();
    runAutoBackup(db);
    router.back();
  }

  function askSkip() {
    const reasons: SkipReason[] = ['ziek', 'blessure', 'andere'];
    Alert.alert(
      'Training schrappen?',
      'Waarom sla je deze training over? Geschrapte trainingen tellen niet als gemist.',
      [
        ...reasons.map((r) => ({
          text: `${SKIP_LABELS[r].emoji} ${SKIP_LABELS[r].label}`,
          onPress: () => done(() => skipWorkouts(db, [w!.id], r)),
        })),
        { text: 'Annuleer', style: 'cancel' as const },
      ],
    );
  }

  function moveTo(date: string) {
    if (!w) return;
    const err = validateMove(w, date, today, raceDate);
    if (err) return Alert.alert('Verplaatsen lukt niet', err);
    const other = conflictOn(all, w, date);
    if (!other) return done(() => moveWorkout(db, w.id, date));
    Alert.alert(
      'Er staat al een training',
      `Op ${formatShort(date)} staat al "${other.title}". Wil je de twee trainingen van dag wisselen?`,
      [
        { text: 'Wisselen 🔄', onPress: () => done(() => moveWorkout(db, w.id, date, other.id)) },
        { text: 'Beide op die dag', onPress: () => done(() => moveWorkout(db, w.id, date)) },
        { text: 'Annuleer', style: 'cancel' },
      ],
    );
  }

  async function save() {
    if (!w || !kmNum) {
      Alert.alert('Afstand ontbreekt', 'Vul een geldige afstand in, bv. 8 of 7,5.');
      return;
    }
    if (time && !timeNum) {
      Alert.alert('Tijd klopt niet', 'Gebruik mm:ss of uu:mm:ss, bv. 45:30 of 1:05:00.');
      return;
    }
    await logWorkout(db, w.id, {
      actualDistanceKm: kmNum,
      actualTimeSec: timeNum,
      effort,
      note: note.trim() || null,
      // Bewaar wat er gepland stond op het moment van invoeren
      loggedTargetPace: w.status === 'gedaan' ? w.loggedTargetPace : t.pace,
      loggedPlannedKm: w.status === 'gedaan' ? w.loggedPlannedKm : t.km,
    });
    runAutoBackup(db); // automatische backup na elke loop (loopt op de achtergrond)
    router.back();
  }

  function confirm(title: string, msg: string, action: () => Promise<void>) {
    Alert.alert(title, msg, [
      { text: 'Annuleer', style: 'cancel' },
      {
        text: 'Ja',
        style: 'destructive',
        onPress: async () => {
          await action();
          runAutoBackup(db);
          router.back();
        },
      },
    ]);
  }

  return (
    <ScrollView contentContainerStyle={styles.page} keyboardShouldPersistTaps="handled">
      <Stack.Screen options={{ title: w.title }} />
      <Card style={{ backgroundColor: style.color }}>
        <Text style={{ fontSize: 44 }}>{style.emoji}</Text>
        <Text style={styles.bigTitle}>{w.title}</Text>
        <Text style={styles.white}>{formatLong(w.date)}</Text>
        {w.phase && (
          <Text style={styles.white}>
            Fase: {PHASE_LABELS[w.phase].emoji} {PHASE_LABELS[w.phase].label} · week {w.week}
          </Text>
        )}
      </Card>

      {w.type !== 'extra' && (
        <Card>
          <View style={styles.targets}>
            <Target label="Afstand" value={formatKm(t.km)} />
            <Target label="Doeltempo" value={t.pace ? `${formatPace(t.pace)}/km` : '–'} />
          </View>
          {(w.type === 'voorbereiding' || w.type === 'wedstrijd') && t.pace && (
            <Muted style={{ marginTop: 10 }}>
              Verwachte tijd met je huidige vorm: {formatDuration(t.pace * t.km)} ⏱️
            </Muted>
          )}
          {inComeback(w, adj) && (
            <Text style={styles.note}>🌱 Herstartweek na ziekte of blessure: afstand en tempo zijn wat lichter.</Text>
          )}
          {w.movedFrom && <Text style={styles.note}>📅 Verplaatst van {formatLong(w.movedFrom)}</Text>}
          {!!w.description && <Muted style={{ marginTop: 12 }}>{w.description}</Muted>}
        </Card>
      )}

      {skipped && (
        <Card style={{ backgroundColor: '#FFF1C2' }}>
          <Text style={styles.section}>
            {SKIP_LABELS[w.skipReason ?? 'andere'].emoji} Geschrapt:{' '}
            {SKIP_LABELS[w.skipReason ?? 'andere'].label.toLowerCase()}
          </Text>
          <Muted style={{ marginVertical: 8 }}>
            {w.skipReason === 'ziek' || w.skipReason === 'blessure'
              ? 'Beterschap! Rust is nu het belangrijkste. Na een paar geschrapte dagen maakt de app de week erna lichter.'
              : 'Deze training telt niet mee en ook niet als gemist.'}
          </Muted>
          <Button
            title="Terugzetten ↩️"
            variant="outline"
            color={colors.purple}
            onPress={() => done(() => resetWorkout(db, w.id))}
          />
        </Card>
      )}

      {(canMove(w) || canSkip(w)) && (
        <Card>
          <Text style={styles.section}>Plan aanpassen 🔧</Text>
          <View style={styles.row}>
            {canMove(w) && (
              <View style={{ flex: 1 }}>
                <Button title="Verplaatsen 📅" color={colors.teal} onPress={() => setMoving(!moving)} />
              </View>
            )}
            {canSkip(w) && (
              <View style={{ flex: 1 }}>
                <Button title="Schrappen 🗑️" variant="outline" color={colors.orange} onPress={askSkip} />
              </View>
            )}
          </View>
          {moving && (
            <View style={{ marginTop: 12 }}>
              <Label>Naar welke dag?</Label>
              <View style={styles.wrap}>
                {moveSuggestions(w, today, raceDate).map((d) => {
                  const busy = !!conflictOn(all, w, d);
                  return (
                    <Chip
                      key={d}
                      label={`${formatShort(d)}${busy ? ' •' : ''}`}
                      selected={false}
                      onPress={() => moveTo(d)}
                      color={colors.teal}
                    />
                  );
                })}
              </View>
              <Muted style={{ fontSize: 12 }}>• = daar staat al een training</Muted>
              <Label>Of kies een andere datum</Label>
              <View style={styles.row}>
                <Input
                  style={{ flex: 1 }}
                  placeholder="dd-mm-jjjj"
                  value={customDate}
                  onChangeText={setCustomDate}
                  keyboardType="numbers-and-punctuation"
                />
                <View style={{ width: 110 }}>
                  <Button
                    title="Kies"
                    color={colors.teal}
                    onPress={() => {
                      const iso = parseDutchDate(customDate);
                      if (!iso) Alert.alert('Datum klopt niet', 'Gebruik dd-mm-jjjj.');
                      else moveTo(iso);
                    }}
                  />
                </View>
              </View>
            </View>
          )}
        </Card>
      )}

      {!skipped && (
        <Card>
          <Text style={styles.section}>{status === 'gedaan' ? 'Jouw resultaat ✅' : 'Hoe ging het? ✍️'}</Text>
          {isFuture && w.status !== 'gedaan' && (
            <Muted>Deze training ligt nog in de toekomst. Je kunt hem toch al invoeren als je hem vroeger liep.</Muted>
          )}
          <Label>Gelopen afstand (km)</Label>
          <Input value={km} onChangeText={setKm} keyboardType="decimal-pad" placeholder="bv. 8" />
          <Label>Tijd (optioneel)</Label>
          <Input
            value={time}
            onChangeText={setTime}
            placeholder="mm:ss of uu:mm:ss"
            keyboardType="numbers-and-punctuation"
          />
          {pace && <Muted style={{ marginTop: 6 }}>Gemiddeld tempo: {formatPace(pace)}/km</Muted>}
          <Label>Hoe zwaar voelde het?</Label>
          <EffortPicker value={effort} onChange={setEffort} />
          <Label>Opmerking (optioneel)</Label>
          <Input value={note} onChangeText={setNote} placeholder="bv. lekker weer, zware benen…" multiline />
          <View style={{ height: 16 }} />
          <Button
            title={status === 'gedaan' ? 'Wijzigingen bewaren 💾' : 'Bewaren 🎉'}
            onPress={save}
            color={colors.green}
          />
        </Card>
      )}

      <View style={{ gap: 10 }}>
        {w.type !== 'extra' && status !== 'gemist' && w.status !== 'gedaan' && !skipped && (
          <Button
            title="Gemist 💤"
            variant="outline"
            color={colors.muted}
            onPress={() =>
              confirm('Training gemist?', 'Geen probleem, het schema past zich aan.', () => markMissed(db, w.id))
            }
          />
        )}
        {w.type !== 'extra' && (w.status === 'gedaan' || w.status === 'gemist') && (
          <Button
            title="Invoer wissen ↩️"
            variant="outline"
            color={colors.red}
            onPress={() =>
              confirm('Invoer wissen?', 'De training wordt terug op "gepland" gezet.', () => resetWorkout(db, w.id))
            }
          />
        )}
        {w.type === 'voorbereiding' && (
          <Button
            title="Wedstrijd uit plan halen 🗑️"
            variant="outline"
            color={colors.red}
            onPress={() =>
              confirm(
                'Wedstrijd verwijderen?',
                'De trainingen rond deze wedstrijd worden teruggezet zoals ze oorspronkelijk gepland waren.',
                () => removeTuneUp(db, w.id),
              )
            }
          />
        )}
        {w.type === 'extra' && (
          <Button
            title="Losse loop verwijderen 🗑️"
            variant="outline"
            color={colors.red}
            onPress={() => confirm('Verwijderen?', 'Deze losse loop wordt gewist.', () => deleteWorkout(db, w.id))}
          />
        )}
      </View>
    </ScrollView>
  );
}

function Target({ label, value }: { label: string; value: string }) {
  return (
    <View style={{ flex: 1 }}>
      <Muted>{label}</Muted>
      <Text style={styles.targetValue}>{value}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  page: { padding: 16, gap: 16, paddingBottom: 40 },
  bigTitle: { fontSize: 26, fontWeight: '900', color: '#fff', marginTop: 6 },
  white: { color: '#ffffffdd', fontWeight: '700', marginTop: 2 },
  targets: { flexDirection: 'row', gap: 12 },
  targetValue: { fontSize: 22, fontWeight: '900', color: colors.ink },
  section: { fontSize: 18, fontWeight: '900', color: colors.ink },
  row: { flexDirection: 'row', gap: 10, marginTop: 10, alignItems: 'center' },
  wrap: { flexDirection: 'row', flexWrap: 'wrap' },
  note: { color: colors.purple, fontWeight: '700', marginTop: 10 },
});
