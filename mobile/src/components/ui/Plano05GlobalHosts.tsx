import React, { useEffect, useState } from 'react';
import { DeviceEventEmitter, NativeModules, Platform } from 'react-native';
import { UndoActionToast } from './UndoActionToast';
import { ShareIntakeSheet } from '../../features/chat/components/ShareIntakeSheet';
import type {
  ShareIntakePayload,
  ShareIntakeSuggestion,
} from '../../features/chat/utils/shareIntakeClassifier';
import { chatPromptBus, dataSync } from '../../services/dataSync';
import { shareIntakeBus, undoToastBus, type UndoToastEvent } from '../../services/plano05Buses';

const { VitoShareIntentModule } = NativeModules;

/**
 * Monta globalmente o Toast de Desfazer (10s) e o Mini-Sheet de Compartilhamento nativo.
 * Feature-guarded para nunca quebrar Web, OTA antiga ou testes Node (Regra L-005).
 */
export const Plano05GlobalHosts: React.FC = () => {
  const [undoEvt, setUndoEvt] = useState<UndoToastEvent | null>(null);
  const [sharePayload, setSharePayload] = useState<ShareIntakePayload | null>(null);

  useEffect(() => {
    const unsubUndo = undoToastBus.subscribe(setUndoEvt);
    const unsubShare = shareIntakeBus.subscribe((p) => {
      if (p) setSharePayload(p);
    });
    return () => {
      unsubUndo();
      unsubShare();
    };
  }, []);

  useEffect(() => {
    if (Platform.OS !== 'android' || !VitoShareIntentModule) return;

    const handleIncoming = (raw: ShareIntakePayload | null | undefined) => {
      if (!raw) return;
      const hasContent = Boolean(raw.text || raw.url || raw.fileName);
      if (hasContent) {
        setSharePayload(raw);
      }
    };

    VitoShareIntentModule.consumeInitialShare?.()
      .then(handleIncoming)
      .catch(() => {});

    const sub = DeviceEventEmitter.addListener('VitoShareIntentReceived', handleIncoming);
    return () => sub.remove();
  }, []);

  const handleSelectShareAction = (suggestion: ShareIntakeSuggestion) => {
    chatPromptBus.notify(suggestion.prompt);
  };

  return (
    <>
      <UndoActionToast
        actionId={undoEvt?.actionId ?? null}
        message={undoEvt?.message ?? ''}
        durationMs={undoEvt?.durationMs}
        onDismiss={() => undoToastBus.dismiss()}
        onUndone={() => dataSync.notify('refresh_all')}
      />
      <ShareIntakeSheet
        visible={sharePayload !== null}
        payload={sharePayload}
        onClose={() => setSharePayload(null)}
        onSelectAction={handleSelectShareAction}
      />
    </>
  );
};
