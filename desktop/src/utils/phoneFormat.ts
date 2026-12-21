/**
 * Formata um número de telefone brasileiro para exibição amigável no padrão
 * (DD) XXXXX-XXXX (celular) ou (DD) XXXX-XXXX (fixo), removendo DDI 55 quando presente.
 */
export const formatBRPhoneDisplay = (raw?: string): string => {
  if (!raw) return '';
  let trimmed = raw.trim();
  if (!trimmed) return '';

  // Remove sufixo JID (@s.whatsapp.net, @lid, :device) se presente.
  const atIdx = trimmed.indexOf('@');
  if (atIdx >= 0) trimmed = trimmed.slice(0, atIdx);
  const colonIdx = trimmed.indexOf(':');
  if (colonIdx >= 0) trimmed = trimmed.slice(0, colonIdx);

  const hasPlus = trimmed.startsWith('+');
  let digits = trimmed.replace(/\D/g, '');
  if (!digits) return raw.trim();

  if (hasPlus && !digits.startsWith('55')) {
    return digits.length >= 8 && digits.length <= 15 ? `+${digits}` : raw.trim();
  }

  if (digits.startsWith('55') && (digits.length === 12 || digits.length === 13)) {
    digits = digits.slice(2);
  } else if (digits.startsWith('0') && (digits.length === 11 || digits.length === 12)) {
    digits = digits.slice(1);
  }

  if (digits.length === 11) {
    return `(${digits.slice(0, 2)}) ${digits.slice(2, 7)}-${digits.slice(7)}`;
  }
  if (digits.length === 10) {
    return `(${digits.slice(0, 2)}) ${digits.slice(2, 6)}-${digits.slice(6)}`;
  }
  if (digits.length >= 12 && digits.length <= 15) {
    return `+${digits}`;
  }
  return raw.trim();
};
