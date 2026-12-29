import { describe, it, expect } from 'vitest';
import {
  formatDesktopModelLabel,
  formatDesktopToolStepLabel,
  sanitizeChatDisplayText,
} from '../chatCardExtractors';

describe('chatCardExtractors polimento de UI e sanitização', () => {
  it('exibe Vito Senso para identificadores internos do motor Senso v5 como model_used', () => {
    expect(formatDesktopModelLabel('senso-v5-fastpath')).toBe('Vito Senso');
    expect(formatDesktopModelLabel('senso-v5-semantic-cache')).toBe('Vito Senso');
    expect(formatDesktopModelLabel('senso-v5')).toBe('Vito Senso');
    expect(formatDesktopModelLabel('Gemini 2.5 Flash')).toBe('Gemini 2.5 Flash');
  });

  it('converte nomes técnicos de tools em rótulos PT-BR', () => {
    expect(formatDesktopToolStepLabel('finance_get_summary')).toBe('Analisando finanças');
    expect(formatDesktopToolStepLabel('unknown_internal_tool')).toBe('Executando ação');
  });

  it('remove IDs técnicos e enums de conta do texto', () => {
    const raw = '- GOLD (GOLD, CREDIT, id=302d0385-fdd6-4a14-8874-faac99537cea): R$ 1334.41 [ID: abc]';
    expect(sanitizeChatDisplayText(raw)).toBe('- GOLD (GOLD): R$ 1334.41');
  });
});
