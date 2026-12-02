import { useMemo } from 'react';
import { Gesture } from 'react-native-gesture-handler';

type TabSwipeOptions<T extends string> = {
  active: T;
  minDistance?: number;
  onChange: (tab: T) => void;
  order: readonly T[];
};

/** Keeps vertical lists scrollable while recognizing deliberate horizontal swipes. */
export function useTabSwipe<T extends string>({
  active,
  minDistance = 52,
  onChange,
  order,
}: TabSwipeOptions<T>) {
  return useMemo(() => Gesture.Pan()
    .activeOffsetX([-18, 18])
    .failOffsetY([-18, 18])
    .onEnd(({ translationX, velocityX }) => {
      if (Math.abs(translationX) < minDistance && Math.abs(velocityX) < 420) return;
      const currentIndex = order.indexOf(active);
      const nextIndex = translationX < 0 ? currentIndex + 1 : currentIndex - 1;
      const nextTab = order[nextIndex];
      if (nextTab) onChange(nextTab);
    })
    .runOnJS(true), [active, minDistance, onChange, order]);
}
