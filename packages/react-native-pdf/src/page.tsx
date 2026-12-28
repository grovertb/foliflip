import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import type { PageContext } from '@foliflip/react-native';
import NativePage from '../spec/FoliflipPdfPageNativeComponent.ts';
import { PdfError, type PdfErrorReason } from './error.ts';
import { readLinks, type PdfLink } from './links.ts';

interface Props {
  file: string;
  index: number;
  pageCount: number;
  /** Proportions of the sheet. */
  sheet: number;
  context: PageContext;
  links: boolean;
  onLinkTap?: (event: { href: string; pageIndex: number }) => void;
}

const percent = (n: number) => `${n * 100}%` as const;

/** A page of the file: its picture, its words for screen readers and its links. */
export function PdfPage({ file, index, pageCount, sheet, context, links: wanted, onLinkTap }: Props) {
  const { open, goTo, onError, placeholder } = context;
  /** Proportions of the page, once it is drawn. */
  const [ratio, setRatio] = useState(0);
  const [words, setWords] = useState('');
  const [links, setLinks] = useState<PdfLink[]>([]);
  const [failed, setFailed] = useState(false);
  const [tries, setTries] = useState(0);
  const again = () => {
    setFailed(false);
    setTries(tries + 1);
  };
  // It may have failed before the reader got here.
  useEffect(() => {
    if (open && failed) again();
  }, [open]);

  // A page with other proportions is centered in the sheet, and its links with it.
  const wide = Math.min(1, ratio / sheet);
  const tall = Math.min(1, sheet / ratio);
  return (
    <View style={styles.page}>
      <View accessible={!!words} accessibilityRole="image" accessibilityLabel={words} style={StyleSheet.absoluteFill}>
        <NativePage
          key={tries}
          file={file}
          pageIndex={index}
          open={open}
          style={StyleSheet.absoluteFill}
          onDrawn={({ nativeEvent: { width, height } }) => setRatio(width / height)}
          onRead={({ nativeEvent }) => {
            setWords(nativeEvent.words.trim());
            if (wanted) setLinks(readLinks(nativeEvent.links, pageCount).filter(({ to }) => onLinkTap || typeof to === 'number'));
          }}
          onFailed={({ nativeEvent: { reason, message } }) => {
            setFailed(true);
            onError(new PdfError(reason as PdfErrorReason, new Error(message)));
          }}
        />
      </View>
      {/* Over the rest, to take the touches of its button. */}
      {!ratio && placeholder(failed ? again : undefined)}
      {links.length > 0 && (
        <View pointerEvents="box-none" style={[styles.links, { left: percent((1 - wide) / 2), top: percent((1 - tall) / 2), width: percent(wide), height: percent(tall) }]}>
          {links.map(({ to, label, places }, i) =>
            places.map(({ x, y, w, h }, line) => (
              // A link of several lines is only one for screen readers.
              <Pressable
                key={`${i} ${line}`}
                accessible={!line}
                accessibilityElementsHidden={!!line}
                importantForAccessibility={line ? 'no-hide-descendants' : 'yes'}
                accessibilityRole="link"
                accessibilityLabel={label}
                onPress={() => (typeof to === 'string' ? onLinkTap!({ href: to, pageIndex: index }) : goTo(to))}
                style={({ pressed }) => [styles.link, { left: percent(x), top: percent(y), width: percent(w), height: percent(h) }, pressed && styles.pressed]}
              />
            )),
          )}
        </View>
      )}
    </View>
  );
}

/** The same page, larger, over it while the book is enlarged. */
export const SharpPage = ({ file, index, onError }: Pick<Props, 'file' | 'index'> & Pick<PageContext, 'onError'>) => (
  <NativePage
    file={file}
    pageIndex={index}
    open
    enlarged
    style={StyleSheet.absoluteFill}
    onFailed={({ nativeEvent: { reason, message } }) => onError(new PdfError(reason as PdfErrorReason, new Error(message)))}
  />
);

const styles = StyleSheet.create({
  // Its places are measured from the left in every language.
  page: { width: '100%', height: '100%', direction: 'ltr' },
  links: { position: 'absolute' },
  link: { position: 'absolute', borderRadius: 4 },
  pressed: { backgroundColor: '#0002' },
});
