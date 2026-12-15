import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

export const colors = {
  bg: '#0b1d2a', card: '#122b3d', ink: '#e8f1f6', muted: '#9db8c6',
  accent: '#ffb454', good: '#7fd08c', warn: '#ff7a66', line: '#23455c',
};
export const s = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg, padding: 16 },
  h1: { color: colors.ink, fontSize: 22, fontWeight: '700', marginBottom: 4 },
  h2: { color: colors.ink, fontSize: 16, fontWeight: '600', marginTop: 18, marginBottom: 8 },
  body: { color: colors.ink, fontSize: 15, lineHeight: 21 },
  muted: { color: colors.muted, fontSize: 13, lineHeight: 18 },
  big: { color: colors.ink, fontSize: 40, fontWeight: '700' },
  card: { backgroundColor: colors.card, borderRadius: 12, padding: 14, marginBottom: 12 },
  row: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 8 },
  input: { backgroundColor: '#0e2436', color: colors.ink, borderColor: colors.line,
    borderWidth: 1, borderRadius: 8, paddingHorizontal: 10, paddingVertical: 8,
    fontSize: 16, minWidth: 76 },
});
export function Btn({ label, onPress, primary, danger, disabled }: {
  label: string; onPress: () => void; primary?: boolean; danger?: boolean; disabled?: boolean;
}) {
  return (
    <Pressable onPress={onPress} disabled={disabled}
      style={({ pressed }) => ({
        backgroundColor: danger ? colors.warn : primary ? colors.accent : colors.card,
        borderColor: colors.line, borderWidth: 1, borderRadius: 10,
        paddingHorizontal: 14, paddingVertical: 10, opacity: disabled ? 0.4 : pressed ? 0.7 : 1,
      })}>
      <Text style={{ color: primary || danger ? '#14202a' : colors.ink,
        fontWeight: '600', fontSize: 15 }}>{label}</Text>
    </Pressable>
  );
}
export function Chip({ label, active, onPress }: {
  label: string; active?: boolean; onPress?: () => void;
}) {
  return (
    <Pressable onPress={onPress} disabled={!onPress}
      style={{ backgroundColor: active ? colors.accent : '#0e2436',
        borderColor: colors.line, borderWidth: 1, borderRadius: 999,
        paddingHorizontal: 12, paddingVertical: 6 }}>
      <Text style={{ color: active ? '#14202a' : colors.ink, fontSize: 13, fontWeight: '600' }}>
        {label}
      </Text>
    </Pressable>
  );
}
export function Note({ children }: { children: React.ReactNode }) {
  return <View style={{ marginTop: 8 }}><Text style={s.muted}>{children}</Text></View>;
}
