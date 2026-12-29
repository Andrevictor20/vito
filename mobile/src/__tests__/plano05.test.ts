import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { classifyShareIntake } from '../features/chat/utils/shareIntakeClassifier';
import { isUndoVoiceCommand } from '../features/chat/overlay/voiceUndoMatcher';
import { buildHomeWidgetSnapshot } from '../features/home/utils/widgetSnapshot';
import { asyncStorageSnapshotStore, isMMKVAvailable } from '../features/chat/services/localSnapshotStore';

describe('Plano 05 — Transparência, Voz, Captura Nativa e Widget', () => {
  it('classifica link de produto como Monitorar preço em primeiro lugar', () => {
    const res = classifyShareIntake({ url: 'https://www.kabum.com.br/produto/12345' });
    assert.equal(res[0].kind, 'price_watch');
    assert.equal(res[0].label, 'Monitorar preço');
  });

  it('classifica PDF de boleto como Agendar vencimento em primeiro lugar', () => {
    const res = classifyShareIntake({
      fileName: 'boleto-condominio-dezembro.pdf',
      mimeType: 'application/pdf',
    });
    assert.equal(res[0].kind, 'bill_due');
    assert.equal(res[0].label, 'Agendar vencimento');
  });

  it('detecta comandos falados de desfazer no Modo Voz', () => {
    assert.equal(isUndoVoiceCommand('desfaz isso'), true);
    assert.equal(isUndoVoiceCommand('Vito, cancela o que você acabou de fazer'), true);
    assert.equal(isUndoVoiceCommand('desfaz'), true);
    assert.equal(isUndoVoiceCommand('qual a previsão do tempo amanhã?'), false);
  });

  it('monta snapshot minimalista do widget 4x2 com deep link de voz', () => {
    const empty = buildHomeWidgetSnapshot([]);
    assert.equal(empty.deepLinkVoice, 'vito://chat?mode=voice');

    const withEvent = buildHomeWidgetSnapshot([
      { title: 'Almoço com time', timeLabel: '12:30', kind: 'event' },
    ], {
      canSpend: 'R$ 787',
      water: '6 de 8',
      budgetPct: 72,
    });
    assert.equal(withEvent.headline, 'Almoço com time');
    assert.ok(withEvent.subtitle.includes('12:30'));
    assert.equal(withEvent.agenda, 'Até 12:30 · Almoço com time');
    assert.equal(withEvent.nextWhen, '12:30');
    assert.equal(withEvent.canSpend, 'R$ 787');
    assert.equal(withEvent.water, '6 de 8');
    assert.equal(withEvent.budgetPct, 72);
    assert.equal(withEvent.deepLinkVoice, 'vito://chat?mode=voice');
  });

  it('mantém fallback seguro do LocalSnapshotStore em ambiente Node sem MMKV', () => {
    assert.equal(isMMKVAvailable(), false);
    assert.equal(asyncStorageSnapshotStore.backend, 'async-storage');
  });
});
