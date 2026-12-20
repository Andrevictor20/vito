import { api } from '../../../services/api';
import {
  getCachedProfileSnapshot,
  getCachedProfileSnapshotSync,
  updateProfileSnapshot,
  type ProfileSnapshot,
} from './integrationsSummaryStore';

export {
  getCachedProfileSnapshot,
  getCachedProfileSnapshotSync,
  updateProfileSnapshot,
  type ProfileSnapshot,
};

const TONE_LABELS: Record<string, string> = {
  balanced: 'Equilibrado',
  direct: 'Direto',
  warm: 'Caloroso',
  professional: 'Profissional',
  relaxed: 'Descontraído',
};

export interface ProfileLoaderCallbacks {
  onAutonomy: (label: string) => void;
  onVoice: (label: string) => void;
  onPhone: (phone: string) => void;
  onSessions: (count: number) => void;
  onMemory: (summary: string) => void;
  onPlan: (label: string, cta: string) => void;
}

/**
 * Dispara o carregamento independente de cada bloco do Perfil e persiste em cache SWR.
 */
export function loadProfileBlocksProgressively(cb: ProfileLoaderCallbacks): void {
  void api
    .getAISettings()
    .then((aiSet) => {
      if (!aiSet) return;
      const modeName =
        aiSet.autonomy_mode === 'proactive' || aiSet.autonomy_mode === 'autonomous'
          ? 'Modo Proativo'
          : 'Modo Assistido';
      const tone = TONE_LABELS[aiSet.persona_style || 'balanced'] || 'Equilibrado';
      const foc = aiSet.auto_focus_blocks === true ? ' · Foco ativo' : '';
      const autonomyLabel = `${modeName} · ${tone}${foc}`;
      cb.onAutonomy(autonomyLabel);
      const patch: Omit<ProfileSnapshot, 'updatedAt'> = { autonomyLabel };
      if (aiSet.preferred_voice) {
        const voiceLabel = aiSet.preferred_voice.toLowerCase().includes('kore')
          ? 'Voz Feminina'
          : 'Voz Masculina';
        cb.onVoice(voiceLabel);
        patch.voiceLabel = voiceLabel;
      }
      void updateProfileSnapshot(patch);
    })
    .catch(() => null);

  void api
    .getWhatsAppStatus()
    .then((wa) => {
      if (wa?.phone) {
        cb.onPhone(wa.phone);
        void updateProfileSnapshot({ userPhone: wa.phone });
      }
    })
    .catch(() => null);

  void api
    .getSessions()
    .then((sess) => {
      if (sess?.sessions) {
        cb.onSessions(sess.sessions.length);
        void updateProfileSnapshot({ sessionsCount: sess.sessions.length });
      }
    })
    .catch(() => null);

  void api
    .request<{ themes?: unknown[]; facts?: unknown[] }>('/api/v1/memories', { method: 'GET' })
    .then((mem) => {
      if (mem && (Array.isArray(mem.themes) || Array.isArray(mem.facts))) {
        const memorySummary = `${mem.themes?.length || 0} temas · ${mem.facts?.length || 0} fatos`;
        cb.onMemory(memorySummary);
        void updateProfileSnapshot({ memorySummary });
      }
    })
    .catch(() => null);

  void api.store
    .getSubscription()
    .then((sub) => {
      if (sub && sub.plan !== 'free') {
        const planLabel = `Vito ${sub.plan === 'ultra' ? 'Ultra' : 'Pro'} ativo`;
        cb.onPlan(planLabel, 'Gerenciar');
        void updateProfileSnapshot({ planLabel, planCta: 'Gerenciar' });
      } else {
        const planLabel = 'Plano gratuito · 7 dias grátis';
        cb.onPlan(planLabel, 'Assinar');
        void updateProfileSnapshot({ planLabel, planCta: 'Assinar' });
      }
    })
    .catch(() => null);
}
