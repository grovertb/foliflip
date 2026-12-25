// A book whose pages are live views. To see it on a phone or a simulator, from the root of the repository:
//   pnpm build && node scripts/try-react-native.mjs
import { FlipBook } from '@foliflip/react-native';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';

const trees = [
  { name: 'Oak', color: '#5b7f4b', about: 'Lives for centuries. Its acorns feed jays, deer and wild boar.' },
  { name: 'Birch', color: '#c9a227', about: 'One of the first trees to grow on bare land.' },
  { name: 'Pine', color: '#2f6f62', about: 'Keeps its needles in winter.' },
  { name: 'Maple', color: '#b5482f', about: 'Its sap becomes syrup, and its leaves turn red in autumn.' },
  { name: 'Willow', color: '#7d9b3c', about: 'Likes to have its roots near the water.' },
  { name: 'Olive', color: '#6b705c', about: 'Some that still give fruit are over a thousand years old.' },
];

export default function App() {
  // Above FlipBook, because a page loses its state when it is far from the open one.
  const [seen, setSeen] = useState<string[]>([]);
  const toggle = (name: string) => setSeen((all) => (all.includes(name) ? all.filter((it) => it !== name) : [...all, name]));

  const page = (index: number) => {
    const tree = trees[index - 1];
    if (!tree)
      return (
        <View style={[styles.page, styles.cover]}>
          <Text accessibilityRole="header" style={[styles.title, styles.light]}>Six trees</Text>
          <Text style={[styles.text, styles.light]}>You have seen {seen.length}</Text>
        </View>
      );
    const done = seen.includes(tree.name);
    return (
      <View style={styles.page}>
        <View style={[styles.crown, { backgroundColor: tree.color }]} />
        <View style={styles.trunk} />
        <Text accessibilityRole="header" style={styles.title}>{tree.name}</Text>
        <Text style={styles.text}>{tree.about}</Text>
        <Pressable accessibilityRole="button" onPress={() => toggle(tree.name)} style={[styles.button, done && { backgroundColor: tree.color }]}>
          <Text style={[styles.text, done && styles.light]}>{done ? 'Seen' : 'I have seen one'}</Text>
        </Pressable>
      </View>
    );
  };

  return (
    <GestureHandlerRootView style={styles.screen}>
      <FlipBook style={styles.book} pageCount={trees.length + 1} pageAspectRatio={0.7} labels={{ book: 'Six trees' }} renderPage={page} />
    </GestureHandlerRootView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#e8e4da', paddingVertical: 48 },
  book: { flex: 1 },
  page: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 16, padding: 24, backgroundColor: '#fdfcf8' },
  cover: { backgroundColor: '#26413c' },
  crown: { width: 120, height: 120, borderRadius: 60 },
  trunk: { width: 14, height: 48, marginTop: -28, backgroundColor: '#6b4f3a' },
  title: { fontSize: 30, fontWeight: '700', color: '#1d1d1b' },
  text: { fontSize: 16, textAlign: 'center', color: '#1d1d1b' },
  light: { color: '#fff' },
  button: { minHeight: 44, justifyContent: 'center', paddingHorizontal: 20, borderRadius: 22, backgroundColor: '#ece7db' },
});
