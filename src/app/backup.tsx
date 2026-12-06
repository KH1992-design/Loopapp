import React, { useCallback, useRef, useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { Button, Card, Muted } from '../components/ui';
import { exportBackup, pickBackup, restoreBackup } from '../db/backupService';
import {
  chooseBackupFolder,
  folderLabel,
  forgetBackupFolder,
  getAutoBackupStatus,
  listAutoBackups,
  readAutoBackup,
  runAutoBackup,
  type AutoBackupEntry,
  type AutoBackupStatus,
} from '../db/autoBackupService';
import type { BackupData } from '../lib/backup';
import { formatShort, todayString } from '../lib/dates';
import { AUTO_KEEP } from '../lib/autoBackup';
import { colors, radius } from '../theme/theme';

export default function BackupScherm() {
  const db = useSQLiteContext();
  const { actie } = useLocalSearchParams<{ actie?: string }>();
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<AutoBackupStatus | null>(null);
  const [autos, setAutos] = useState<AutoBackupEntry[]>([]);
  const [showAll, setShowAll] = useState(false);
  const started = useRef(false);

  const refresh = useCallback(async () => {
    const [st, list] = await Promise.all([getAutoBackupStatus(db), listAutoBackups(db)]);
    setStatus(st);
    setAutos(list);
    return list;
  }, [db]);

  useFocusEffect(
    useCallback(() => {
      refresh().then((list) => {
        // Via "Backup inlezen" zonder automatische backups: meteen de bestandskiezer openen.
        if (actie === 'inlezen' && !started.current) {
          started.current = true;
          if (list.length === 0) pickFile();
        }
      });
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [refresh, actie]),
  );

  function confirmRestore(data: BackupData, label: string) {
    Alert.alert(
      'Backup inlezen?',
      `${label}\n${data.goals.length} doel(en), ${data.workouts.length} trainingen.\n\nJe huidige gegevens worden vervangen. Ze worden eerst nog automatisch bewaard, zodat je altijd terug kunt.`,
      [
        { text: 'Annuleer', style: 'cancel' },
        {
          text: 'Inlezen',
          style: 'destructive',
          onPress: async () => {
            try {
              await runAutoBackup(db); // veiligheidsbackup van de huidige toestand
              await restoreBackup(db, data);
              Alert.alert('Gelukt! 🙌', 'Je gegevens zijn ingelezen.');
              router.dismissTo('/');
            } catch (e) {
              Alert.alert('Inlezen mislukt', (e as Error).message);
            }
          },
        },
      ],
    );
  }

  async function pickFile() {
    setBusy(true);
    try {
      const data = await pickBackup();
      if (data) confirmRestore(data, `Backup van ${new Date(data.exportedAt).toLocaleString('nl-BE')}`);
    } catch (e) {
      Alert.alert('Ongeldige backup', (e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function openAuto(entry: AutoBackupEntry) {
    try {
      const data = await readAutoBackup(entry);
      confirmRestore(data, `Automatische backup van ${formatShort(entry.date)} om ${entry.time}`);
    } catch (e) {
      Alert.alert('Ongeldige backup', (e as Error).message);
    }
  }

  async function doExport() {
    setBusy(true);
    try {
      const res = await exportBackup(db);
      Alert.alert('Backup klaar 🎉', `${res.goals} doel(en) en ${res.workouts} trainingen bewaard.`);
    } catch (e) {
      Alert.alert('Backup mislukt', (e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function pickFolder() {
    const ok = await chooseBackupFolder(db);
    await refresh();
    if (ok) Alert.alert('Map gekozen 📁', 'Vanaf nu komt na elke loop ook een backup in deze map.');
  }

  function unlinkFolder() {
    Alert.alert('Map loskoppelen?', 'De backups die al in de map staan, blijven gewoon staan.', [
      { text: 'Annuleer', style: 'cancel' },
      {
        text: 'Loskoppelen',
        style: 'destructive',
        onPress: async () => {
          await forgetBackupFolder(db);
          await refresh();
        },
      },
    ]);
  }

  const lastAt = status?.lastAt ? new Date(status.lastAt) : null;
  const visible = showAll ? autos : autos.slice(0, 5);

  const autoCard = (
    <Card key="auto">
      <Text style={styles.title}>🤖 Automatische backup</Text>
      <Muted style={styles.text}>
        Na elke ingevoerde loop maakt de app vanzelf een backup op je toestel. De laatste {AUTO_KEEP} worden bewaard.
      </Muted>
      <Text style={styles.status}>
        {lastAt
          ? `✅ Laatste backup: ${lastAt.toLocaleString('nl-BE', { dateStyle: 'medium', timeStyle: 'short' })}`
          : '⏳ Nog geen automatische backup gemaakt'}
      </Text>

      <View style={styles.folderBox}>
        {status?.folderUri ? (
          <>
            <Text style={styles.folderTitle}>📁 Ook in je map: {folderLabel(status.folderUri)}</Text>
            <Muted>Deze backups blijven bewaard, ook als je de app verwijdert. Je vindt ze in de app Bestanden.</Muted>
            {status.folderError && (
              <Text style={styles.error}>⚠️ De laatste backup in de map lukte niet. Kies de map opnieuw.</Text>
            )}
            <View style={styles.row}>
              <View style={{ flex: 1 }}>
                <Button title="Andere map" variant="outline" color={colors.teal} onPress={pickFolder} />
              </View>
              <View style={{ flex: 1 }}>
                <Button title="Loskoppelen" variant="outline" color={colors.muted} onPress={unlinkFolder} />
              </View>
            </View>
          </>
        ) : (
          <>
            <Text style={styles.folderTitle}>💡 Tip: kies een backupmap</Text>
            <Muted>
              Backups in de app zelf verdwijnen als je de app verwijdert. Kies een map, bijvoorbeeld Documenten, dan
              komt er na elke loop ook een kopie in die map.
            </Muted>
            <View style={{ height: 10 }} />
            <Button title="Map kiezen 📁" color={colors.teal} onPress={pickFolder} />
          </>
        )}
      </View>
    </Card>
  );

  const restoreCard = (
    <Card key="restore">
      <Text style={styles.title}>📥 Backup inlezen</Text>
      {autos.length > 0 ? (
        <>
          <Muted style={styles.text}>Tik op een automatische backup om die terug te zetten.</Muted>
          {visible.map((e) => (
            <Pressable
              key={e.source + e.name}
              onPress={() => openAuto(e)}
              style={({ pressed }) => [styles.entry, pressed && { opacity: 0.6 }]}
            >
              <Text style={{ fontSize: 22 }}>{e.source === 'map' ? '📁' : '📱'}</Text>
              <View style={{ flex: 1 }}>
                <Text style={styles.entryTitle}>
                  {e.date === todayString() ? 'Vandaag' : formatShort(e.date)} om {e.time}
                </Text>
                <Muted style={{ fontSize: 12 }}>{e.source === 'map' ? 'in je backupmap' : 'in de app'}</Muted>
              </View>
              <Text style={{ color: colors.purple, fontWeight: '900' }}>Inlezen ›</Text>
            </Pressable>
          ))}
          {autos.length > 5 && (
            <Pressable onPress={() => setShowAll(!showAll)} style={{ padding: 8 }}>
              <Text style={styles.link}>{showAll ? 'Minder tonen' : `Alle ${autos.length} tonen`}</Text>
            </Pressable>
          )}
        </>
      ) : (
        <Muted style={styles.text}>Nog geen automatische backups. Je kunt wel een backupbestand kiezen.</Muted>
      )}
      <View style={{ height: 10 }} />
      <Button
        title="Ander bestand kiezen 📂"
        onPress={pickFile}
        disabled={busy}
        color={colors.purple}
        variant="outline"
      />
      <Muted style={{ marginTop: 8, fontSize: 12 }}>
        Na het opnieuw installeren van de app? Kies dan hier een bestand uit je backupmap of uit Google Drive.
      </Muted>
    </Card>
  );

  const exportCard = (
    <Card key="export">
      <Text style={styles.title}>📤 Backup delen</Text>
      <Muted style={styles.text}>
        Bewaar een backup buiten je toestel, bijvoorbeeld in Google Drive of je mail. Handig bij verlies of een nieuwe
        telefoon.
      </Muted>
      <Button title="Backup maken en delen" onPress={doExport} disabled={busy} color={colors.teal} />
    </Card>
  );

  const cards = actie === 'inlezen' ? [restoreCard, autoCard, exportCard] : [autoCard, exportCard, restoreCard];
  return <ScrollView contentContainerStyle={styles.page}>{cards}</ScrollView>;
}

const styles = StyleSheet.create({
  page: { padding: 16, gap: 16, paddingBottom: 40 },
  title: { fontSize: 18, fontWeight: '900', color: colors.ink },
  text: { marginVertical: 10 },
  status: { fontWeight: '800', color: colors.ink },
  folderBox: { marginTop: 14, padding: 14, borderRadius: radius.m, backgroundColor: '#E6FBF8', gap: 6 },
  folderTitle: { fontWeight: '900', color: colors.ink },
  row: { flexDirection: 'row', gap: 10, marginTop: 8 },
  error: { color: colors.red, fontWeight: '700' },
  entry: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: colors.line,
  },
  entryTitle: { fontWeight: '900', color: colors.ink, fontSize: 15 },
  link: { color: colors.purple, fontWeight: '800', textAlign: 'center' },
});
