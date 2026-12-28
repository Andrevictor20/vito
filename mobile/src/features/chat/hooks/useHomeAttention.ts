import { useCallback, useEffect, useState } from 'react';
import { AppState } from 'react-native';
import { api } from '../../../services/api';
import type { UIBlockRecord } from '../components/blocks/BlockRenderer';
import { asyncStorageSnapshotStore, formatUpdatedAgo } from '../services/localSnapshotStore';

interface HomeAttentionPayload {
  pulse: string;
  cards: UIBlockRecord[];
}

const SNAPSHOT_KEY = 'home_attention';

/**
 * Carrega a faixa "Atenção agora" da Home com cache local instantâneo (OTA-safe)
 * e revalidação em background contra GET /api/v1/home/attention.
 */
export function useHomeAttention(userId?: string) {
  const [pulseText, setPulseText] = useState<string>('3 rotinas ativas · tudo em dia');
  const [cards, setCards] = useState<UIBlockRecord[]>([]);
  const [updatedAtMs, setUpdatedAtMs] = useState<number | null>(null);

  const refresh = useCallback(async () => {
    if (!userId) return;
    try {
      const data = await api.get<HomeAttentionPayload>('/api/v1/home/attention');
      if (data && Array.isArray(data.cards)) {
        setCards(data.cards);
        if (typeof data.pulse === 'string' && data.pulse.trim()) {
          setPulseText(data.pulse);
        }
        setUpdatedAtMs(Date.now());
        await asyncStorageSnapshotStore.write<HomeAttentionPayload>(SNAPSHOT_KEY, data);
      }
    } catch {
      // Silencioso: mantém o snapshot local quando offline ou se rota ainda não estiver publicada.
    }
  }, [userId]);

  useEffect(() => {
    let active = true;
    void asyncStorageSnapshotStore.read<HomeAttentionPayload>(SNAPSHOT_KEY).then((cached) => {
      if (!active || !cached?.data) return;
      setCards(Array.isArray(cached.data.cards) ? cached.data.cards : []);
      if (cached.data.pulse) setPulseText(cached.data.pulse);
      setUpdatedAtMs(cached.updatedAtMs);
    });
    void refresh();

    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') {
        void refresh();
      }
    });
    return () => {
      active = false;
      sub.remove();
    };
  }, [refresh]);

  const handleBlockAction = useCallback(
    async (blockId: string, action: 'approve' | 'dismiss' | 'select') => {
      setCards((prev) =>
        prev.map((c) =>
          c.id === blockId
            ? { ...c, status: action === 'dismiss' ? 'dismissed' : 'completed', resolved_via: 'app' }
            : c
        )
      );
      try {
        await api.post(`/blocks/${encodeURIComponent(blockId)}/action`, {
          action,
          resolved_via: 'app',
        });
      } catch {
        // Revalida para manter sincronizado com o servidor.
        void refresh();
      }
    },
    [refresh]
  );

  return {
    pulseText,
    cards,
    updatedAgoLabel: updatedAtMs ? formatUpdatedAgo(updatedAtMs) : undefined,
    refresh,
    handleBlockAction,
  };
}
