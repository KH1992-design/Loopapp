import type { SQLiteDatabase } from 'expo-sqlite';
import { File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import * as DocumentPicker from 'expo-document-picker';
import { backupFileName, createBackup, parseBackup, type BackupData } from '../lib/backup';
import { getAllGoals, getAllWorkouts, replaceAll } from './database';

/**
 * Schrijft alle gegevens naar een JSON-bestand en opent het deelmenu van
 * Android, zodat je het kunt bewaren in Google Drive, Bestanden, mail, ...
 */
export async function exportBackup(db: SQLiteDatabase): Promise<{ goals: number; workouts: number }> {
  const goals = await getAllGoals(db);
  const workouts = await getAllWorkouts(db);
  const data = createBackup(goals, workouts);

  const file = new File(Paths.cache, backupFileName());
  if (file.exists) file.delete();
  file.create();
  file.write(JSON.stringify(data, null, 2));

  if (!(await Sharing.isAvailableAsync())) {
    throw new Error('Delen is niet beschikbaar op dit toestel.');
  }
  await Sharing.shareAsync(file.uri, {
    mimeType: 'application/json',
    dialogTitle: 'Bewaar je Loopmaatje-backup',
  });
  return { goals: goals.length, workouts: workouts.length };
}

/** Laat de gebruiker een backupbestand kiezen en controleert het. Null = geannuleerd. */
export async function pickBackup(): Promise<BackupData | null> {
  const res = await DocumentPicker.getDocumentAsync({
    type: ['application/json', 'text/plain', '*/*'],
    copyToCacheDirectory: true,
    multiple: false,
  });
  if (res.canceled || !res.assets?.length) return null;
  const text = await new File(res.assets[0].uri).text();
  return parseBackup(text);
}

/** Vervangt alle huidige gegevens door die van de backup. */
export async function restoreBackup(db: SQLiteDatabase, data: BackupData): Promise<void> {
  await replaceAll(db, data.goals, data.workouts);
}
