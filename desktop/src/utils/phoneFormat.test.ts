import { describe, expect, it } from 'vitest';
import { formatBRPhoneDisplay } from './phoneFormat';

describe('formatBRPhoneDisplay', () => {
  it('formata celulares e fixos brasileiros no padrão (DD) XXXXX-XXXX', () => {
    expect(formatBRPhoneDisplay('11987654321')).toBe('(11) 98765-4321');
    expect(formatBRPhoneDisplay('1133334444')).toBe('(11) 3333-4444');
    expect(formatBRPhoneDisplay('5511987654321')).toBe('(11) 98765-4321');
    expect(formatBRPhoneDisplay('+5511987654321')).toBe('(11) 98765-4321');
    expect(formatBRPhoneDisplay('011987654321')).toBe('(11) 98765-4321');
    expect(formatBRPhoneDisplay('5511987654321:4@s.whatsapp.net')).toBe('(11) 98765-4321');
  });

  it('mantém internacionais com + e textos não numéricos', () => {
    expect(formatBRPhoneDisplay('+14155550199')).toBe('+14155550199');
    expect(formatBRPhoneDisplay('447911123456')).toBe('+447911123456');
    expect(formatBRPhoneDisplay('WhatsApp')).toBe('WhatsApp');
    expect(formatBRPhoneDisplay('')).toBe('');
  });
});
