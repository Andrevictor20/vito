import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { formatSummarySubtitle, TIER_LABELS } from '../features/collaborations/services/collaborationsTypes';

describe('Plano 04 — Colaborações e Rede Vito', () => {
  it('formata subtítulo dinâmico do card Colaborações no Drawer', () => {
    assert.equal(
      formatSummarySubtitle({
        active_spaces: 3,
        private_artifacts: 2,
        active_negotiations: 1,
        connections_count: 6,
        pending_invites: 0,
      }),
      '3 ativas · 1 negociação · 6 conexões',
    );
    assert.equal(formatSummarySubtitle(null), 'Rede, negociações e artefatos');
  });

  it('expõe os 3 presets assimétricos em português', () => {
    assert.equal(TIER_LABELS.work, 'Trabalho');
    assert.equal(TIER_LABELS.friend, 'Amigo');
    assert.equal(TIER_LABELS.inner_circle, 'Círculo Íntimo');
  });
});
