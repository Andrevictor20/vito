import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { cleanSnippet, semanticTitle, humanizePreview } from './chatPreview';

describe('chatPreview', () => {
  it('corta sem quebrar palavra', () => {
    assert.equal(cleanSnippet('Comprar café em grãos na padaria', 16), 'Comprar café em...');
  });

  it('título semântico corta na pontuação', () => {
    assert.equal(semanticTitle('Criar evento dentista amanhã. E outra coisa'), 'Criar evento dentista amanhã');
    assert.equal(semanticTitle(''), 'Conversa Atual');
    assert.equal(
      semanticTitle('[Usar integração: Circleback (circleback_mcp)]\nQuais minhas últimas reuniões?'),
      'Quais minhas últimas reuniões',
    );
    assert.equal(
      semanticTitle('[Usar integração: Circleback (circleback_mcp)]'),
      '@Circleback',
    );
  });

  it('prévia higieniza erro técnico', () => {
    assert.equal(
      humanizePreview('fetch failed: java.net.UnknownHostException: vito.rasppi.cloud'),
      'Falha de conexão — toque para resgatar a conversa',
    );
    assert.equal(humanizePreview('https://x.com/abc erro HTTP 500'), 'Falha de conexão — toque para resgatar a conversa');
    assert.equal(humanizePreview('Olá, tudo bem?'), 'Olá, tudo bem?');
    assert.equal(humanizePreview('Bot **Rastreamento de Preços**'), 'Bot Rastreamento de Preços');
    assert.equal(humanizePreview('Safe-to-Spend diário: R$ 52.59'), 'Disponível para gastar diário: R$ 52.59');
    assert.equal(humanizePreview('*(Geração Interrompida)*'), 'Resposta interrompida');
    assert.equal(humanizePreview('max number of llm calls exceeded'), 'A resposta precisou ser interrompida');
    assert.equal(
      humanizePreview('[Usar integração: Circleback (circleback_mcp)]\nQuais minhas últimas reuniões?'),
      'Quais minhas últimas reuniões?',
    );
    assert.equal(humanizePreview(''), 'Sem mensagens');
  });
});
