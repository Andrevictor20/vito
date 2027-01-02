import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  fmtMoneyInt,
  fmtMoneyNum,
  fmtSignedMoney,
  getCardLast4,
  goalArrivalEstimate,
} from '../../utils/financeProtoFormat';
import {
  getBankBrand,
  normalizeInstitutionName,
  resolveBankLogoId,
  resolveConnectionInstitutionName,
} from '../../utils/bankBrands';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const FINANCE_DIR = path.resolve(__dirname, '..', '..');

function readFinance(rel: string): string {
  return fs.readFileSync(path.join(FINANCE_DIR, rel), 'utf8');
}

describe('Finanças — Paridade 1:1 com o protótipo Vito reorganizado', () => {
  it('Geral: apenas Saldo livre + Gastos da semana (scrubbing) + Recap do mês (2x2 stats) + Orçamento', () => {
    const screen = readFinance('screens/FinanceLensScreen.tsx');
    assert.equal(screen.includes('<FinanceLensAttentionList'), false, 'Geral não deve renderizar AttentionList inventada');
    assert.equal(screen.includes('<FinanceLensLatestTransactionsCard'), false, 'Geral não deve renderizar Últimos lançamentos inventado');
    assert.equal(screen.includes('<FinanceLensQuickChips'), false, 'Geral não deve renderizar QuickChips inventados');
    assert.equal(screen.includes("{ key: 'bancos', label: 'Bancos', badge:"), false, 'Aba Bancos não tem badge numérico no protótipo');
    assert.equal(screen.includes('setRecapSheetVisible(true)'), true, 'Recap Ver tudo deve abrir FinanceRecapSheet');

    const pulse = readFinance('components/lens/FinanceLensSections.tsx');
    assert.equal(pulse.includes('Saldo livre estimado'), true);
    assert.equal(pulse.includes('Ritmo diário protegido'), false, 'Bloco Saldo livre não deve inventar linha Ritmo de R$/dia');
    assert.equal(pulse.includes('Saldo ao fim de'), true, 'Scrubbing da semana deve atualizar subtítulo do saldo livre');
    assert.equal(pulse.includes('Total orçado · gasto até hoje'), true, 'Orçamento deve incluir rodapé Total orçado');
    assert.equal(pulse.includes('Nova categoria'), true);

    const recap = readFinance('components/lens/FinanceLensMonthRecap.tsx');
    assert.equal(recap.includes('Sobra no mês'), true);
    assert.equal(recap.includes('Ritmo de gastos'), true);
    assert.equal(recap.includes('Maior gasto'), true);
    assert.equal(recap.includes('Fatura do cartão'), true);
  });

  it('Cartões, Extrato, Metas e Bancos reproduzem exatamente o protótipo e suas folhas', () => {
    const cards = readFinance('components/lens/FinanceCardsTab.tsx');
    assert.equal(cards.includes('FinancePluggyBanner'), true);
    assert.equal(cards.includes('LiveCardsDeck'), true);
    assert.equal(cards.includes('TransactionSemanticBadge'), true, 'Assinaturas devem usar símbolos semânticos/marcas reais');
    assert.equal(cards.includes('Assinaturas'), true);
    assert.equal(cards.includes('Conectar outro banco'), true);

    const deck = readFinance('components/lens/LiveCardsDeck.tsx');
    assert.equal(deck.includes('Gesture.Pan()'), true, 'LiveCardsDeck deve permitir arrastar cartão na pilha viva');
    assert.equal(deck.includes('getCardVisualTheme'), true, 'Deck deve usar cores reais por emissor (Inter, Nubank, etc.)');

    const glyphs = readFinance('components/shared/MerchantBrandGlyph.tsx');
    for (const key of ['spotify', 'amazonprime', 'googleone', 'claro', 'nio', 'gas']) {
      assert.equal(glyphs.includes(`'${key}'`), true, `MerchantBrandGlyph deve suportar marca real "${key}"`);
    }

    const cardSheet = readFinance('components/sheets/FinanceCardDetailSheet.tsx');
    assert.equal(cardSheet.includes('Ver lançamentos deste cartão'), true);
    assert.equal(cardSheet.includes('Sincronizar agora'), true);
    assert.equal(cardSheet.includes('Gerenciar consentimento'), true);

    const subSheet = readFinance('components/sheets/FinanceSubscriptionSheet.tsx');
    assert.equal(subSheet.includes('Lembrar antes de renovar'), true);
    assert.equal(subSheet.includes('Pedir ao Vito para cancelar'), true);

    const stmt = readFinance('components/lens/FinanceStatementTab.tsx');
    assert.equal(stmt.includes('Buscar no extrato'), true);
    assert.equal(stmt.includes('Total do filtro'), true);
    assert.equal(stmt.includes('Abrir extrato completo e filtros'), false, 'Não deve exibir link redundante no rodapé');

    const stmtFilter = readFinance('components/sheets/FinanceStatementFilterSheet.tsx');
    assert.equal(stmtFilter.includes('Período'), true);
    assert.equal(stmtFilter.includes('Mês todo'), true);
    assert.equal(stmtFilter.includes('Conta ou cartão'), true);
    assert.equal(stmtFilter.includes('Outro dia…'), true);

    const goals = readFinance('components/lens/FinanceGoalsTab.tsx');
    assert.equal(goals.includes('Suas metas'), true);
    assert.equal(goals.includes('Simular compra'), false, 'Metas não deve incluir botão inventado Simular compra');
    assert.equal(goals.includes('Nova meta'), true);

    const proj = readFinance('components/lens/FinanceGoalsProjection.tsx');
    assert.equal(proj.includes('FinanceSlider'), true);
    assert.equal(proj.includes('Entrada prevista em'), true);
    assert.equal(proj.includes('Fatura e gastos previstos'), true);
    assert.equal(proj.includes('Sobra prevista no mês'), true);

    const banks = readFinance('components/lens/FinanceBanksTab.tsx');
    assert.equal(banks.includes('FinancePluggyBanner'), true);
    assert.equal(banks.includes('VitoSplitButton'), true);
  });

  it('Helpers de formatação e previsão de metas seguem regras pt-BR do protótipo', () => {
    assert.equal(fmtMoneyNum(2847.3), 'R$\u00a02.847,30');
    assert.equal(fmtMoneyInt(1685), 'R$ 1.685');
    assert.equal(fmtSignedMoney(-54.9), '−R$\u00a054,90');
    assert.equal(fmtSignedMoney(1200, false, true), '+R$ 1.200');
    assert.equal(fmtMoneyNum(100, true), 'R$ ••••');
    assert.equal(getCardLast4({ id: 'abc', pluggy_account_id: 'pluggy-9988-4821' }), '4821');

    const eta = goalArrivalEstimate(1200, 3600, 600);
    assert.equal(eta.months, 4);
    assert.equal(goalArrivalEstimate(1000, 2000, 0).label, 'sem aporte mensal');
  });

  it('Geral usa respiro ampliado entre seções e onboarding BYOK + Pluggy seguem DS v6 sem redundâncias', () => {
    const lens = readFinance('screens/FinanceLensScreen.tsx');
    assert.equal(lens.includes('geralStack'), true, 'FinanceLensScreen deve agrupar blocos da aba Geral com geralStack');

    const sections = readFinance('components/lens/FinanceLensSections.tsx');
    assert.equal(sections.includes('paddingTop: 24'), true, 'Orçamento deve iniciar com respiro superior de 24px');

    const recap = readFinance('components/lens/FinanceLensMonthRecap.tsx');
    assert.equal(recap.includes('paddingTop: 24'), true, 'Recap deve iniciar com respiro superior de 24px');

    const tutorial = readFinance('components/byok/ByokTutorialCards.tsx');
    assert.equal(tutorial.includes('VitoMascot'), true, 'ByokTutorialCards deve acompanhar o onboarding com VitoMascot');
    assert.equal(tutorial.includes('LinearGradient'), false, 'ByokTutorialCards não deve aplicar degradê desnecessário no topo');
    assert.equal(tutorial.includes('containerStyle={styles.ctaContainer}'), true, 'Continuar deve expandir largura total');
    assert.equal(tutorial.includes('PASSO 1 DE 3'), false, 'ByokTutorialCards não deve manter badge legado em caixa alta');
    assert.equal(tutorial.includes('montserratBold'), false, 'ByokTutorialCards não deve usar fonte legada montserratBold');

    const pluggyModal = readFinance('screens/PluggyConnectModal.tsx');
    assert.equal(pluggyModal.includes('INSTITUIÇÕES CONECTADAS'), false, 'PluggyConnectModal não deve repetir instituições conectadas');
    assert.equal(pluggyModal.includes('Open Finance · Pluggy'), true);
    assert.equal(pluggyModal.includes('Ver tutorial novamente'), true);
  });

  it('Bancos exibem símbolo/cor real via FinanceBankBadge e resolvem MeuPluggy para Inter e Nu Pagamentos para Nubank', () => {
    const banksTab = readFinance('components/lens/FinanceBanksTab.tsx');
    assert.equal(banksTab.includes('FinanceBankBadge'), true, 'FinanceBanksTab deve renderizar FinanceBankBadge em cada banco');
    assert.equal(banksTab.includes('resolveConnectionInstitutionName'), true);

    assert.equal(
      resolveConnectionInstitutionName('MeuPluggy', [
        { institution_name: 'MeuPluggy', name: 'Conta Corrente' },
        { institution_name: 'Inter', name: 'Inter GOLD' },
      ]),
      'Inter',
    );
    assert.equal(
      resolveConnectionInstitutionName('MeuPluggy', [
        { institution_name: 'MeuPluggy', name: 'Inter GOLD' },
      ]),
      'Inter',
    );
    assert.equal(
      normalizeInstitutionName('Nu Pagamentos S.A. - Instituição de Pagamento'),
      'Nubank',
    );
    assert.equal(getBankBrand('Inter').color, '#FF7A00');
    assert.equal(getBankBrand('Nubank').color, '#820AD1');
    assert.equal(resolveBankLogoId('Inter'), 'Inter');
    assert.equal(resolveBankLogoId('Internet fibra'), null, 'Internet não deve casar com Banco Inter');
    assert.equal(resolveBankLogoId('Nu Pagamentos S.A.'), 'Nubank');
  });
});
