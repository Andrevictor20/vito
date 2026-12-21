import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  cleanMerchantName,
  formatCardDisplayName,
  isNeutralMovement,
  translateCategoryPtBr,
} from '../transactionHygiene';

describe('transactionHygiene (Fase 3)', () => {
  it('limpa prefixos bancários ruidosos de estabelecimentos', () => {
    assert.equal(cleanMerchantName('DI *Uberrides'), 'Uber');
    assert.equal(cleanMerchantName('UBER *TRIP'), 'Uber');
    assert.equal(cleanMerchantName('IFD*Padaria Central'), 'iFood Padaria Central');
    assert.equal(cleanMerchantName('Nu Pagamentos S.A. - Conta'), 'Nubank');
    assert.equal(cleanMerchantName('PAG*Spotify'), 'Spotify');
    assert.equal(cleanMerchantName('Compra no débito|INFPAY* Padaria'), 'Padaria');
    assert.equal(cleanMerchantName('Transferência Recebida|ALVIM'), 'Pix recebido · ALVIM');
  });

  it('traduz categorias técnicas Pluggy para PT-BR', () => {
    assert.equal(translateCategoryPtBr('Groceries'), 'Mercado');
    assert.equal(translateCategoryPtBr('Taxi and ride-hailing'), 'Transporte');
    assert.equal(translateCategoryPtBr('Telecommunications'), 'Internet e Celular');
    assert.equal(translateCategoryPtBr('School'), 'Educação');
    assert.equal(translateCategoryPtBr('Same person transfer'), 'Transferência interna');
    assert.equal(translateCategoryPtBr(''), 'Outros');
  });

  it('identifica movimentações neutras para exclusão dos totais', () => {
    assert.equal(isNeutralMovement({ description: 'Transferência interna', category: 'Transfer' }), true);
    assert.equal(isNeutralMovement({ description: 'Pagamento de fatura Nubank' }), true);
    assert.equal(isNeutralMovement({ description: 'Uber', category: 'Same person transfer' }), true);
    assert.equal(isNeutralMovement({ description: 'Uber', ignored_in_totals: true }), true);
    assert.equal(isNeutralMovement({ description: 'Padaria & Café', category: 'Groceries' }), false);
  });

  it('diferencia cartões homônimos pelo emissor', () => {
    assert.equal(formatCardDisplayName({ institution_name: 'Nubank', name: 'Gold' }), 'Nubank Gold');
    assert.equal(formatCardDisplayName({ institution_name: 'Banco Inter', name: 'Gold' }), 'Inter Gold');
    assert.equal(formatCardDisplayName({ institution_name: 'Nubank', name: 'Nubank Ultravioleta' }), 'Nubank Ultravioleta');
  });
});
