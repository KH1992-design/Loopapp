import React from 'react';
import { Stack } from 'expo-router/stack';
import { SQLiteProvider } from 'expo-sqlite';
import { StatusBar } from 'expo-status-bar';
import { DB_NAME, migrate } from '../db/database';
import { colors } from '../theme/theme';

export default function RootLayout() {
  return (
    <SQLiteProvider databaseName={DB_NAME} onInit={migrate}>
      <StatusBar style="dark" />
      <Stack
        screenOptions={{
          headerStyle: { backgroundColor: colors.bg },
          headerShadowVisible: false,
          headerTintColor: colors.ink,
          headerTitleStyle: { fontWeight: '800' },
          contentStyle: { backgroundColor: colors.bg },
        }}
      >
        <Stack.Screen name="index" options={{ title: 'Loopmaatje 🏃' }} />
        <Stack.Screen name="doel" options={{ title: 'Nieuw doel 🎯' }} />
        <Stack.Screen name="schema" options={{ title: 'Mijn schema 🗓️' }} />
        <Stack.Screen name="training/[id]" options={{ title: 'Training' }} />
        <Stack.Screen name="extra" options={{ title: 'Losse loop ✨' }} />
        <Stack.Screen name="backup" options={{ title: 'Backups 💾' }} />
        <Stack.Screen name="voorbereiding" options={{ title: 'Voorbereidingswedstrijd 🏅' }} />
        <Stack.Screen name="pauze" options={{ title: 'Trainingen schrappen 🤒' }} />
      </Stack>
    </SQLiteProvider>
  );
}
