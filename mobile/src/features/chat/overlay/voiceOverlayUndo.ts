import { Linking, NativeModules } from 'react-native';
import { api } from '../../../services/api';
import { dataSync } from '../../../services/dataSync';
import { plano05Api } from '../../../services/plano05Api';
import type { ChatWhatsAppMessage } from '../../../types';
import type { OverlayActionCardData } from './voiceOverlayHelpers';

const { VitoDuplexAudioModule } = NativeModules;

import { isUndoVoiceCommand } from './voiceUndoMatcher';
export { isUndoVoiceCommand };

/**
 * Reverte a última ação autônoma (ou actionId específico) via POST /api/v1/actions/{id}/undo.
 * Plano 05: paridade total entre Toast de 10s e Modo Voz.
 */
export async function undoLatestVoiceAction(actionId?: string): Promise<{ ok: boolean; message: string }> {
  try {
    const res = actionId
      ? await plano05Api.undoAction(actionId)
      : await plano05Api.undoLatestAction();
    dataSync.notify('refresh_all');
    return { ok: Boolean(res?.undone), message: res?.message || 'Ação desfeita.' };
  } catch {
    return { ok: false, message: 'Não encontrei uma ação recente para desfazer.' };
  }
}

/** Desfaz no backend a criação de evento ou tarefa disparada pelo overlay de voz. */
export async function undoOverlayEntity(card: OverlayActionCardData | null): Promise<string> {
  if (!card?.entityId || !card?.entityKind) {
    return 'Ação removida.';
  }
  if (card.entityKind === 'event') {
    await api.deleteEvent(card.entityId);
  } else if (card.entityKind === 'todo') {
    await api.deleteTodo(card.entityId);
  }
  dataSync.notify('refresh_all');
  return 'Ação desfeita no seu registro.';
}

/** Versão sem exceção de undoOverlayEntity: devolve a mensagem pronta para exibir no overlay. */
export async function undoOverlayEntitySafe(
  card: OverlayActionCardData | null,
): Promise<{ ok: boolean; message: string }> {
  try {
    return { ok: true, message: await undoOverlayEntity(card) };
  } catch {
    return { ok: false, message: 'Não consegui desfazer essa ação agora.' };
  }
}

/** Abre o app principal na thread da conversa por voz. Retorna false quando não há módulo nativo. */
export async function openMainAppForThread(threadId: string): Promise<boolean> {
  const mod = NativeModules.VitoAssistantModule;
  try {
    if (mod?.openMainAppWithThread) {
      await mod.openMainAppWithThread(threadId);
      return true;
    }
    if (mod?.openMainApp) {
      await mod.openMainApp();
      return true;
    }
  } catch {
    return true;
  }
  return false;
}

/** Busca TTS prévio caso o payload não traga áudio inline. */
export async function prefetchOverlayTts(
  cleanReply: string,
  preferredVoice: string,
  inlineAudioB64?: string,
): Promise<string | undefined> {
  if (inlineAudioB64 || !VitoDuplexAudioModule?.playTtsAudio) return inlineAudioB64;
  try {
    const tts = await api.voiceTTS(cleanReply, preferredVoice);
    return tts?.audio_b64 || undefined;
  } catch {
    return undefined;
  }
}

/** Reproduz áudio TTS (inline ou via /api/v1/voice/tts) usando o módulo duplex nativo. */
export async function playOverlayTtsReply(
  textToSpeak: string,
  preferredVoice: string,
  inlineAudioB64?: string,
): Promise<boolean> {
  if (inlineAudioB64 && VitoDuplexAudioModule?.playTtsAudio) {
    try {
      await VitoDuplexAudioModule.playTtsAudio(inlineAudioB64);
      return true;
    } catch {}
  }
  try {
    const tts = await api.voiceTTS(textToSpeak, preferredVoice);
    if (tts?.audio_b64 && VitoDuplexAudioModule?.playTtsAudio) {
      await VitoDuplexAudioModule.playTtsAudio(tts.audio_b64);
      return true;
    }
  } catch {}
  return false;
}

/** Confirma envio de WhatsApp no backend com fallback para deep link wa.me. */
export async function confirmOverlayWhatsApp(
  whatsappCard: ChatWhatsAppMessage,
  threadId: string,
): Promise<'sent' | 'fallback_opened'> {
  try {
    if (whatsappCard.id) {
      await api.assistantConfirm(whatsappCard.id);
    } else {
      await api.assistantChat(
        `Confirmar e enviar WhatsApp para ${whatsappCard.recipient_name || whatsappCard.recipient_phone}: "${whatsappCard.message}"`,
        { channel: 'voice', thread_id: threadId },
      );
    }
    return 'sent';
  } catch {
    const phone = (whatsappCard.recipient_phone || '').replace(/\D/g, '');
    const msg = encodeURIComponent(whatsappCard.message || '');
    const url = phone ? `https://wa.me/${phone}?text=${msg}` : `https://wa.me/?text=${msg}`;
    await Linking.openURL(url);
    return 'fallback_opened';
  }
}
