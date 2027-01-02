import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  buildPassportAuthorizeUrl,
  exchangePassportCodeForTokens,
  generatePkcePair,
  isPassportOAuthCallbackUrl,
  parsePassportCallbackUrl,
  PASSPORT_MCP_RESOURCE,
  PASSPORT_REDIRECT_URI,
  refreshPassportTokens,
  registerPassportClient,
} from './passportMcpOAuth';

describe('passportMcpOAuth', () => {
  it('gera par PKCE S256 válido (base64url sem padding)', async () => {
    const pair = await generatePkcePair();
    assert.ok(pair.codeVerifier.length >= 43 && pair.codeVerifier.length <= 128);
    assert.match(pair.codeVerifier, /^[A-Za-z0-9_-]+$/);
    assert.match(pair.codeChallenge, /^[A-Za-z0-9_-]+$/);
    assert.notEqual(pair.codeVerifier, pair.codeChallenge);
  });

  it('monta URL de autorização com PKCE, resource MCP e offline_access', () => {
    const url = buildPassportAuthorizeUrl({
      clientId: 'client_123',
      redirectUri: PASSPORT_REDIRECT_URI,
      state: 'st_abc',
      codeChallenge: 'chal_xyz',
    });
    const parsed = new URL(url);
    assert.equal(parsed.origin, 'https://auth.passport.pluggy.ai');
    assert.equal(parsed.pathname, '/oauth2/authorize');
    assert.equal(parsed.searchParams.get('response_type'), 'code');
    assert.equal(parsed.searchParams.get('client_id'), 'client_123');
    assert.equal(parsed.searchParams.get('redirect_uri'), PASSPORT_REDIRECT_URI);
    assert.equal(parsed.searchParams.get('code_challenge'), 'chal_xyz');
    assert.equal(parsed.searchParams.get('code_challenge_method'), 'S256');
    assert.equal(parsed.searchParams.get('resource'), PASSPORT_MCP_RESOURCE);
    assert.equal(parsed.searchParams.get('state'), 'st_abc');
    assert.ok((parsed.searchParams.get('scope') || '').includes('offline_access'));
  });

  it('valida callback OAuth com state correto e bloqueia state divergente', () => {
    const ok = parsePassportCallbackUrl(
      `${PASSPORT_REDIRECT_URI}?code=auth_code_99&state=st_abc`,
      'st_abc',
    );
    assert.equal(ok.code, 'auth_code_99');

    assert.throws(
      () => parsePassportCallbackUrl(`${PASSPORT_REDIRECT_URI}?code=auth_code_99&state=outro`, 'st_abc'),
      /state/i,
    );

    assert.throws(
      () =>
        parsePassportCallbackUrl(
          `${PASSPORT_REDIRECT_URI}?error=access_denied&error_description=Cancelado`,
          'st_abc',
        ),
      /Cancelado/,
    );
  });

  it('registra cliente dinamicamente via DCR (RFC 7591) com token_endpoint_auth_method none', async () => {
    let capturedUrl = '';
    let capturedBody: Record<string, unknown> = {};
    const mockFetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      capturedUrl = String(input);
      capturedBody = JSON.parse(String(init?.body || '{}')) as Record<string, unknown>;
      return new Response(
        JSON.stringify({
          client_id: 'client_dcr_001',
          redirect_uris: [PASSPORT_REDIRECT_URI],
        }),
        { status: 201, headers: { 'Content-Type': 'application/json' } },
      );
    }) as typeof fetch;

    const clientId = await registerPassportClient(PASSPORT_REDIRECT_URI, mockFetch);
    assert.equal(clientId, 'client_dcr_001');
    assert.equal(capturedUrl, 'https://auth.passport.pluggy.ai/oauth2/register');
    assert.equal(capturedBody.token_endpoint_auth_method, 'none');
    assert.deepEqual(capturedBody.redirect_uris, [PASSPORT_REDIRECT_URI]);
  });

  it('troca authorization_code por access_token + refresh_token e suporta refresh', async () => {
    const calls: Array<{ url: string; body: string }> = [];
    const mockFetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      calls.push({ url: String(input), body: String(init?.body || '') });
      return new Response(
        JSON.stringify({
          access_token: calls.length === 1 ? 'tok_1' : 'tok_2',
          refresh_token: 'ref_1',
          expires_in: 3600,
          token_type: 'Bearer',
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );
    }) as typeof fetch;

    const tokens = await exchangePassportCodeForTokens(
      {
        code: 'code_123',
        codeVerifier: 'verifier_123',
        clientId: 'client_dcr_001',
        redirectUri: PASSPORT_REDIRECT_URI,
      },
      mockFetch,
    );
    assert.equal(tokens.accessToken, 'tok_1');
    assert.equal(tokens.refreshToken, 'ref_1');
    assert.ok(tokens.expiresAt > Date.now());
    assert.ok(calls[0].body.includes('grant_type=authorization_code'));
    assert.ok(calls[0].body.includes('code_verifier=verifier_123'));

    const refreshed = await refreshPassportTokens(
      { refreshToken: 'ref_1', clientId: 'client_dcr_001' },
      mockFetch,
    );
    assert.equal(refreshed.accessToken, 'tok_2');
    assert.ok(calls[1].body.includes('grant_type=refresh_token'));
  });

  it('reconhece URLs de callback do Pluggy Passport tanto mobile (vito://) quanto web (localhost)', () => {
    assert.equal(isPassportOAuthCallbackUrl('vito://finance/pluggy-passport/callback?code=1'), true);
    assert.equal(isPassportOAuthCallbackUrl('http://localhost:8081/finance/pluggy-passport/callback?code=1&state=s'), true);
    assert.equal(isPassportOAuthCallbackUrl('http://localhost:8081/oauth/callback?code=1'), false);
  });
});
