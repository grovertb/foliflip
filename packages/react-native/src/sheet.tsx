import type { ComponentRef, ReactNode, Ref } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { useAnimatedStyle, useDerivedValue } from 'react-native-reanimated';
import { isRight, spreadOf, zOf, type Layout } from './layout.ts';
import { style } from './matrix.ts';
import { atRest, cutSize, placeOf, uncut } from './pose.ts';
import type { Turn } from './turn.ts';

interface SheetProps {
  index: number;
  layout: Layout;
  turn: Turn;
  current: boolean;
  /** "Page 3 of 40". */
  name: string;
  named: Ref<ComponentRef<typeof View>>;
  children: ReactNode;
}

/**
 * One page inside a big square whose right side is the fold line and whose overflow
 * is hidden. The page undoes the rotation, so a single rectangular clip cuts it. It
 * never changes parent, so what the page holds stays alive.
 */
export function Sheet({ index, layout, turn, current, name, named, children }: SheetProps) {
  const { W, H } = layout;
  const right = isRight(layout, index);

  const place = useDerivedValue(() => {
    const L = turn.layout.value;
    return placeOf(L, index, spreadOf(L, turn.index.value), turn.turning.value ? turn.plan.value.to : null, turn.flat.value);
  });
  // Null for the pages that do not move, so nothing is calculated for them.
  const cut = useDerivedValue(() => (place.value === 'front' || place.value === 'back' ? turn.cut.value : null));
  const shade = useDerivedValue(() => (place.value === 'under' && !turn.flat.value ? turn.cut.value : null));

  const clip = useAnimatedStyle(() => style(cut.value?.clip ?? uncut(turn.layout.value, place.value !== 'out')));
  const order = useAnimatedStyle(() => ({ zIndex: zOf(turn.layout.value, index, turn.forward.value) }));
  const page = useAnimatedStyle(() => {
    const L = turn.layout.value;
    if (cut.value && place.value === 'back') return style(cut.value.back);
    return style(atRest(L, index, cut.value?.clip ?? uncut(L, place.value !== 'out')));
  });
  const under = useAnimatedStyle(() => (shade.value ? { ...style(shade.value.under), opacity: shade.value.shade } : { opacity: 0 }));

  const D = cutSize(layout);
  return (
    <Animated.View
      // All of them lie in the same place, and then Android reads the tallest first.
      style={[styles.box, { width: D, height: D + ((index + layout.lead + 1) % 2) }, clip, order]}
      pointerEvents="box-none"
      accessibilityElementsHidden={!current}
      importantForAccessibility={current ? 'auto' : 'no-hide-descendants'}>
      <Animated.View style={[styles.box, styles.paper, { width: W, height: H }, page]}>
        {/* Screen readers cannot name a group in every phone, so the page begins with its name. */}
        <View ref={named} accessible accessibilityLabel={name} pointerEvents="none" style={StyleSheet.absoluteFill} />
        {children}
        <View pointerEvents="none" style={[styles.spine, { left: right ? 0 : W * 0.93, width: W * 0.07 }, right ? shades.right : shades.left]} />
        <Animated.View pointerEvents="none" style={[styles.box, strip(layout), shades.under, under]} />
      </Animated.View>
    </Animated.View>
  );
}

/** The back of the sheet: its shade and, when a page turns alone, the paper. */
export function Flap({ layout, turn }: { layout: Layout; turn: Turn }) {
  const cut = useDerivedValue(() => (turn.flat.value ? null : turn.cut.value));
  const clip = useAnimatedStyle(() => style(cut.value?.clip ?? uncut(turn.layout.value, false)));
  const back = useAnimatedStyle(() => (cut.value ? { ...style(cut.value.back), opacity: cut.value.fade } : { opacity: 0 }));
  const over = useAnimatedStyle(() => (cut.value ? style(cut.value.over) : {}));

  const D = cutSize(layout);
  return (
    <Animated.View
      pointerEvents="none"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={[styles.box, { width: D, height: D, zIndex: 3 * layout.count }, clip]}>
      <Animated.View style={[styles.box, !layout.double && styles.paper, { width: layout.W, height: layout.H }, back]}>
        <Animated.View style={[styles.box, strip(layout), shades.over, over]} />
      </Animated.View>
    </Animated.View>
  );
}

const strip = ({ W, H }: Layout) => ({ width: W * 0.4, height: 2 * (W + H) });

/** Older versions of React Native only know the first name. */
const gradient = (value: string) => ({ experimental_backgroundImage: value, backgroundImage: value });
const shades = {
  under: gradient('linear-gradient(90deg, #0009, #0003 30%, #0000)'),
  over: gradient('linear-gradient(90deg, #0000 0%, #0003 3%, #fff8 14%, #0001 45%, #0000 100%)'),
  left: gradient('linear-gradient(270deg, #0003, #0000)'),
  right: gradient('linear-gradient(90deg, #0003, #0000)'),
};

const styles = StyleSheet.create({
  box: { position: 'absolute', left: 0, top: 0, overflow: 'hidden', transformOrigin: [0, 0, 0] },
  paper: { backgroundColor: '#fdfcf8' },
  spine: { position: 'absolute', top: 0, bottom: 0 },
});
