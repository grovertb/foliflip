import { Image, PixelRatio, Pressable, StyleSheet, View } from 'react-native';
import { resolveUrl, type Book, type BookImage, type Hotspot } from '@foliflip/fold/book';
import { fitPage, largestImage, pickImages } from './images.ts';
import type { FlipBookProps } from './types.ts';

interface Props {
  book: Book;
  index: number;
  /** Width of the sheet, in points. */
  W: number;
  base: string | undefined;
  /** Enlarged, it needs its largest image. */
  sharp: boolean;
  renderImage: FlipBookProps['renderImage'];
  onHotspot: (hotspot: Hotspot, pageIndex: number) => void;
  onError: (error: unknown, pageIndex: number) => void;
}

/** A page of a book made of images, with its hotspots. */
export function BookPageView({ book, index, W, base, sharp, renderImage, onHotspot, onError }: Props) {
  const page = book.pages[index]!;
  const { wide, tall } = fitPage(page, book.pages[0]!);
  // Above 2.4 pixels per point the eye gains nothing and the memory doubles.
  const chosen = pickImages(page.images, W * wide * Math.min(PixelRatio.get(), 2.4));
  const best = sharp ? largestImage(page.images, chosen) : null;
  const draw = (image: BookImage) => {
    const uri = resolveUrl(image.src, base);
    const props = {
      source: { uri },
      style: { position: 'absolute', width: '100%', height: '100%' } as const,
      onError: () => onError(new Error(`foliflip: could not load an image of page ${index + 1}: ${uri}`), index),
    };
    return renderImage ? renderImage(props) : <Image {...props} fadeDuration={0} resizeMode="stretch" />;
  };
  // Phones decode an image at the size of its view, so this one has a view of its own size, made smaller.
  const width = best ? best.width / PixelRatio.get() : 0;
  const percent = (n: number) => `${n * 100}%` as const;
  return (
    // Hotspots follow the image, not the sheet.
    <View style={{ position: 'absolute', left: percent((1 - wide) / 2), top: percent((1 - tall) / 2), width: percent(wide), height: percent(tall) }}>
      <View
        accessible={!!(page.alt || page.text)}
        accessibilityRole="image"
        accessibilityLabel={[page.alt, page.text].filter(Boolean).join('\n')}
        accessibilityLanguage={book.lang}
        style={StyleSheet.absoluteFill}>
        {/* The small one stays below, so the page is never empty. */}
        {chosen.map((image, layer) => image && <View key={layer} style={StyleSheet.absoluteFill}>{draw(image)}</View>)}
        {/* Clear until it loads, so the change does not blink. */}
        {best && (
          <View style={[styles.sharp, { width, height: (width * page.height) / page.width, transform: [{ scale: (W * wide) / width }] }]}>{draw(best)}</View>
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
    </View>
  );
}

const styles = StyleSheet.create({
  sharp: { position: 'absolute', left: 0, top: 0, transformOrigin: [0, 0, 0] },
  hotspot: { position: 'absolute', borderRadius: 4 },
  pressed: { backgroundColor: '#0002' },
});
