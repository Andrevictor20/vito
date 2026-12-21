import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import {
  DEFAULT_BOT_SKIN,
  MascotSkin,
  parseBotSkin,
} from '../components/mascot/mascotPalettes';
import { api } from '../services/api';

export const MASCOT_SKIN_STORAGE_KEY = 'vito:mascot_skin_v1';

interface MascotSkinContextValue {
  skin: MascotSkin;
  setSkin: (next: MascotSkin) => Promise<void>;
  resetSkin: () => Promise<void>;
  syncFromServer: () => Promise<void>;
}

const MascotSkinContext = createContext<MascotSkinContextValue>({
  skin: DEFAULT_BOT_SKIN,
  setSkin: async () => {},
  resetSkin: async () => {},
  syncFromServer: async () => {},
});

function readLocalSkin(): MascotSkin {
  try {
    const raw = localStorage.getItem(MASCOT_SKIN_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_BOT_SKIN };
    return parseBotSkin({ skin_json: raw });
  } catch {
    return { ...DEFAULT_BOT_SKIN };
  }
}

export const MascotSkinProvider: React.FC<{ children: React.ReactNode; userId?: string | null }> = ({
  children,
  userId,
}) => {
  const [skin, setSkinState] = useState<MascotSkin>(() => readLocalSkin());

  const syncFromServer = useCallback(async () => {
    try {
      const settings = await api.getAISettings();
      if (settings?.mascot_skin_json) {
        const parsed = parseBotSkin({ skin_json: settings.mascot_skin_json });
        setSkinState(parsed);
        localStorage.setItem(MASCOT_SKIN_STORAGE_KEY, JSON.stringify(parsed));
      }
    } catch {
      // Sem rede ou deslogado: mantém cache local
    }
  }, []);

  useEffect(() => {
    if (userId) {
      void syncFromServer();
    }
  }, [userId, syncFromServer]);

  const setSkin = useCallback(async (next: MascotSkin) => {
    const normalized = parseBotSkin({ skin: next });
    const serialized = JSON.stringify(normalized);
    setSkinState(normalized);
    try {
      localStorage.setItem(MASCOT_SKIN_STORAGE_KEY, serialized);
    } catch {
      // Ignora erro de quota do localStorage
    }
    try {
      await api.updateAISettings({ mascot_skin_json: serialized });
    } catch {
      // Ignora falha de rede
    }
  }, []);

  const resetSkin = useCallback(async () => {
    setSkinState({ ...DEFAULT_BOT_SKIN });
    try {
      localStorage.removeItem(MASCOT_SKIN_STORAGE_KEY);
    } catch {
      // Ignora erro local
    }
    try {
      await api.updateAISettings({ mascot_skin_json: '' });
    } catch {
      // Ignora falha de rede
    }
  }, []);

  return (
    <MascotSkinContext.Provider value={{ skin, setSkin, resetSkin, syncFromServer }}>
      {children}
    </MascotSkinContext.Provider>
  );
};

export function useMascotSkin(): MascotSkinContextValue {
  return useContext(MascotSkinContext);
}
