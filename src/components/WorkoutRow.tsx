import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import type { Workout } from '../lib/types';
import { TYPE_STYLE } from '../lib/plan';
import { effectiveStatus, effectiveTargets, inComeback, type Adjustment } from '../lib/adapt';
import { SKIP_LABELS } from '../lib/reschedule';
import { formatShort } from '../lib/dates';
import { formatKm, formatPace } from '../lib/format';
import { colors, radius } from '../theme/theme';

export function WorkoutRow({ w, adj, today }: { w: Workout; adj: Adjustment; today: string }) {
  const style = TYPE_STYLE[w.type];
  const status = effectiveStatus(w, today);
  const t = effectiveTargets(w, adj, today);
  const isToday = w.date === today;
  const skipped = status === 'geschrapt';
  const badge =
    status === 'gedaan'
      ? '✅'
      : skipped
        ? SKIP_LABELS[w.skipReason ?? 'andere'].emoji
        : status === 'gemist'
          ? '💤'
          : isToday
            ? '👉'
            : '';
  const extraInfo = [
    w.movedFrom ? `📅 verplaatst van ${formatShort(w.movedFrom)}` : null,
    inComeback(w, adj) ? '🌱 herstartweek' : null,
  ]
    .filter(Boolean)
    .join(' · ');

  return (
    <Pressable
      onPress={() => router.push(`/training/${w.id}`)}
      style={({ pressed }) => [
        styles.row,
        isToday && styles.today,
        (status === 'gemist' || skipped) && { opacity: 0.55 },
        pressed && { opacity: 0.7 },
      ]}
    >
      <View style={[styles.icon, { backgroundColor: style.color + '22' }]}>
        <Text style={{ fontSize: 22 }}>{style.emoji}</Text>
      </View>
      <View style={{ flex: 1 }}>
        <Text style={styles.date}>{formatShort(w.date)}</Text>
        <Text style={[styles.title, skipped && { textDecorationLine: 'line-through' }]}>{w.title}</Text>
        <Text style={styles.sub}>
          {skipped
            ? `Geschrapt · ${SKIP_LABELS[w.skipReason ?? 'andere'].label.toLowerCase()}`
            : status === 'gedaan' && w.actualDistanceKm != null
              ? `Gelopen: ${formatKm(w.actualDistanceKm)}${
                  w.actualTimeSec ? ` · ${formatPace(w.actualTimeSec / w.actualDistanceKm)}/km` : ''
                }`
              : `${formatKm(t.km)}${t.pace ? ` · ${formatPace(t.pace)}/km` : ''}`}
        </Text>
        {!!extraInfo && <Text style={styles.info}>{extraInfo}</Text>}
      </View>
      <Text style={{ fontSize: 20 }}>{badge}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 10,
    paddingHorizontal: 10,
    borderRadius: radius.m,
  },
  today: { backgroundColor: colors.yellow + '33' },
  icon: { width: 46, height: 46, borderRadius: 23, alignItems: 'center', justifyContent: 'center' },
  date: { fontSize: 12, fontWeight: '700', color: colors.muted, textTransform: 'uppercase' },
  title: { fontSize: 16, fontWeight: '800', color: colors.ink },
  sub: { fontSize: 13, color: colors.muted, marginTop: 1 },
  info: { fontSize: 12, color: colors.purple, fontWeight: '700', marginTop: 2 },
});
