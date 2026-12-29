import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { ApiClient } from '../../../services/api/client';
import {
  isResetConfirmationValid,
  MemoriesApi,
  ResetMemoriesResponse,
} from '../services/memoriesApi';

describe('resetMemories API e validação', () => {
  it('valida corretamente a palavra de confirmação RESETAR', () => {
    assert.equal(isResetConfirmationValid(''), false);
    assert.equal(isResetConfirmationValid('APAGAR'), false);
    assert.equal(isResetConfirmationValid('resetar'), true);
    assert.equal(isResetConfirmationValid('  RESETAR  '), true);
  });

  it('envia POST /api/v1/memories/reset com payload trimado', async () => {
    let capturedEndpoint = '';
    let capturedInit: RequestInit | undefined;
    const expected: ResetMemoriesResponse = {
      success: true,
      deleted: {
        facts: 3,
        episodes: 2,
        thematic_summaries: 1,
        embeddings: 6,
        entities: 4,
      },
    };

    const mockClient = {
      async request<T>(endpoint: string, init?: RequestInit): Promise<T> {
        capturedEndpoint = endpoint;
        capturedInit = init;
        return expected as T;
      },
    } as unknown as ApiClient;

    const api = new MemoriesApi(mockClient);
    const result = await api.resetAllMemories('  RESETAR  ');

    assert.equal(capturedEndpoint, '/api/v1/memories/reset');
    assert.equal(capturedInit?.method, 'POST');
    assert.equal(
      capturedInit?.body,
      JSON.stringify({ confirmation: 'RESETAR', include_learned_rules: false }),
    );
    assert.deepEqual(result, expected);
  });

  it('envia include_learned_rules: true quando solicitado', async () => {
    let capturedInit: RequestInit | undefined;
    const expected: ResetMemoriesResponse = {
      success: true,
      deleted: {
        facts: 1,
        episodes: 0,
        thematic_summaries: 0,
        embeddings: 1,
        entities: 0,
        routing_prefs: 2,
        finance_rules: 3,
        feed_prefs: 1,
        people_reset: 2,
      },
    };

    const mockClient = {
      async request<T>(_endpoint: string, init?: RequestInit): Promise<T> {
        capturedInit = init;
        return expected as T;
      },
    } as unknown as ApiClient;

    const api = new MemoriesApi(mockClient);
    const result = await api.resetAllMemories('RESETAR', { includeLearnedRules: true });

    assert.equal(
      capturedInit?.body,
      JSON.stringify({ confirmation: 'RESETAR', include_learned_rules: true }),
    );
    assert.deepEqual(result, expected);
  });
});
