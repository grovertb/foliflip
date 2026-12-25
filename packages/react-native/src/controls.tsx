import { Pressable, StyleSheet, Text, View } from 'react-native';

interface Props {
  name: string;
  previous: string;
  next: string;
  status: string;
  rtl: boolean;
  canPrev: boolean;
  canNext: boolean;
  advance: (step: 1 | -1) => void;
}

/** Previous, page number and next. */
export function Controls({ name, previous, next, status, rtl, canPrev, canNext, advance }: Props) {
  const button = (step: 1 | -1, label: string, enabled: boolean) => (
    // Not `disabled`: a screen reader would lose its place at the last page.
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: !enabled }}
      onPress={() => advance(step)}
      style={({ pressed }) => [styles.button, pressed && styles.pressed, !enabled && styles.off]}>
      <View style={[styles.arrow, { transform: [{ rotate: step > 0 === rtl ? '-135deg' : '45deg' }] }]} />
    </Pressable>
  );
  return (
    <View style={[styles.bar, rtl && styles.reverse]}>
      {button(-1, previous, canPrev)}
      <View
        accessible
        accessibilityRole="adjustable"
        accessibilityLabel={name}
        accessibilityValue={{ text: status }}
        accessibilityLiveRegion="polite"
        accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
        onAccessibilityAction={(e) => advance(e.nativeEvent.actionName === 'increment' ? 1 : -1)}>
        <Text style={styles.status}>{status}</Text>
      </View>
      {button(1, next, canNext)}
    </View>
  );
}

const INK = '#1d1d1b';
const styles = StyleSheet.create({
  // On its own paper, to be seen over any background.
  bar: { flexDirection: 'row', direction: 'ltr', alignSelf: 'center', alignItems: 'center', gap: 12, marginVertical: 8, borderRadius: 22, backgroundColor: '#fdfcf8' },
  reverse: { flexDirection: 'row-reverse' },
  button: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  pressed: { backgroundColor: '#8883' },
  off: { opacity: 0.35 },
  arrow: { width: 11, height: 11, borderTopWidth: 2, borderRightWidth: 2, borderColor: INK },
  status: { minWidth: 130, textAlign: 'center', color: INK, fontSize: 15, fontVariant: ['tabular-nums'] },
});
