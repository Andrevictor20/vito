import { useEffect, useState } from 'react';
import { AccessibilityInfo } from 'react-native';

export type ReduceMotionMode = 'normal' | 'reduced' | 'instant';

let globalModeOverride: ReduceMotionMode | null = null;
const listeners = new Set<(mode: ReduceMotionMode | null) => void>();

/** Permite forçar `instant` em testes ou preferência explícita de economia de bateria. */
export function setReduceMotionModeOverride(mode: ReduceMotionMode | null): void {
  globalModeOverride = mode;
  listeners.forEach((fn) => fn(mode));
}

/** Hook reativo para os 3 modos de movimento (`normal` | `reduced` | `instant`). */
export function useReduceMotionMode(): ReduceMotionMode {
  const [osReduced, setOsReduced] = useState(false);
  const [override, setOverride] = useState<ReduceMotionMode | null>(globalModeOverride);

  useEffect(() => {
    let mounted = true;
    AccessibilityInfo.isReduceMotionEnabled()
      .then((enabled) => {
        if (mounted) setOsReduced(Boolean(enabled));
      })
      .catch(() => {});

    const sub = AccessibilityInfo.addEventListener?.('reduceMotionChanged', (enabled) => {
      if (mounted) setOsReduced(Boolean(enabled));
    });
    const onOverride = (next: ReduceMotionMode | null) => {
      if (mounted) setOverride(next);
    };
    listeners.add(onOverride);

    return () => {
      mounted = false;
      sub?.remove?.();
      listeners.delete(onOverride);
    };
  }, []);

  if (override) return override;
  return osReduced ? 'reduced' : 'normal';
}

/** Hook reativo legado (true quando modo é `reduced` ou `instant`). */
export function useReduceMotion(): boolean {
  return useReduceMotionMode() !== 'normal';
}
