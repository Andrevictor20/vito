import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  DEFAULT_MASCOT_SKIN,
  MascotSkin,
  parseMascotSkin,
} from '../components/mascot/mascotPalettes';

export const MASCOT_SKIN_STORAGE_KEY = '@vito:mascot_skin_v1';

interface MascotSkinContextValue {
  skin: MascotSkin;
  hydrated: boolean;
  setSkin: (next: MascotSkin) => Promise<void>;
  resetSkin: () => Promise<void>;
}

const MascotSkinContext = createContext<MascotSkinContextValue>({
  skin: DEFAULT_MASCOT_SKIN,
  hydrated: false,
  setSkin: async () => {},
  resetSkin: async () => {},
});

/** Provedor global da skin personalizada do Vito (persistida em AsyncStorage). */
export const MascotSkinProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [skin, setSkinState] = useState<MascotSkin>(DEFAULT_MASCOT_SKIN);
  const [hydrated, setHydrated] = useState(false);

  useEffect(() => {
    let alive = true;
    AsyncStorage.getItem(MASCOT_SKIN_STORAGE_KEY)
      .then((raw) => {
        if (!alive || !raw) return;
        setSkinState(parseMascotSkin(raw));
      })
      .catch(() => {})
      .finally(() => {
        if (alive) setHydrated(true);
      });
    return () => {
      alive = false;
    };
  }, []);

  const setSkin = useCallback(async (next: MascotSkin) => {
    const normalized = parseMascotSkin(null, next);
    setSkinState(normalized);
    try {
      await AsyncStorage.setItem(MASCOT_SKIN_STORAGE_KEY, JSON.stringify(normalized));
    } catch {
      // Fallback silencioso caso storage falhe em runtime restrito
    }
  }, []);

  const resetSkin = useCallback(async () => {
    setSkinState({ ...DEFAULT_MASCOT_SKIN });
    try {
      await AsyncStorage.removeItem(MASCOT_SKIN_STORAGE_KEY);
    } catch {
      // Ignora erro de limpeza local
    }
  }, []);

  return (
    <MascotSkinContext.Provider value={{ skin, hydrated, setSkin, resetSkin }}>
      {children}
    </MascotSkinContext.Provider>
  );
};

export function useMascotSkin(): MascotSkinContextValue {
  return useContext(MascotSkinContext);
}
