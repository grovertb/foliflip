import type { ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { MAX } from './lens.ts';

interface Props {
  name: string;
  previous: string;
  next: string;
  status: string;
  /** A new page number is not announced. */
  quiet: boolean;
  rtl: boolean;
  canPrev: boolean;
  canNext: boolean;
  advance: (step: 1 | -1) => void;
  /** Null without zoom. */
  zoom: { in: string; out: string; scale: number; step: (way: 1 | -1) => void } | null;
}

/** Previous, page number and next, between the buttons of the zoom. */
export function Controls({ name, previous, next, status, quiet, rtl, canPrev, canNext, advance, zoom }: Props) {
  const button = (label: string, enabled: boolean, press: () => void, icon: ReactNode) => (
    // Not `disabled`: a screen reader would lose its place at the last page.
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: !enabled }}
      onPress={press}
      style={({ pressed }) => [styles.button, pressed && styles.pressed, !enabled && styles.off]}>
      {icon}
    </Pressable>
  );
  const turn = (step: 1 | -1, label: string, enabled: boolean) =>
    button(label, enabled, () => advance(step), <View style={[styles.arrow, { transform: [{ rotate: step > 0 === rtl ? '-135deg' : '45deg' }] }]} />);
  return (
    // Android must keep the bar as a view: it reads its buttons in its direction.
    <View collapsable={false} style={[styles.bar, zoom && styles.full, rtl && styles.reverse]}>
      {zoom && button(zoom.out, zoom.scale > 1, () => zoom.step(-1), <View style={styles.line} />)}
      {turn(-1, previous, canPrev)}
      <View
        accessible
        style={styles.middle}
        accessibilityRole="adjustable"
        accessibilityLabel={name}
        accessibilityValue={{ text: status }}
        accessibilityLiveRegion={quiet ? 'none' : 'polite'}
        accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
        onAccessibilityAction={(e) => advance(e.nativeEvent.actionName === 'increment' ? 1 : -1)}>
        {/* Android would stop again on it. */}
        <Text importantForAccessibility="no" style={styles.status}>{status}</Text>
      </View>
      {turn(1, next, canNext)}
      {zoom && button(zoom.in, zoom.scale < MAX, () => zoom.step(1), <><View style={styles.line} /><View style={[styles.line, styles.upright]} /></>)}
    </View>
  );
}

const INK = '#1d1d1b';
const styles = StyleSheet.create({
  // On its own paper, to be seen over any background.
  bar: { flexDirection: 'row', direction: 'ltr', alignSelf: 'center', alignItems: 'center', gap: 12, marginVertical: 8, borderRadius: 22, backgroundColor: '#fdfcf8' },
  // The five fit in a phone of 320 points.
  full: { gap: 2 },
  reverse: { direction: 'rtl' },
  button: { direction: 'ltr', width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  pressed: { backgroundColor: '#8883' },
  off: { opacity: 0.35 },
  arrow: { width: 11, height: 11, borderTopWidth: 2, borderRightWidth: 2, borderColor: INK },
  line: { width: 15, height: 2, backgroundColor: INK },
  upright: { position: 'absolute', transform: [{ rotate: '90deg' }] },
  // With large text it takes more lines, and the buttons stay on the screen.
  middle: { flexShrink: 1 },
  status: { minWidth: 130, textAlign: 'center', color: INK, fontSize: 15, fontVariant: ['tabular-nums'] },
});
