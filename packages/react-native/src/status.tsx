import { Pressable, StyleSheet, Text, View } from 'react-native';

/** What a page shows until its image arrives. */
export const PageNumber = ({ index }: { index: number }) => (
  <View style={styles.middle} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
    <Text style={styles.number}>{index + 1}</Text>
  </View>
);

/** The button of a page whose image did not arrive. */
export const Retry = ({ text, onPress }: { text: string; onPress: () => void }) => (
  <View pointerEvents="box-none" style={[styles.middle, styles.below]}>
    <Pressable accessibilityRole="button" onPress={onPress} style={({ pressed }) => [styles.retry, pressed && styles.held]}>
      <Text style={styles.text}>{text}</Text>
    </Pressable>
  </View>
);

const styles = StyleSheet.create({
  middle: { position: 'absolute', width: '100%', height: '100%', alignItems: 'center', justifyContent: 'center' },
  number: { color: '#6b6b66', fontSize: 28 },
  // Under the number.
  below: { paddingTop: 104 },
  retry: { minHeight: 44, paddingHorizontal: 20, borderRadius: 22, justifyContent: 'center', backgroundColor: '#1d1d1b' },
  held: { opacity: 0.7 },
  text: { color: '#fdfcf8', fontSize: 15 },
});
