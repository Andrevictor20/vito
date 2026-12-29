import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { FEED_FILTERS } from '../types/feed';

const MOBILE_SRC = path.resolve(__dirname, '../../..');

describe('Plano 03 — Feed do Vito e Rotinas 2.0', () => {
  test('expoe os 4 chips leves do Feed sem contadores inflados', () => {
    assert.deepEqual(
      FEED_FILTERS.map((f) => f.key),
      ['para_voce', 'acoes', 'interesses', 'sugestoes'],
    );
    assert.deepEqual(
      FEED_FILTERS.map((f) => f.label),
      ['Para você', 'Ações', 'Interesses', 'Sugestões'],
    );
  });

  test('alinha Feed ao prototipo DS v6 (VitoSheet, VitoSkeleton, 3 secoes, sanitizacao)', () => {
    const decisionSrc = fs.readFileSync(
      path.join(MOBILE_SRC, 'features/feed/components/VitoDecisionCard.tsx'),
      'utf8',
    );
    assert.ok(decisionSrc.includes("reminder_worker: 'Lembrete'"));
    assert.ok(decisionSrc.includes("finance_trigger: 'Finanças'"));
    assert.ok(decisionSrc.includes("executive_summary_worker: 'Resumo'"));
    assert.ok(decisionSrc.includes("bot_runner: 'Rotina'"));
    assert.ok(decisionSrc.includes('deduplicateFeedItems'));
    assert.ok(decisionSrc.includes('Desfazer'));

    const feedSrc = fs.readFileSync(
      path.join(MOBILE_SRC, 'features/feed/screens/FeedScreen.tsx'),
      'utf8',
    );
    assert.ok(feedSrc.includes('VitoSkeleton'));
    assert.ok(feedSrc.includes('Precisa de você'));
    assert.ok(feedSrc.includes('Em andamento'));
    assert.ok(feedSrc.includes('Novidades'));
    assert.ok(feedSrc.includes('Ajustes de notificação'));

    const overlaysSrc = fs.readFileSync(
      path.join(MOBILE_SRC, 'navigation/MainTabOverlays.tsx'),
      'utf8',
    );
    assert.ok(overlaysSrc.includes('VitoSheet'));

    const mainTabsSrc = fs.readFileSync(
      path.join(MOBILE_SRC, 'navigation/MainTabs.tsx'),
      'utf8',
    );
    assert.ok(mainTabsSrc.includes("setOverlaySubScreen('notifications')"));

    const rootNavSrc = fs.readFileSync(
      path.join(MOBILE_SRC, 'navigation/RootNavigator.tsx'),
      'utf8',
    );
    assert.ok(rootNavSrc.includes('VitoSheet'));

    const aggSrc = fs.readFileSync(
      path.join(MOBILE_SRC, 'features/feed/utils/feedAggregationHelpers.ts'),
      'utf8',
    );
    assert.ok(aggSrc.includes('loadEnrichedNotificationsFeed'));
    assert.ok(aggSrc.includes('buildGmailUrgentItems'));
    assert.ok(aggSrc.includes('buildBillFeedItems'));
    assert.ok(aggSrc.includes('buildFinanceCardAlerts'));
    assert.ok(decisionSrc.includes('_draftRows'));
    assert.ok(decisionSrc.includes('<BrandLogo'));
    assert.ok(decisionSrc.includes('splitMenu'));
    assert.ok(decisionSrc.includes('Salvar rascunho'));
  });

  test('mantem arquivos novos do Plano 03 sem TODO, as any ou mais de 450 linhas', () => {
    const files = [
      'features/feed/types/feed.ts',
      'features/feed/services/feedApi.ts',
      'features/feed/hooks/useFeed.ts',
      'features/feed/components/FeedCard.tsx',
      'features/feed/components/VitoDecisionCard.tsx',
      'features/feed/components/FeedPreferencesSheet.tsx',
      'features/feed/screens/FeedScreen.tsx',
      'features/routines/services/routines2Api.ts',
      'features/routines/components/RoutineContractCard.tsx',
      'features/routines/components/RoutineOverviewTab.tsx',
      'features/routines/components/RoutineConfigTab.tsx',
      'features/routines/components/RoutineAdjustSheet.tsx',
      'features/routines/screens/RoutineDetail2Screen.tsx',
    ];
    for (const rel of files) {
      const full = path.join(MOBILE_SRC, rel);
      const content = fs.readFileSync(full, 'utf8');
      assert.ok(content.split('\n').length <= 450, `${rel} excede 450 linhas`);
      assert.equal(content.includes('as any'), false, `${rel} contem as any`);
      assert.equal(content.includes('TODO'), false, `${rel} contem TODO`);
    }
  });
});
