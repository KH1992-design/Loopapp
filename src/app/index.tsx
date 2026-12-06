import React from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import { useGoalData } from '../db/useGoalData';
import { Button, Card, Muted, ProgressBar, Title } from '../components/ui';
import { WorkoutRow } from '../components/WorkoutRow';
import { addDays, daysBetween, formatLong, mondayOf } from '../lib/dates';
import { formatDuration, formatKm } from '../lib/format';
import { PHASE_LABELS, riegel, fiveKEquivalent } from '../lib/plan';
import { effectiveStatus, effectiveTargets } from '../lib/adapt';
import { colors } from '../theme/theme';

export default function Home() {
  const { loading, goal, workouts, adj, today } = useGoalData();

  if (loading) {
    return (
      <View style={styles.center}>
        <ActivityIndicator color={colors.orange} size="large" />
      </View>
    );
  }

  if (!goal) {
    return (
      <ScrollView contentContainerStyle={styles.page}>
        <View style={styles.hero}>
          <Text style={styles.heroEmoji}>🏃‍♀️💨</Text>
          <Text style={styles.heroTitle}>Klaar om te knallen?</Text>
          <Muted style={{ textAlign: 'center' }}>
            Kies een doel en Loopmaatje maakt een schema op maat dat meegroeit met jouw trainingen.
          </Muted>
        </View>
        <Button title="Stel je doel in 🎯" onPress={() => router.push('/doel')} />
        <View style={{ height: 12 }} />
        <Button
          title="Backup inlezen 📥"
          variant="outline"
          color={colors.purple}
          onPress={() => router.push('/backup?actie=inlezen')}
        />
      </ScrollView>
    );
  }

  const planned = workouts.filter((w) => w.type !== 'extra' && w.status !== 'geschrapt');
  const doneCount = planned.filter((w) => w.status === 'gedaan').length;
  const daysLeft = daysBetween(today, goal.raceDate);
  const monday = mondayOf(today);
  const sunday = addDays(monday, 6);
  const thisWeek = workouts.filter((w) => w.date >= monday && w.date <= sunday);
  const next = planned.find((w) => w.date >= today && effectiveStatus(w, today) === 'gepland');
  const currentPhase = (thisWeek.find((w) => w.phase) ?? next)?.phase;
  const totalKm = workouts.reduce((s, w) => s + (w.status === 'gedaan' ? (w.actualDistanceKm ?? 0) : 0), 0);
  const predicted = riegel(fiveKEquivalent(goal), 5, goal.distanceKm) * adj.paceFactor;
  const latest = adj.messages[0];

  return (
    <ScrollView contentContainerStyle={styles.page}>
      <Card style={{ backgroundColor: colors.purple }}>
        <Text style={styles.goalSmall}>{goal.name}</Text>
        <Text style={styles.goalBig}>
          {daysLeft > 0 ? `Nog ${daysLeft} dagen` : daysLeft === 0 ? 'Vandaag is de dag! 🎉' : 'Doel voorbij 🏅'}
        </Text>
        <Text style={styles.goalSmall}>
          {formatKm(goal.distanceKm)} op {formatLong(goal.raceDate)}
        </Text>
        <View style={{ marginTop: 14 }}>
          <ProgressBar value={planned.length ? doneCount / planned.length : 0} color={colors.yellow} />
          <Text style={[styles.goalSmall, { marginTop: 6 }]}>
            {doneCount} van {planned.length} trainingen gedaan
            {currentPhase ? ` · fase ${PHASE_LABELS[currentPhase].emoji} ${PHASE_LABELS[currentPhase].label}` : ''}
          </Text>
        </View>
      </Card>

      <View style={styles.stats}>
        <Stat emoji="📏" value={formatKm(totalKm)} label="gelopen" />
        <Stat emoji="⏱️" value={formatDuration(predicted)} label="verwachte tijd" />
        <Stat emoji="🔥" value={String(doneCount)} label="trainingen" />
      </View>

      {latest && (
        <Card style={styles.message}>
          <Text style={{ fontSize: 26 }}>{latest.emoji}</Text>
          <Text style={styles.messageText}>{latest.text}</Text>
        </Card>
      )}

      {next && (
        <Card>
          <Muted>{next.date === today ? 'Vandaag op het menu' : 'Volgende training'}</Muted>
          <WorkoutRow w={next} adj={adj} today={today} />
          {next.date === today && (
            <Button title="Training invoeren ✍️" onPress={() => router.push(`/training/${next.id}`)} />
          )}
          {next.date !== today && (
            <Muted style={{ marginTop: 4 }}>
              {workouts.some((w) => w.date === today && w.status === 'gedaan')
                ? 'Vandaag al gelopen. Top gedaan! 🎉'
                : `Afstand: ${formatKm(effectiveTargets(next, adj, today).km)}. Rustdag vandaag? Geniet ervan! 🛋️`}
            </Muted>
          )}
        </Card>
      )}

      <Card>
        <Title>Deze week</Title>
        {thisWeek.length === 0 ? (
          <Muted style={{ marginTop: 8 }}>Geen trainingen deze week.</Muted>
        ) : (
          thisWeek.map((w) => <WorkoutRow key={w.id} w={w} adj={adj} today={today} />)
        )}
      </Card>

      <View style={{ gap: 10 }}>
        <Button title="Volledig schema 🗓️" color={colors.teal} onPress={() => router.push('/schema')} />
        <Button title="Losse loop toevoegen ✨" color={colors.pink} onPress={() => router.push('/extra')} />
        <Button title="Voorbereidingswedstrijd 🏅" color={colors.green} onPress={() => router.push('/voorbereiding')} />
        <Button
          title="Ziek of geblesseerd? 🤒"
          variant="outline"
          color={colors.orange}
          onPress={() => router.push('/pauze')}
        />
        <View style={{ flexDirection: 'row', gap: 10 }}>
          <View style={{ flex: 1 }}>
            <Button title="Backups 💾" variant="outline" color={colors.purple} onPress={() => router.push('/backup')} />
          </View>
          <View style={{ flex: 1 }}>
            <Button
              title="Backup inlezen 📥"
              variant="outline"
              color={colors.purple}
              onPress={() => router.push('/backup?actie=inlezen')}
            />
          </View>
        </View>
        <Button title="Nieuw doel 🎯" variant="outline" color={colors.orange} onPress={() => router.push('/doel')} />
      </View>
    </ScrollView>
  );
}

function Stat({ emoji, value, label }: { emoji: string; value: string; label: string }) {
  return (
    <Card style={styles.stat}>
      <Text style={{ fontSize: 22 }}>{emoji}</Text>
      <Text style={styles.statValue}>{value}</Text>
      <Muted style={{ fontSize: 12 }}>{label}</Muted>
    </Card>
  );
}

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  page: { padding: 16, gap: 16, paddingBottom: 40 },
  hero: { alignItems: 'center', paddingVertical: 40, gap: 10 },
  heroEmoji: { fontSize: 64 },
  heroTitle: { fontSize: 28, fontWeight: '900', color: colors.ink },
  goalSmall: { color: '#ffffffcc', fontWeight: '700' },
  goalBig: { color: '#fff', fontSize: 30, fontWeight: '900', marginVertical: 4 },
  stats: { flexDirection: 'row', gap: 10 },
  stat: { flex: 1, alignItems: 'center', padding: 12 },
  statValue: { fontSize: 16, fontWeight: '900', color: colors.ink, marginTop: 4 },
  message: { flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: '#FFF1C2' },
  messageText: { flex: 1, color: colors.ink, fontWeight: '700' },
});
