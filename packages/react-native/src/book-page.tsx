import { useEffect, useState } from 'react';
import { Image, PixelRatio, Pressable, StyleSheet, Text, View } from 'react-native';
import { resolveUrl, type Book, type BookImage, type Hotspot } from '@foliflip/fold/book';
import { fitPage, largestImage, pickImages } from './images.ts';
import type { FlipBookProps } from './types.ts';

interface Props {
  book: Book;
  index: number;
  /** Width of the sheet, in points. */
  W: number;
  base: string | undefined;
  open: boolean;
  /** Enlarged, it needs its largest image. */
  sharp: boolean;
  /** Text of the button to load the image again. */
  retry: string;
  renderImage: FlipBookProps['renderImage'];
  onHotspot: (hotspot: Hotspot, pageIndex: number) => void;
  onError: (error: unknown, pageIndex: number) => void;
}

/** A page of a book made of images, with its hotspots. */
export function BookPageView({ book, index, W, base, open, sharp, retry, renderImage, onHotspot, onError }: Props) {
  const page = book.pages[index]!;
  const { wide, tall } = fitPage(page, book.pages[0]!);
  // Above 2.4 pixels per point the eye gains nothing and the memory doubles.
  const chosen = pickImages(page.images, W * wide * Math.min(PixelRatio.get(), 2.4));
  const best = sharp ? largestImage(page.images, chosen) : null;
  const address = (image: BookImage | null | undefined) => image && resolveUrl(image.src, base);
  /** The last image that arrived, all the ones that did not, and how many times they were asked for. */
  const [seen, setSeen] = useState('');
  const [lost, setLost] = useState<string[]>([]);
  const [tries, setTries] = useState(0);
  // The small one alone is not enough to read the page.
  const good = address(chosen[1] ?? chosen[0]);
  const failed = !!good && lost.includes(good);
  const again = () => {
    setLost([]);
    setTries(tries + 1);
  };
  // It may have failed before the reader got here.
  useEffect(() => {
    if (open && failed) again();
  }, [open]);

  const draw = (image: BookImage) => {
    const uri = address(image)!;
    const props = {
      source: { uri },
      style: { position: 'absolute', width: '100%', height: '100%' } as const,
      onLoad: () => {
        setSeen(uri);
        setLost((all) => all.filter((one) => one !== uri));
      },
      onError: () => {
        setLost((all) => [...all, uri]);
        onError(new Error(`foliflip: could not load an image of page ${index + 1}: ${uri}`), index);
      },
    };
    return renderImage ? renderImage(props) : <Image {...props} fadeDuration={0} resizeMode="stretch" />;
  };
  // Phones decode an image at the size of its view, so this one has a view of its own size, made smaller.
  const width = best ? best.width / PixelRatio.get() : 0;
  const percent = (n: number) => `${n * 100}%` as const;
  return (
    // Hotspots follow the image, not the sheet.
    <View style={{ position: 'absolute', left: percent((1 - wide) / 2), top: percent((1 - tall) / 2), width: percent(wide), height: percent(tall) }}>
      {chosen[0] && ![...chosen, best].some((image) => address(image) === seen) && (
        <View style={styles.middle} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
          <Text style={styles.number}>{index + 1}</Text>
        </View>
      )}
      <View
        accessible={!!(page.alt || page.text)}
        accessibilityRole="image"
        accessibilityLabel={[page.alt, page.text].filter(Boolean).join('\n')}
        accessibilityLanguage={book.lang}
        style={StyleSheet.absoluteFill}>
        {/* The small one stays below, so the page is never empty. */}
        {chosen.map((image, layer) => image && <View key={`${layer} ${tries}`} style={StyleSheet.absoluteFill}>{draw(image)}</View>)}
        {/* Clear until it loads, so the change does not blink. */}
        {best && (
          <View key={tries} style={[styles.sharp, { width, height: (width * page.height) / page.width, transform: [{ scale: (W * wide) / width }] }]}>{draw(best)}</View>
        )}
      </View>
      {page.hotspots?.map((hotspot) => (
        <Pressable
          key={hotspot.id}
          accessibilityRole={hotspot.href ? 'link' : 'button'}
          accessibilityLabel={hotspot.label}
          accessibilityLanguage={book.lang}
          onPress={() => onHotspot(hotspot, index)}
          style={({ pressed }) => [
            styles.hotspot,
            { left: percent(hotspot.x), top: percent(hotspot.y), width: percent(hotspot.w), height: percent(hotspot.h) },
            pressed && styles.pressed,
          ]}
        />
      ))}
      {failed && (
        <View pointerEvents="box-none" style={[styles.middle, styles.below]}>
          <Pressable accessibilityRole="button" onPress={again} style={({ pressed }) => [styles.retry, pressed && styles.held]}>
            <Text style={styles.text}>{retry}</Text>
          </Pressable>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  sharp: { position: 'absolute', left: 0, top: 0, transformOrigin: [0, 0, 0] },
  hotspot: { position: 'absolute', borderRadius: 4 },
  pressed: { backgroundColor: '#0002' },
  middle: { position: 'absolute', width: '100%', height: '100%', alignItems: 'center', justifyContent: 'center' },
  number: { color: '#6b6b66', fontSize: 28 },
  // Under the number.
  below: { paddingTop: 104 },
  retry: { minHeight: 44, paddingHorizontal: 20, borderRadius: 22, justifyContent: 'center', backgroundColor: '#1d1d1b' },
  held: { opacity: 0.7 },
  text: { color: '#fdfcf8', fontSize: 15 },
});
