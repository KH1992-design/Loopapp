import type { SQLiteDatabase } from 'expo-sqlite';
import { Directory, File, Paths } from 'expo-file-system';
import { createBackup, parseBackup, type BackupData } from '../lib/backup';
import { AUTO_KEEP, autoBackupMoment, autoBackupName, isAutoBackupName, namesToPrune } from '../lib/autoBackup';
import { getAllGoals, getAllWorkouts, getSetting, setSetting } from './database';

// Automatische backups op het toestel, op twee plaatsen:
//  1. altijd in de eigen opslag van de app (verdwijnt als je de app verwijdert);
//  2. optioneel in een map die je zelf kiest, bv. Documenten/Loopmaatje.
//     Die blijft bestaan als je de app verwijdert en zie je in de app Bestanden.

export type BackupSource = 'app' | 'map';

export interface AutoBackupEntry {
  source: BackupSource;
  name: string;
  date: string; // JJJJ-MM-DD
  time: string; // UU:MM
  file: File;
}

function appDir(): Directory {
  const dir = new Directory(Paths.document, 'backups');
  if (!dir.exists) dir.create({ intermediates: true });
  return dir;
}

async function folderDir(db: SQLiteDatabase): Promise<Directory | null> {
  const uri = await getSetting(db, 'backupFolderUri');
  return uri ? new Directory(uri) : null;
}

function autoFiles(dir: Directory): File[] {
  return dir.list().filter((e): e is File => e instanceof File && isAutoBackupName(e.name));
}

function prune(dir: Directory) {
  const files = autoFiles(dir);
  const remove = new Set(
    namesToPrune(
      files.map((f) => f.name),
      AUTO_KEEP,
    ),
  );
  files
    .filter((f) => remove.has(f.name))
    .forEach((f) => {
      try {
        f.delete();
      } catch {
        // niet erg: dan blijft er een backup extra staan
      }
    });
}

let running: Promise<void> | null = null;

/**
 * Maakt een automatische backup. Wordt aangeroepen na elke ingevoerde loop en
 * na andere wijzigingen. Gooit nooit een fout: de app mag hier niet op vastlopen.
 */
export function runAutoBackup(db: SQLiteDatabase): Promise<void> {
  // Wacht op een eventuele lopende backup, zodat er nooit twee tegelijk schrijven.
  const next = (running ?? Promise.resolve()).then(() => doAutoBackup(db)).catch(() => {});
  running = next;
  return next;
}

async function doAutoBackup(db: SQLiteDatabase): Promise<void> {
  const goals = await getAllGoals(db);
  const workouts = await getAllWorkouts(db);
  if (goals.length === 0 && workouts.length === 0) return; // niets om te bewaren
  const text = JSON.stringify(createBackup(goals, workouts));
  const name = autoBackupName();

  // 1. In de app zelf
  try {
    const dir = appDir();
    const file = new File(dir, name);
    if (file.exists) file.delete();
    file.create();
    file.write(text);
    prune(dir);
  } catch {
    // ga verder met de map
  }

  // 2. In de gekozen map
  const folder = await folderDir(db);
  if (folder) {
    try {
      const file = folder.createFile(name, 'application/json');
      file.write(text);
      prune(folder);
      await setSetting(db, 'lastFolderError', null);
    } catch (e) {
      await setSetting(db, 'lastFolderError', (e as Error).message || 'Onbekende fout');
    }
  }

  await setSetting(db, 'lastAutoBackupAt', new Date().toISOString());
}

/** Alle automatische backups, nieuwste eerst. */
export async function listAutoBackups(db: SQLiteDatabase): Promise<AutoBackupEntry[]> {
  const entries: AutoBackupEntry[] = [];
  const add = (source: BackupSource, dir: Directory) => {
    for (const file of autoFiles(dir)) {
      const m = autoBackupMoment(file.name);
      if (m) entries.push({ source, name: file.name, ...m, file });
    }
  };
  try {
    add('app', appDir());
  } catch {}
  try {
    const folder = await folderDir(db);
    if (folder) add('map', folder);
  } catch {}
  return entries.sort((a, b) => (a.name < b.name ? 1 : a.name > b.name ? -1 : a.source === 'map' ? -1 : 1));
}

export async function readAutoBackup(entry: AutoBackupEntry): Promise<BackupData> {
  return parseBackup(await entry.file.text());
}

/** Laat de gebruiker een map kiezen. Geeft false als hij annuleert. */
export async function chooseBackupFolder(db: SQLiteDatabase): Promise<boolean> {
  let dir: Directory;
  try {
    dir = await Directory.pickDirectoryAsync();
  } catch {
    return false; // geannuleerd
  }
  await setSetting(db, 'backupFolderUri', dir.uri);
  await setSetting(db, 'lastFolderError', null);
  await runAutoBackup(db); // meteen een eerste backup in de nieuwe map
  return true;
}

export async function forgetBackupFolder(db: SQLiteDatabase): Promise<void> {
  await setSetting(db, 'backupFolderUri', null);
  await setSetting(db, 'lastFolderError', null);
}

export interface AutoBackupStatus {
  lastAt: string | null;
  folderUri: string | null;
  folderError: string | null;
}

export async function getAutoBackupStatus(db: SQLiteDatabase): Promise<AutoBackupStatus> {
  return {
    lastAt: await getSetting(db, 'lastAutoBackupAt'),
    folderUri: await getSetting(db, 'backupFolderUri'),
    folderError: await getSetting(db, 'lastFolderError'),
  };
}

/** Maakt een leesbare naam van een map-URI, bv. 'Documents/Loopmaatje'. */
export function folderLabel(uri: string): string {
  try {
    const decoded = decodeURIComponent(uri);
    const part = decoded.split('/tree/')[1] ?? decoded;
    return part.replace(/^primary:/, '').replace(/^.*:/, '') || 'gekozen map';
  } catch {
    return 'gekozen map';
  }
}
