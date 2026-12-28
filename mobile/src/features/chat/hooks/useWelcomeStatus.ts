import { useEffect, useState } from 'react';
import { api } from '../../../services/api';
import { dataSync } from '../../../services/dataSync';
import { fetchCollabSummary } from '../../collaborations/services/collaborationsApi';

export interface WelcomeStatus {
  routinesActive: number;
  collaborationsActive: number;
}

/**
 * Contagens reais para a pílula de status do chat vazio:
 * rotinas ativas (lista de bots) e colaborações ativas (resumo de colaborações).
 */
export function useWelcomeStatus(userId?: string): WelcomeStatus {
  const [routinesActive, setRoutinesActive] = useState(0);
  const [collaborationsActive, setCollaborationsActive] = useState(0);

  useEffect(() => {
    if (!userId) {
      setRoutinesActive(0);
      setCollaborationsActive(0);
      return;
    }

    let alive = true;

    const loadRoutines = async () => {
      try {
        const bots = await api.listBots();
        if (alive) {
          setRoutinesActive(bots.filter((bot) => bot.status === 'active').length);
        }
      } catch {
        // Mantém o último valor conhecido quando a rede falha.
      }
    };

    const loadCollaborations = async () => {
      try {
        const summary = await fetchCollabSummary();
        if (alive) {
          setCollaborationsActive(summary.active_spaces ?? 0);
        }
      } catch {
        // Mantém o último valor conhecido quando a rede falha.
      }
    };

    void loadRoutines();
    void loadCollaborations();

    const reloadAll = () => {
      void loadRoutines();
      void loadCollaborations();
    };
    const unsubBots = dataSync.subscribe('refresh_bots', () => void loadRoutines());
    const unsubTriggers = dataSync.subscribe('refresh_triggers', () => void loadRoutines());
    const unsubAll = dataSync.subscribe('refresh_all', reloadAll);

    return () => {
      alive = false;
      unsubBots();
      unsubTriggers();
      unsubAll();
    };
  }, [userId]);

  return { routinesActive, collaborationsActive };
}
