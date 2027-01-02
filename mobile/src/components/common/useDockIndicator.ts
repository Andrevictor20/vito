import { useCallback, useEffect, useRef } from 'react';
import {
  Easing,
  type SharedValue,
  cancelAnimation,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { springs } from '../../theme/motion';
import type { MainTabType } from '../../utils/navigation/pagerNavigation';

const ACTIVE_FLEX = 2.2;
const INACTIVE_FLEX = 1;
const DOCK_PILL_PADDING = 6;
const DOCK_PILL_GAP = 2;
const INDICATOR_EASING = Easing.bezier(0.22, 1, 0.36, 1);

function computeSlotGeometry(
  pillWidth: number,
  count: number,
  activeIdx: number,
  pad = DOCK_PILL_PADDING,
  gap = DOCK_PILL_GAP,
) {
  const usable = Math.max(0, pillWidth - pad * 2 - gap * Math.max(0, count - 1));
  if (usable <= 0 || count <= 0) return { x: pad, width: 0, inactiveW: 0, activeW: 0 };
  if (activeIdx < 0) {
    const eqW = usable / count;
    return { x: pad, width: eqW, inactiveW: eqW, activeW: eqW };
  }
  const totalFlex = ACTIVE_FLEX + INACTIVE_FLEX * Math.max(0, count - 1);
  const activeW = usable * (ACTIVE_FLEX / totalFlex);
  const inactiveW = usable * (INACTIVE_FLEX / totalFlex);
  const x = pad + activeIdx * (inactiveW + gap);
  return { x, width: activeW, inactiveW, activeW };
}

export function useDockIndicator<T extends string>(
  tabs: readonly { id: T }[],
  activeTab: MainTabType,
  pagerProgress: SharedValue<number> | undefined,
  reduceMotion: boolean,
) {
  const pillWidthRef = useRef(0);
  const readyRef = useRef(false);
  const prevTabRef = useRef<MainTabType>(activeTab);
  const pillWidthSV = useSharedValue(0);
  const isChatActiveSV = useSharedValue(activeTab === 'chat' ? 1 : 0);
  const indicatorX = useSharedValue(DOCK_PILL_PADDING);
  const indicatorW = useSharedValue(0);
  const indicatorOpacity = useSharedValue(0);
  const indicatorScale = useSharedValue(activeTab === 'chat' ? 0.92 : 1);

  const syncToTab = useCallback(
    (tabId: MainTabType, animate: boolean) => {
      const w = pillWidthRef.current;
      const comingFromChat = prevTabRef.current === 'chat';
      prevTabRef.current = tabId;
      isChatActiveSV.value = tabId === 'chat' ? 1 : 0;
      if (w <= 0) return;

      const idx = tabs.findIndex((t) => t.id === tabId);
      if (idx < 0) {
        // Entrando no Chat (FAB externo): mantém indicatorX/W ancorado e faz fade+scale suave.
        cancelAnimation(indicatorOpacity);
        cancelAnimation(indicatorScale);
        if (reduceMotion || !animate) {
          indicatorOpacity.value = 0;
          indicatorScale.value = 0.92;
        } else {
          indicatorOpacity.value = withTiming(0, { duration: 115, easing: INDICATOR_EASING });
          indicatorScale.value = withTiming(0.92, { duration: 115, easing: INDICATOR_EASING });
        }
        return;
      }

      const { x, width } = computeSlotGeometry(w, tabs.length, idx);
      if (!readyRef.current || !animate || reduceMotion || comingFromChat) {
        readyRef.current = true;
        cancelAnimation(indicatorX);
        cancelAnimation(indicatorW);
        cancelAnimation(indicatorOpacity);
        cancelAnimation(indicatorScale);
        indicatorX.value = x;
        indicatorW.value = width;
        if (reduceMotion || !animate) {
          indicatorOpacity.value = 1;
          indicatorScale.value = 1;
        } else {
          indicatorScale.value = 0.92;
          indicatorOpacity.value = withTiming(1, { duration: 150, easing: INDICATOR_EASING });
          indicatorScale.value = withSpring(1, springs.dockPill);
        }
        return;
      }

      cancelAnimation(indicatorX);
      cancelAnimation(indicatorW);
      cancelAnimation(indicatorOpacity);
      cancelAnimation(indicatorScale);
      indicatorX.value = withSpring(x, springs.dockPill);
      indicatorW.value = withSpring(width, springs.dockPill);
      indicatorOpacity.value = withTiming(1, { duration: 120, easing: INDICATOR_EASING });
      indicatorScale.value = withSpring(1, springs.dockPill);
    },
    [indicatorOpacity, indicatorScale, indicatorW, indicatorX, isChatActiveSV, reduceMotion, tabs],
  );

  const handleMeasurePill = useCallback(
    (width: number) => {
      if (width <= 0 || Math.abs(width - pillWidthRef.current) < 0.5) return;
      pillWidthRef.current = width;
      pillWidthSV.value = width;
      if (!readyRef.current) {
        syncToTab(activeTab, false);
        return;
      }
      // Apenas a cápsula redimensionou (ex.: chatFab expandindo/colapsando) sem troca de aba:
      // atualiza suavemente sem cancelar transições em andamento.
      if (prevTabRef.current === activeTab) {
        const idx = tabs.findIndex((t) => t.id === activeTab);
        if (idx >= 0) {
          const { x, width: slotW } = computeSlotGeometry(width, tabs.length, idx);
          if (Math.abs(indicatorX.value - x) > 0.5) {
            indicatorX.value = x;
          }
          if (Math.abs(indicatorW.value - slotW) > 0.5) {
            indicatorW.value = slotW;
          }
        }
        return;
      }
      syncToTab(activeTab, true);
    },
    [activeTab, indicatorW, indicatorX, pillWidthSV, syncToTab, tabs],
  );

  useEffect(() => {
    syncToTab(activeTab, readyRef.current);
  }, [activeTab, syncToTab]);

  const indicatorStyle = useAnimatedStyle(() => {
    const pillW = pillWidthSV.value;
    const count = tabs.length;
    // Só segue pagerProgress continuamente entre abas da cápsula (1..4 -> 0..3), nunca indo/vindo do Chat (0).
    if (
      pagerProgress &&
      pillW > 0 &&
      isChatActiveSV.value < 0.5 &&
      pagerProgress.value >= 0.99 &&
      indicatorOpacity.value > 0.05
    ) {
      const maxIdx = count - 1;
      const capsuleProgress = Math.max(0, Math.min(maxIdx, pagerProgress.value - 1));
      const nearest = Math.round(capsuleProgress);
      if (Math.abs(capsuleProgress - nearest) >= 0.005) {
        const baseIdx = Math.min(maxIdx - 1, Math.floor(capsuleProgress));
        const frac = capsuleProgress - baseIdx;
        const usable = Math.max(0, pillW - DOCK_PILL_PADDING * 2 - DOCK_PILL_GAP * Math.max(0, count - 1));
        const totalFlex = ACTIVE_FLEX + INACTIVE_FLEX * Math.max(0, count - 1);
        const activeW = usable * (ACTIVE_FLEX / totalFlex);
        const inactiveW = usable * (INACTIVE_FLEX / totalFlex);
        const baseX = DOCK_PILL_PADDING + baseIdx * (inactiveW + DOCK_PILL_GAP);
        const nextX = DOCK_PILL_PADDING + (baseIdx + 1) * (inactiveW + DOCK_PILL_GAP);
        return {
          opacity: indicatorOpacity.value,
          width: activeW,
          transform: [
            { translateX: baseX + (nextX - baseX) * frac },
            { scale: indicatorScale.value },
          ],
        };
      }
    }
    return {
      opacity: indicatorOpacity.value,
      width: indicatorW.value,
      transform: [
        { translateX: indicatorX.value },
        { scale: indicatorScale.value },
      ],
    };
  });

  return { handleMeasurePill, indicatorStyle };
}
