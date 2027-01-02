import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { isDirectOfferUrl, resolveRoutineLastResult } from '../features/routines/utils/routineResultExtractor';
import type { Bot } from '../features/routines/types/routines';

const SRC_ROOT = path.resolve(__dirname, '..');

function readRel(relPath: string): string {
  return fs.readFileSync(path.join(SRC_ROOT, relPath), 'utf8');
}

test('isDirectOfferUrl rejeita homepages genéricas e aceita links diretos de produto', () => {
  assert.equal(isDirectOfferUrl(''), false);
  assert.equal(isDirectOfferUrl(undefined), false);
  assert.equal(isDirectOfferUrl('https://www.mercadolivre.com.br'), false);
  assert.equal(isDirectOfferUrl('https://www.mercadolivre.com.br/'), false);
  assert.equal(isDirectOfferUrl('https://www.amazon.com.br/ofertas'), false);
  assert.equal(isDirectOfferUrl('ftp://www.mercadolivre.com.br/MLB-123'), false);
  assert.equal(
    isDirectOfferUrl('https://produto.mercadolivre.com.br/MLB-1234567890-poco-x8-pro-_JM'),
    true,
  );
  assert.equal(isDirectOfferUrl('https://www.amazon.com.br/dp/B0DT123456'), true);
  assert.equal(isDirectOfferUrl('https://lista.mercadolivre.com.br/poco-x8-pro'), true);
  assert.equal(isDirectOfferUrl('https://www.amazon.com.br/?k=poco+x8+pro'), true);
});

test('resolveRoutineLastResult remove URL genérica de oferta já salva no histórico', () => {
  const bot: Bot = {
    id: 'bot-price-1',
    title: 'Monitor Poco X8 Pro',
    goal: 'Acompanhar preço do Poco X8 Pro',
    category: 'Compras',
    status: 'active',
    skills: [],
    actions: [],
    pending: [],
    apps: [],
    last_structured: {
      kind: 'price',
      price: {
        best_price: 2790,
        best_display: 'R$ 2.790,00',
        best_store: 'Mercado Livre',
        offers: [
          {
            store: 'Mercado Livre',
            price: 2790,
            display: 'R$ 2.790,00',
            url: 'https://www.mercadolivre.com.br/',
          },
          {
            store: 'KaBuM',
            price: 3299.9,
            display: 'R$ 3.299,90',
            url: 'https://www.kabum.com.br/produto/999999/poco-x8-pro',
          },
        ],
      },
    },
  };
  const resolved = resolveRoutineLastResult(bot);
  assert.ok(resolved);
  assert.equal(resolved.structured.price?.offers?.[0]?.url, undefined);
  assert.equal(
    resolved.structured.price?.offers?.[1]?.url,
    'https://www.kabum.com.br/produto/999999/poco-x8-pro',
  );
});

test('VitoSwipeRow evita Pressable wrapper em plataformas nativas e usa GestureScrollView na lista', () => {
  const swipeSrc = readRel('components/ui/VitoSwipeRow.tsx');
  assert.match(swipeSrc, /isWeb\s*\?\s*\(\s*<Pressable/);
  assert.match(swipeSrc, /activeOffsetX\(\[-10,\s*10\]\)/);
  assert.match(swipeSrc, /failOffsetY\(\[-24,\s*24\]\)/);

  const myTabSrc = readRel('features/routines/components/RoutinesMyTab.tsx');
  assert.match(myTabSrc, /ScrollView as GestureScrollView/);
  assert.match(myTabSrc, /disabled=\{runningBotId === bot\.id\}/);
});

test('RoutineCompileSheet valida persistência e RoutinesCatalogTab não duplica caixa de chat', () => {
  const compileSrc = readRel('features/routines/components/RoutineCompileSheet.tsx');
  assert.match(compileSrc, /archetype:\s*archetype === 'agent' \? 'agent_routine' : archetype/);
  assert.match(compileSrc, /res\.needs_clarify \|\| !res\.persisted_routine\?\.id/);

  const catalogSrc = readRel('features/routines/components/RoutinesCatalogTab.tsx');
  assert.equal(catalogSrc.includes('Criar rotina com o Vito...'), false);

  const screenSrc = readRel('features/routines/screens/RoutinesScreen.tsx');
  assert.match(screenSrc, /runningBotId=\{runningBotId\}/);

  const templateSrc = readRel('features/routines/components/TemplateSheet.tsx');
  assert.match(templateSrc, /setActivateError/);
});
