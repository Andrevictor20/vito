import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { formatModelDisplayName } from '../../../services/ai/aiProviderCatalog';
import {
  formatToolCallStepLabel,
  sanitizeChatDisplayText,
} from '../utils/chatMessageBuilder';

describe('chatMessageBuilder sanitização e labels amigáveis', () => {
  it('exibe Vito Senso para identificadores internos do motor Senso v5 em formatModelDisplayName', () => {
    assert.equal(formatModelDisplayName('senso-v5-fastpath'), 'Vito Senso');
    assert.equal(formatModelDisplayName('senso-v5-semantic-cache'), 'Vito Senso');
    assert.equal(formatModelDisplayName('senso-v5'), 'Vito Senso');
    assert.equal(formatModelDisplayName('google/gemini-2.5-flash'), 'gemini-2.5-flash');
  });

  it('mapeia tools conhecidas para PT-BR e nunca expõe snake_case cru no fallback', () => {
    assert.equal(
      formatToolCallStepLabel({ operation: 'gworkspace_create_doc' }),
      'Criando documento no Google Docs'
    );
    assert.equal(
      formatToolCallStepLabel({ operation: 'finance_get_accounts' }),
      'Consultando contas'
    );
    assert.equal(
      formatToolCallStepLabel({ operation: 'alguma_tool_interna_nova' }),
      'Executando ação'
    );
  });

  it('remove UUIDs e códigos técnicos residuais do texto exibido no chat', () => {
    const raw =
      'Contas conectadas:\n- BANCO INTER (BANCO INTER, BANK, id=04272488-6990-4ddc-9fc4-04805d43921b): R$ 1148.30\n- Reunião [ID: evt-123]';
    assert.equal(
      sanitizeChatDisplayText(raw),
      'Contas conectadas:\n- BANCO INTER (BANCO INTER): R$ 1148.30\n- Reunião'
    );
  });
});
