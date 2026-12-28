// Opens a PDF by its address. To see it on a phone, from the root of the repository:
//   pnpm build && node scripts/try-react-native.mjs 0.89.1 ../pdf-app --pdf
import { FlipBook } from '@foliflip/react-native';
import { openPdf, PdfError, type PdfFile } from '@foliflip/react-native-pdf';
import { useEffect, useRef, useState } from 'react';
import { Button, Linking, StyleSheet, Text, TextInput, View } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';

export default function App() {
  const [address, setAddress] = useState('');
  const [password, setPassword] = useState('');
  const [pdf, setPdf] = useState<PdfFile>();
  const [status, setStatus] = useState('Write the address of a PDF');
  const opening = useRef<AbortController>(null);

  // Its memory is freed when another file takes its place, and when this screen goes away.
  useEffect(() => () => void pdf?.close(), [pdf]);
  useEffect(() => () => opening.current?.abort(), []);

  const open = async () => {
    opening.current?.abort();
    setPdf(undefined);
    const { signal } = (opening.current = new AbortController());
    try {
      const file = await openPdf(address.trim(), {
        password,
        signal,
        onProgress: (loaded, total) => setStatus(total ? `${Math.round((loaded / total) * 100)} %` : `${Math.round(loaded / 1024)} kB`),
        onLinkTap: ({ href }) => void Linking.openURL(href),
      });
      setPdf(file);
      setStatus(`${file.pageCount} pages`);
    } catch (error) {
      if (!signal.aborted) setStatus(error instanceof PdfError ? error.reason : String(error));
    }
  };

  return (
    <GestureHandlerRootView style={styles.screen}>
      <View style={styles.form}>
        <TextInput accessibilityLabel="Address" placeholder="https://" style={styles.field} value={address} onChangeText={setAddress} autoCapitalize="none" inputMode="url" />
        <TextInput accessibilityLabel="Password" placeholder="Password" style={styles.field} value={password} onChangeText={setPassword} secureTextEntry />
        <Button title="Open" onPress={open} />
      </View>
      <Text style={styles.status}>{status}</Text>
      {pdf && <FlipBook style={styles.book} {...pdf.source} />}
    </GestureHandlerRootView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#e8e4da', paddingVertical: 48 },
  form: { gap: 8, paddingHorizontal: 24 },
  field: { minHeight: 44, paddingHorizontal: 12, borderRadius: 8, backgroundColor: '#fdfcf8', color: '#1d1d1b' },
  status: { padding: 8, textAlign: 'center', color: '#1d1d1b' },
  book: { flex: 1 },
});
