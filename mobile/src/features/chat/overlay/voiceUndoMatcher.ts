const VOICE_UNDO_REGEX = /\b(desfaz|desfazer|desfaça|cancela|cancelar)\b.*\b(isso|últim|ultima|acabou de fazer|ação|acao)\b/i;

/** Detecta comandos falados como "desfaz isso" ou "cancela o que você acabou de fazer". */
export function isUndoVoiceCommand(transcript: string): boolean {
  const clean = (transcript || '').trim();
  if (!clean) return false;
  if (/^(desfaz|desfaça|desfazer)$/i.test(clean)) return true;
  return VOICE_UNDO_REGEX.test(clean);
}
