import React, { useState } from 'react';
import { Alert, ScrollView, StyleSheet } from 'react-native';
import { router } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { Button, Card, EffortPicker, Input, Label, Muted } from '../components/ui';
import { addExtraRun, getActiveGoal } from '../db/database';
import { runAutoBackup } from '../db/autoBackupService';
import { parseDutchDate, todayString, toDutchDate } from '../lib/dates';
import { formatPace, parseDuration, parseKm } from '../lib/format';
import { colors } from '../theme/theme';

export default function ExtraScherm() {
  const db = useSQLiteContext();
  const [date, setDate] = useState(toDutchDate(todayString()));
  const [km, setKm] = useState('');
  const [time, setTime] = useState('');
  const [effort, setEffort] = useState(4);
  const [note, setNote] = useState('');

  const kmNum = parseKm(km);
  const timeNum = time ? parseDuration(time) : null;

  async function save() {
    const iso = parseDutchDate(date);
    if (!iso) return Alert.alert('Datum klopt niet', 'Gebruik dd-mm-jjjj.');
    if (!kmNum) return Alert.alert('Afstand ontbreekt', 'Vul een geldige afstand in.');
    if (time && !timeNum) return Alert.alert('Tijd klopt niet', 'Gebruik mm:ss of uu:mm:ss.');
    const goal = await getActiveGoal(db);
    await addExtraRun(db, goal?.id ?? null, iso, {
      actualDistanceKm: kmNum,
      actualTimeSec: timeNum,
      effort,
      note: note.trim() || null,
    });
    runAutoBackup(db);
    router.back();
  }

  return (
    <ScrollView contentContainerStyle={styles.page} keyboardShouldPersistTaps="handled">
      <Card>
        <Muted>
          Een extra loopje dat niet in je schema stond? Voeg het hier toe, dan telt het mee in je kilometers.
        </Muted>
        <Label>Datum</Label>
        <Input value={date} onChangeText={setDate} placeholder="dd-mm-jjjj" keyboardType="numbers-and-punctuation" />
        <Label>Afstand (km)</Label>
        <Input value={km} onChangeText={setKm} placeholder="bv. 6,5" keyboardType="decimal-pad" />
        <Label>Tijd (optioneel)</Label>
        <Input
          value={time}
          onChangeText={setTime}
          placeholder="mm:ss of uu:mm:ss"
          keyboardType="numbers-and-punctuation"
        />
        {kmNum && timeNum ? <Muted style={{ marginTop: 6 }}>Tempo: {formatPace(timeNum / kmNum)}/km</Muted> : null}
        <Label>Hoe zwaar voelde het?</Label>
        <EffortPicker value={effort} onChange={setEffort} />
        <Label>Opmerking</Label>
        <Input value={note} onChangeText={setNote} placeholder="optioneel" multiline />
      </Card>
      <Button title="Toevoegen ✨" color={colors.pink} onPress={save} />
    </ScrollView>
  );
}

const styles = StyleSheet.create({ page: { padding: 16, gap: 16, paddingBottom: 40 } });
