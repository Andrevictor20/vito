import { describe, expect, it, vi } from 'vitest';
import { ApiClient } from '@/services/api/client';
import {
  isResetConfirmationValid,
  MemoriesApi,
} from '@/services/api/chat/memoriesApi';

describe('isResetConfirmationValid', () => {
  it('rejeita string vazia e palavra incorreta', () => {
    expect(isResetConfirmationValid('')).toBe(false);
    expect(isResetConfirmationValid('APAGAR')).toBe(false);
  });

  it('aceita RESETAR case-insensitive com espaços', () => {
    expect(isResetConfirmationValid('resetar')).toBe(true);
    expect(isResetConfirmationValid('  RESETAR  ')).toBe(true);
  });
});

describe('MemoriesApi.resetAllMemories', () => {
  it('chama POST /api/v1/memories/reset com confirmation trimada', async () => {
    const requestMock = vi.fn().mockResolvedValue({
      success: true,
      deleted: { facts: 3, episodes: 2 },
    });
    const client = { request: requestMock } as unknown as ApiClient;
    const api = new MemoriesApi(client);

    const res = await api.resetAllMemories('  RESETAR  ');

    expect(requestMock).toHaveBeenCalledTimes(1);
    expect(requestMock).toHaveBeenCalledWith('/api/v1/memories/reset', {
      method: 'POST',
      body: JSON.stringify({ confirmation: 'RESETAR' }),
    });
    expect(res).toEqual({
      success: true,
      deleted: { facts: 3, episodes: 2 },
    });
  });
});
