import React from 'react';
import {
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
  type StyleProp,
  type TextInputProps,
  type ViewStyle,
} from 'react-native';
import { colors, radius, shadow, EFFORT_EMOJI } from '../theme/theme';

export function Card({ children, style }: { children: React.ReactNode; style?: StyleProp<ViewStyle> }) {
  return <View style={[styles.card, style]}>{children}</View>;
}

export function Title({ children }: { children: React.ReactNode }) {
  return <Text style={styles.title}>{children}</Text>;
}

export function Label({ children }: { children: React.ReactNode }) {
  return <Text style={styles.label}>{children}</Text>;
}

export function Muted({ children, style }: { children: React.ReactNode; style?: object }) {
  return <Text style={[styles.muted, style]}>{children}</Text>;
}

export function Button({
  title,
  onPress,
  color = colors.orange,
  variant = 'solid',
  disabled,
}: {
  title: string;
  onPress: () => void;
  color?: string;
  variant?: 'solid' | 'outline';
  disabled?: boolean;
}) {
  const solid = variant === 'solid';
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      style={({ pressed }) => [
        styles.button,
        solid ? { backgroundColor: color } : { borderColor: color, borderWidth: 2, backgroundColor: 'transparent' },
        pressed && { transform: [{ scale: 0.97 }], opacity: 0.9 },
        disabled && { opacity: 0.4 },
      ]}
    >
      <Text style={[styles.buttonText, { color: solid ? '#fff' : color }]}>{title}</Text>
    </Pressable>
  );
}

export function Chip({
  label,
  selected,
  onPress,
  color = colors.purple,
}: {
  label: string;
  selected: boolean;
  onPress: () => void;
  color?: string;
}) {
  return (
    <Pressable
      onPress={onPress}
      style={[styles.chip, selected ? { backgroundColor: color, borderColor: color } : null]}
    >
      <Text style={[styles.chipText, selected && { color: '#fff' }]}>{label}</Text>
    </Pressable>
  );
}

export function Input(props: TextInputProps) {
  return <TextInput placeholderTextColor={colors.muted} {...props} style={[styles.input, props.style]} />;
}

export function ProgressBar({ value, color = colors.teal }: { value: number; color?: string }) {
  const pct = Math.max(0, Math.min(1, value)) * 100;
  return (
    <View style={styles.progressTrack}>
      <View style={[styles.progressFill, { width: `${pct}%`, backgroundColor: color }]} />
    </View>
  );
}

export function EffortPicker({ value, onChange }: { value: number; onChange: (n: number) => void }) {
  return (
    <View>
      <View style={styles.effortRow}>
        {EFFORT_EMOJI.map((e, i) => {
          const n = i + 1;
          const sel = n === value;
          return (
            <Pressable key={n} onPress={() => onChange(n)} style={[styles.effort, sel && styles.effortSel]}>
              <Text style={{ fontSize: sel ? 22 : 16 }}>{e}</Text>
              <Text style={[styles.effortNum, sel && { color: '#fff' }]}>{n}</Text>
            </Pressable>
          );
        })}
      </View>
      <Muted style={{ textAlign: 'center', marginTop: 6 }}>
        {value <= 3
          ? 'Makkie!'
          : value <= 5
            ? 'Lekker te doen'
            : value <= 7
              ? 'Stevig werk'
              : value <= 9
                ? 'Zwaar!'
                : 'Alles gegeven'}
      </Muted>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { backgroundColor: colors.card, borderRadius: radius.l, padding: 18, ...shadow },
  title: { fontSize: 22, fontWeight: '800', color: colors.ink },
  label: { fontSize: 14, fontWeight: '700', color: colors.ink, marginBottom: 8, marginTop: 14 },
  muted: { fontSize: 14, color: colors.muted },
  button: { borderRadius: radius.pill, paddingVertical: 15, paddingHorizontal: 22, alignItems: 'center' },
  buttonText: { fontSize: 16, fontWeight: '800' },
  chip: {
    borderRadius: radius.pill,
    borderWidth: 2,
    borderColor: colors.line,
    paddingVertical: 8,
    paddingHorizontal: 14,
    backgroundColor: '#fff',
    marginRight: 8,
    marginBottom: 8,
  },
  chipText: { fontWeight: '700', color: colors.ink },
  input: {
    backgroundColor: '#fff',
    borderRadius: radius.m,
    borderWidth: 2,
    borderColor: colors.line,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 16,
    color: colors.ink,
  },
  progressTrack: { height: 12, borderRadius: radius.pill, backgroundColor: colors.line, overflow: 'hidden' },
  progressFill: { height: '100%', borderRadius: radius.pill },
  effortRow: { flexDirection: 'row', justifyContent: 'space-between' },
  effort: { alignItems: 'center', paddingVertical: 6, width: '9.5%', borderRadius: radius.s },
  effortSel: { backgroundColor: colors.purple },
  effortNum: { fontSize: 11, fontWeight: '700', color: colors.muted },
});
