import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  isLikelyEnglishReasoning,
  sanitizeReasoningText,
  translateToolLabelToPtBr,
} from './thinkingSanitizer';

describe('thinkingSanitizer', () => {
  it('traduz labels técnicos de hub para PT-BR', () => {
    assert.equal(
      translateToolLabelToPtBr('hub describe action'),
      'Consultando detalhes da integração'
    );
    assert.equal(
      translateToolLabelToPtBr('hub_describe_action'),
      'Consultando detalhes da integração'
    );
    assert.equal(
      translateToolLabelToPtBr('hub describe action · concluído'),
      'Consultando detalhes da integração · concluído'
    );
    assert.equal(
      translateToolLabelToPtBr('hub execute action'),
      'Executando ação na integração'
    );
    assert.equal(
      translateToolLabelToPtBr('hub search tools'),
      'Buscando ferramentas da integração'
    );
  });

  it('limpa prefixo técnico hub e snake_case desconhecido', () => {
    assert.equal(translateToolLabelToPtBr('hub_list_accounts'), 'List accounts');
  });

  it('detecta reasoning em inglês do print e bloqueia', () => {
    const title = 'Analyzing recent notification previews';
    const body =
      'I am now scanning the latest message previews to filter incoming alerts and quickly summarize what matters.';

    assert.equal(isLikelyEnglishReasoning(title), true);
    assert.equal(isLikelyEnglishReasoning(body), true);
    assert.equal(sanitizeReasoningText(title), null);
    assert.equal(sanitizeReasoningText(`${title}\n${body}`), null);
  });

  it('preserva reasoning legítimo em PT-BR', () => {
    const ptBr =
      'Estou analisando suas notificações recentes para separar alertas importantes de mensagens comuns.';
    assert.equal(isLikelyEnglishReasoning(ptBr), false);
    assert.equal(sanitizeReasoningText(ptBr), ptBr);
  });

  it('mantém apenas linhas em PT-BR quando houver conteúdo misto', () => {
    const mixed =
      'Analyzing recent notification previews\nVerificando suas tarefas de hoje para priorizar o que vence primeiro.';
    assert.equal(
      sanitizeReasoningText(mixed),
      'Verificando suas tarefas de hoje para priorizar o que vence primeiro.'
    );
  });
});
