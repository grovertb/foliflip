// The little that the viewer uses of React Native, Reanimated, Worklets and Gesture Handler, with a clock of our own.
import { createElement, useRef, type ReactNode } from 'react';

const host = (name: string) => (props: object) => createElement(name, props);
export const View = host('View');
export const Text = host('Text');
export const Image = host('Image');
export const Pressable = host('Pressable');
export const StyleSheet = { create: <T,>(styles: T) => styles, absoluteFill: {} };
export const I18nManager = { getConstants: () => ({ isRTL: false }) };
export const PixelRatio = { get: () => 3 };

export const ReduceMotion = { Never: 'never' };
export const useSharedValue = <T,>(value: T) => useRef({ value }).current;
export const useDerivedValue = <T,>(read: () => T) => ({ get value() { return read(); } });
export const useAnimatedStyle = (read: () => object) => read();
export const useAnimatedProps = useAnimatedStyle;
export const useReducedMotion = () => false;
export const withTiming = (to: number) => to;
export default { View: host('Animated.View') };

type Run = (...args: unknown[]) => void;
export const scheduleOnRN = (run: Run, ...args: unknown[]) => run(...args);
export const scheduleOnUI = scheduleOnRN;

type Handler = (event: Record<string, number>, success?: boolean) => void;
export type Pan = Record<'onBegin' | 'onUpdate' | 'onEnd' | 'onFinalize', Handler>;
export const Gesture = {
  /** Keeps the handlers, to call them from the tests. */
  Pan() {
    const handlers: Record<string, Handler> = {};
    const pan: object = new Proxy(handlers, {
      get: (all, name: string) => all[name] ?? ((it: Handler) => (name.startsWith('on') && (all[name] = it), pan)),
    });
    return pan;
  },
};
export const GestureDetector = ({ children }: { children: ReactNode }) => children;

let frames: ((now: number) => void)[] = [];
let now = 1;
globalThis.requestAnimationFrame = (run) => frames.push(run);
export const pending = () => frames.length;
export function play(seconds: number) {
  for (const end = now + seconds * 1000; now < end; ) {
    now += 8;
    for (const run of frames.splice(0)) run(now);
  }
}
