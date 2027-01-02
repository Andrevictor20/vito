import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { getPlanItemVisual, isFinancePlanItem } from './plansHelpers';
import type { PlansItem } from '../../services/plansApi';

const palette = {
  acc: '#0aa55c',
  blue: '#0a7cff',
  orange: '#f08300',
  purple: '#ff2fa0',
  red: '#ff2d46',
  teal: '#0aa5b5',
  fin: '#d98a00',
  muted: '#55555c',
  finBg: '#fff2d6',
};

const makeItem = (overrides: Partial<PlansItem>): PlansItem => ({
  id: '1',
  kind: 'event',
  title: 'Evento qualquer',
  ...overrides,
});

describe('plansHelpers — classificação de tag Finanças', () => {
  it('marca assinaturas, faturas, boletos e fechamentos como Finanças', () => {
    const items = [
      makeItem({ title: 'Assinatura · Spotify', subtitle: 'Valor previsto: R$ 12,90 · Vencimento mensal' }),
      makeItem({ title: 'Assinatura · Amazon Prime', subtitle: 'Valor previsto: R$ 19,90 · Vencimento mensal' }),
      makeItem({ title: 'Assinatura · Google One', subtitle: 'Valor previsto: R$ 23,99 · Vencimento mensal' }),
      makeItem({ title: 'Fechamento · Inter GOLD' }),
      makeItem({ title: 'Boleto de energia' }),
      makeItem({ title: 'Pagamento Netflix · R$ 39,90' }),
    ];
    for (const item of items) {
      assert.equal(isFinancePlanItem(item), true, `esperado financeiro: ${item.title}`);
      const vis = getPlanItemVisual(item, palette);
      assert.equal(vis.tag, 'Finanças', `tag errada para ${item.title}`);
      assert.equal(vis.accent, palette.fin);
    }
  });

  it('preserva Estudo e Evento para itens não financeiros', () => {
    assert.equal(getPlanItemVisual(makeItem({ title: 'Aula de inglês' }), palette).tag, 'Estudo');
    assert.equal(getPlanItemVisual(makeItem({ title: 'Café com amigo' }), palette).tag, 'Evento');
  });
});
