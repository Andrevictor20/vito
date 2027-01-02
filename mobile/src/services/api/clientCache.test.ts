import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const clientSrc = fs.readFileSync(path.join(__dirname, 'client.ts'), 'utf8');

describe('ApiClient — contrato de cache TTL, dedupe e fallback anti-429', () => {
  it('declara estruturas de cache curto, dedupe em voo e TTL/stale', () => {
    assert.ok(clientSrc.includes('GET_CACHE_TTL_MS'));
    assert.ok(clientSrc.includes('GET_STALE_FALLBACK_MS'));
    assert.ok(clientSrc.includes('getCache = new Map'));
    assert.ok(clientSrc.includes('inFlightGets = new Map'));
  });

  it('invalida cache em mutações e ao limpar sessão', () => {
    assert.ok(clientSrc.includes("method !== 'GET'"));
    assert.ok(clientSrc.includes('this.getCache.clear()'));
    assert.ok(clientSrc.includes('this.inFlightGets.clear()'));
  });

  it('faz fallback silencioso para cache stale em HTTP 429', () => {
    assert.ok(clientSrc.includes('res.status === 429 && canUseCache'));
    assert.ok(clientSrc.includes('Date.now() < stale.staleUntil'));
  });
});
