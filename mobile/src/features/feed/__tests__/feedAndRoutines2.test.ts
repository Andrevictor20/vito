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

  test('mantem arquivos novos do Plano 03 sem TODO, as any ou mais de 500 linhas', () => {
    const files = [
      'features/feed/types/feed.ts',
      'features/feed/services/feedApi.ts',
      'features/feed/hooks/useFeed.ts',
      'features/feed/components/FeedCard.tsx',
      'features/feed/components/FeedPreferencesSheet.tsx',
      'features/feed/screens/FeedScreen.tsx',
      'features/bots/services/routines2Api.ts',
      'features/bots/components/RoutineContractCard.tsx',
      'features/bots/components/RoutineOverviewTab.tsx',
      'features/bots/components/RoutineConfigTab.tsx',
      'features/bots/components/RoutineAdjustSheet.tsx',
      'features/bots/screens/RoutineDetail2Screen.tsx',
    ];
    for (const rel of files) {
      const full = path.join(MOBILE_SRC, rel);
      const content = fs.readFileSync(full, 'utf8');
      assert.ok(content.split('\n').length <= 500, `${rel} excede 500 linhas`);
      assert.equal(content.includes('as any'), false, `${rel} contem as any`);
      assert.equal(content.includes('TODO'), false, `${rel} contem TODO`);
    }
  });
});
