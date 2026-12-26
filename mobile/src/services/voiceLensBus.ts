export type VoiceLensScope = '@financas' | '@planos' | '@geral';

export interface VoiceLensContextPayload {
  scope: VoiceLensScope;
  isPrivacyHidden: boolean;
}

type Listener = (payload: VoiceLensContextPayload) => void;

const listeners = new Set<Listener>();
let currentLensState: VoiceLensContextPayload = {
  scope: '@geral',
  isPrivacyHidden: false,
};

export const voiceLensBus = {
  getState(): VoiceLensContextPayload {
    return currentLensState;
  },
  setContext(payload: VoiceLensContextPayload): void {
    currentLensState = payload;
    listeners.forEach((cb) => cb(payload));
  },
  subscribe(cb: Listener): () => void {
    listeners.add(cb);
    return () => {
      listeners.delete(cb);
    };
  },
};
