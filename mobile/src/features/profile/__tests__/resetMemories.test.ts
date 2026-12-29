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
    assert.equal(capturedInit?.body, JSON.stringify({ confirmation: 'RESETAR' }));
    assert.deepEqual(result, expected);
  });
});
