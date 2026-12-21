import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  DEFAULT_MASCOT_SKIN,
  MascotSkin,
  parseMascotSkin,
} from '../components/mascot/mascotPalettes';
import { api } from '../services/api';

export const MASCOT_SKIN_STORAGE_KEY = '@vito:mascot_skin_v1';

interface MascotSkinContextValue {
  skin: MascotSkin;
  hydrated: boolean;
  setSkin: (next: MascotSkin) => Promise<void>;
  resetSkin: () => Promise<void>;
  syncFromServer: () => Promise<void>;
}

const MascotSkinContext = createContext<MascotSkinContextValue>({
  skin: DEFAULT_MASCOT_SKIN,
  hydrated: false,
  setSkin: async () => {},
  resetSkin: async () => {},
  syncFromServer: async () => {},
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

  const syncFromServer = useCallback(async () => {
    try {
      const settings = await api.getAISettings();
      if (settings?.mascot_skin_json) {
        const parsed = parseMascotSkin(settings.mascot_skin_json);
        setSkinState(parsed);
        await AsyncStorage.setItem(MASCOT_SKIN_STORAGE_KEY, JSON.stringify(parsed));
      }
    } catch {
      // Sem rede ou deslogado: mantém cache local
    }
  }, []);

  const setSkin = useCallback(async (next: MascotSkin) => {
    const normalized = parseMascotSkin(null, next);
    const serialized = JSON.stringify(normalized);
    setSkinState(normalized);
    try {
      await AsyncStorage.setItem(MASCOT_SKIN_STORAGE_KEY, serialized);
    } catch {
      // Fallback silencioso caso storage falhe em runtime restrito
    }
    try {
      await api.updateAISettings({ mascot_skin_json: serialized });
    } catch {
      // Falha de rede não bloqueia troca visual local
    }
  }, []);

  const resetSkin = useCallback(async () => {
    setSkinState({ ...DEFAULT_MASCOT_SKIN });
    try {
      await AsyncStorage.removeItem(MASCOT_SKIN_STORAGE_KEY);
    } catch {
      // Ignora erro de limpeza local
    }
    try {
      await api.updateAISettings({ mascot_skin_json: '' });
    } catch {
      // Ignora falha de rede
    }
  }, []);

  return (
    <MascotSkinContext.Provider value={{ skin, hydrated, setSkin, resetSkin, syncFromServer }}>
      {children}
    </MascotSkinContext.Provider>
  );
};

export function useMascotSkin(): MascotSkinContextValue {
  return useContext(MascotSkinContext);
}
