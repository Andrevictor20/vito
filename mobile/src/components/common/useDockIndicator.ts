import { useCallback, useEffect, useRef } from 'react';
import { Platform } from 'react-native';
import {
  Easing,
  type SharedValue,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { springs } from '../../theme/motion';
import type { MainTabType } from '../../utils/navigation/pagerNavigation';

export function useDockIndicator<T extends string>(
  tabs: readonly { id: T }[],
  activeTab: MainTabType,
  pagerProgress: SharedValue<number> | undefined,
  reduceMotion: boolean,
) {
  const layoutsRef = useRef<Partial<Record<T, { x: number; width: number }>>>({});
  const indicatorReadyRef = useRef(false);
  const indicatorX = useSharedValue(8);
  const indicatorW = useSharedValue(0);
  const indicatorOpacity = useSharedValue(0);
  const tabXsSV = useSharedValue<number[]>([0, 0, 0, 0]);
  const tabWsSV = useSharedValue<number[]>([0, 0, 0, 0]);

  const syncIndicator = useCallback(
    (tabId: T, animate: boolean) => {
      const m = layoutsRef.current[tabId];
      if (!m || m.width <= 0) return;
      if (!indicatorReadyRef.current || !animate || reduceMotion) {
        indicatorReadyRef.current = true;
        indicatorX.value = m.x;
        indicatorW.value = m.width;
        indicatorOpacity.value = 1;
        return;
      }
      indicatorX.value =
        Platform.OS === 'android'
          ? withTiming(m.x, { duration: 180, easing: Easing.out(Easing.cubic) })
          : withSpring(m.x, springs.liquidTab);
      indicatorW.value =
        Platform.OS === 'android'
          ? withTiming(m.width, { duration: 180, easing: Easing.out(Easing.cubic) })
          : withSpring(m.width, springs.liquidTab);
      indicatorOpacity.value = 1;
    },
    [indicatorOpacity, indicatorW, indicatorX, reduceMotion],
  );

  const handleMeasureTab = useCallback(
    (id: T, x: number, width: number) => {
      layoutsRef.current[id] = { x, width };
      const idx = tabs.findIndex((t) => t.id === id);
      if (idx >= 0) {
        const nextXs = [...tabXsSV.value];
        const nextWs = [...tabWsSV.value];
        nextXs[idx] = x;
        nextWs[idx] = width;
        tabXsSV.value = nextXs;
        tabWsSV.value = nextWs;
      }
      if (id === activeTab) {
        syncIndicator(id, indicatorReadyRef.current);
      }
    },
    [activeTab, syncIndicator, tabs, tabWsSV, tabXsSV],
  );

  useEffect(() => {
    if (tabs.some((t) => t.id === activeTab)) {
      syncIndicator(activeTab as T, true);
    }
  }, [activeTab, syncIndicator, tabs]);

  const indicatorStyle = useAnimatedStyle(() => {
    if (Platform.OS !== 'android' && pagerProgress && indicatorOpacity.value > 0) {
      const maxIdx = tabs.length - 1;
      const clamped = Math.max(0, Math.min(maxIdx, pagerProgress.value));
      const nearest = Math.round(clamped);
      if (Math.abs(clamped - nearest) >= 0.005) {
        const baseIdx = Math.min(maxIdx - 1, Math.floor(clamped));
        const nextIdx = baseIdx + 1;
        const frac = clamped - baseIdx;
        const xs = tabXsSV.value;
        const ws = tabWsSV.value;
        if (ws[baseIdx] > 0 && ws[nextIdx] > 0) {
          return {
            opacity: indicatorOpacity.value,
            width: ws[baseIdx] + (ws[nextIdx] - ws[baseIdx]) * frac,
            transform: [{ translateX: xs[baseIdx] + (xs[nextIdx] - xs[baseIdx]) * frac }],
          };
        }
      }
    }
    return {
      opacity: indicatorOpacity.value,
      width: indicatorW.value,
      transform: [{ translateX: indicatorX.value }],
    };
  });

  return { handleMeasureTab, indicatorStyle };
}
