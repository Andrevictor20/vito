import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import type { Bot } from '../../types/routines';
import { formatRoutineCategoryPt } from '../routineHelpers';
import { inferRoutineKind, resolveRoutineLastResult } from '../routineResultExtractor';
import { buildGoogleMapsDirectionsUrl, buildRouteMapHtml } from '../../../../components/maps/routeMapHtml';

function makeBaseBot(overrides: Partial<Bot> = {}): Bot {
  return {
    id: 'bot-1',
    title: 'Rotina teste',
    category: 'general',
    goal: 'Objetivo teste',
    status: 'active',
    skills: [],
    actions: [],
    pending: [],
    apps: ['vito'],
    ...overrides,
  };
}

describe('routineResultExtractor + formatRoutineCategoryPt + routeMapHtml', () => {
  it('traduz categorias em inglês e remove underscores', () => {
    assert.equal(formatRoutineCategoryPt('shopping'), 'Compras');
    assert.equal(formatRoutineCategoryPt('news'), 'Notícias');
    assert.equal(formatRoutineCategoryPt('commute'), 'Trânsito');
    assert.equal(formatRoutineCategoryPt('finance'), 'Finanças');
    assert.equal(formatRoutineCategoryPt('home_automation'), 'Home automation');
  });

  it('infere o tipo contextual da rotina corretamente', () => {
    assert.equal(
      inferRoutineKind(makeBaseBot({ title: 'Monitor Poco X8 Pro', category: 'shopping', goal: 'Comparar preços' })),
      'price'
    );
    assert.equal(
      inferRoutineKind(makeBaseBot({ title: 'Resumo diário', category: 'news', goal: 'Principais notícias de IA' })),
      'news'
    );
    assert.equal(
      inferRoutineKind(
        makeBaseBot({
          title: 'Trajeto',
          actions: [{ app_key: 'maps', action_key: 'leave', label: 'Avisar saída', policy: 'auto' }],
        })
      ),
      'commute'
    );
    assert.equal(
      inferRoutineKind(makeBaseBot({ title: 'Cartão', category: 'finance', goal: 'Orçamento mensal' })),
      'finance'
    );
  });

  it('extrai ofertas, melhor preço e histórico quando runs trazem texto livre', () => {
    const bot = makeBaseBot({
      title: 'Monitor Poco X8 Pro',
      category: 'shopping',
      last_run_at: '2026-12-14T12:00:00Z',
      runs: [
        {
          id: 'r2',
          bot_id: 'bot-1',
          status: 'ok',
          ran_at: '2026-12-14T12:00:00Z',
          summary: 'Menor preço R$ 2.349,00 na Amazon',
          verified: ['Amazon: R$ 2.349,00 em 10x sem juros', 'Mercado Livre: R$ 2.499,00'],
          actions_done: [],
          pending: [],
          cant: [],
        },
        {
          id: 'r1',
          bot_id: 'bot-1',
          status: 'ok',
          ran_at: '2026-12-13T12:00:00Z',
          summary: 'Menor preço R$ 2.599,00',
          verified: [],
          actions_done: [],
          pending: [],
          cant: [],
        },
      ],
    });

    const resolved = resolveRoutineLastResult(bot);
    assert.ok(resolved);
    assert.equal(resolved.kind, 'price');
    assert.equal(resolved.structured.price?.best_store, 'Amazon');
    assert.equal(resolved.structured.price?.best_price, 2349);
    assert.equal(resolved.structured.price?.offers?.length, 2);
    assert.equal(resolved.structured.price?.history?.length, 2);
  });

  it('preserva payload estruturado vindo do backend em runs ou last_structured', () => {
    const bot = makeBaseBot({
      title: 'Ir ao trabalho',
      category: 'commute',
      last_line: 'Saia às 08:10 (28 min)',
      last_structured: {
        kind: 'commute',
        commute: {
          origin: 'Casa',
          destination: 'Av Paulista, 1000',
          duration_sec: 1680,
          distance_meters: 11200,
          leave_at: '08:10',
        },
      },
    });
    const resolved = resolveRoutineLastResult(bot);
    assert.ok(resolved);
    assert.equal(resolved.kind, 'commute');
    assert.equal(resolved.structured.commute?.leave_at, '08:10');
    assert.equal(resolved.structured.commute?.destination, 'Av Paulista, 1000');
  });

  it('gera HTML Leaflet válido com escape seguro e URL de direções no Google Maps', () => {
    const html = buildRouteMapHtml(
      {
        origin: 'Av Paulista </script> 1000',
        destination: 'Aeroporto de Guarulhos',
        durationText: '35 min',
        distanceText: '28,4 km',
      },
      true
    );
    assert.ok(html.includes('unpkg.com/leaflet@1.9.4'));
    assert.ok(html.includes('tile.openstreetmap.org'));
    assert.ok(html.includes('invert(100%)'));
    assert.ok(!html.includes('Av Paulista </script> 1000'));
    assert.ok(html.includes('\\u003c/script\\u003e'));

    const url = buildGoogleMapsDirectionsUrl('Casa', 'Trabalho');
    assert.ok(url.startsWith('https://www.google.com/maps/dir/?'));
    assert.ok(url.includes('origin=Casa'));
    assert.ok(url.includes('destination=Trabalho'));
  });
});
