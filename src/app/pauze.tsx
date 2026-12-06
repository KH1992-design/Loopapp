import React, { useMemo, useState } from 'react';
import { Alert, ScrollView, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { Button, Card, Chip, Input, Label, Muted } from '../components/ui';
import { useGoalData } from '../db/useGoalData';
import { skipWorkouts } from '../db/database';
import { runAutoBackup } from '../db/autoBackupService';
import { addDays, formatShort, parseDutchDate, toDutchDate } from '../lib/dates';
import { COMEBACK_DAYS, SKIP_LABELS, skipRangeIds } from '../lib/reschedule';
import type { SkipReason } from '../lib/types';
import { colors } from '../theme/theme';

const REASONS: SkipReason[] = ['ziek', 'blessure', 'andere'];

export default function PauzeScherm() {
  const db = useSQLiteContext();
  const { workouts, today } = useGoalData();
  const [reason, setReason] = useState<SkipReason>('ziek');
  const [from, setFrom] = useState(toDutchDate(today));
  const [to, setTo] = useState(toDutchDate(addDays(today, 2)));

  const fromIso = parseDutchDate(from);
  const toIso = parseDutchDate(to);
  const error =
    !fromIso || !toIso
      ? 'Gebruik dd-mm-jjjj voor beide datums.'
      : toIso < fromIso
        ? 'De einddatum ligt vóór de begindatum.'
        : null;

  const affected = useMemo(() => {
    if (error || !fromIso || !toIso) return [];
    const ids = new Set(skipRangeIds(workouts, fromIso, toIso));
    return workouts.filter((w) => ids.has(w.id));
  }, [workouts, fromIso, toIso, error]);

  function save() {
    if (affected.length === 0) return;
    Alert.alert(
      `${affected.length} training${affected.length === 1 ? '' : 'en'} schrappen?`,
      'Je kunt elke training later nog terugzetten.',
      [
        { text: 'Annuleer', style: 'cancel' },
        {
          text: 'Schrappen',
          style: 'destructive',
          onPress: async () => {
            await skipWorkouts(
              db,
              affected.map((w) => w.id),
              reason,
            );
            runAutoBackup(db);
            router.back();
          },
        },
      ],
    );
  }

  const sick = reason === 'ziek' || reason === 'blessure';

  return (
    <ScrollView contentContainerStyle={styles.page} keyboardShouldPersistTaps="handled">
      <Card style={{ backgroundColor: '#FFF1C2' }}>
        <Text style={styles.intro}>🤒 Even niet lopen?</Text>
        <Muted>
          Schrap in één keer alle trainingen van een periode. Ze tellen niet als gemist. Na ziekte of een blessure maakt
          de app de {COMEBACK_DAYS} dagen erna lichter, zodat je rustig kunt herstarten.
        </Muted>
      </Card>

      <Card>
        <Label>Reden</Label>
        <View style={styles.wrap}>
          {REASONS.map((r) => (
            <Chip
              key={r}
              label={`${SKIP_LABELS[r].emoji} ${SKIP_LABELS[r].label}`}
              selected={reason === r}
              onPress={() => setReason(r)}
              color={colors.orange}
            />
          ))}
        </View>
        <View style={styles.row}>
          <View style={{ flex: 1 }}>
            <Label>Van</Label>
            <Input
              value={from}
              onChangeText={setFrom}
              placeholder="dd-mm-jjjj"
              keyboardType="numbers-and-punctuation"
            />
          </View>
          <View style={{ flex: 1 }}>
            <Label>Tot en met</Label>
            <Input value={to} onChangeText={setTo} placeholder="dd-mm-jjjj" keyboardType="numbers-and-punctuation" />
          </View>
        </View>
        {error && <Text style={styles.error}>{error}</Text>}
      </Card>

      {!error && (
        <Card>
          <Text style={styles.section}>
            {affected.length === 0 ? 'Geen trainingen in die periode 🙂' : `Deze ${affected.length} worden geschrapt:`}
          </Text>
          {affected.map((w) => (
            <Text key={w.id} style={styles.item}>
              • {formatShort(w.date)}: {w.title}
            </Text>
          ))}
          {sick && affected.length >= 2 && (
            <Muted style={{ marginTop: 10 }}>
              🌱 Daarna volgt een herstartweek tot{' '}
              {formatShort(addDays(affected[affected.length - 1].date, COMEBACK_DAYS))}: kortere afstanden en een
              rustiger tempo.
            </Muted>
          )}
        </Card>
      )}

      <Button title="Schrappen" color={colors.orange} onPress={save} disabled={!!error || affected.length === 0} />
      <Muted style={{ textAlign: 'center', fontSize: 12 }}>
        Liever één training naar een andere dag schuiven? Open de training en kies Verplaatsen 📅.
      </Muted>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  page: { padding: 16, gap: 16, paddingBottom: 40 },
  intro: { fontSize: 18, fontWeight: '900', color: colors.ink, marginBottom: 4 },
  section: { fontSize: 17, fontWeight: '900', color: colors.ink, marginBottom: 4 },
  item: { color: colors.ink, marginTop: 4 },
  wrap: { flexDirection: 'row', flexWrap: 'wrap' },
  row: { flexDirection: 'row', gap: 10 },
  error: { color: colors.red, fontWeight: '700', marginTop: 8 },
});
