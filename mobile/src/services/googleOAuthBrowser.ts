import * as Linking from 'expo-linking';
import { isGoogleOAuthCallbackUrl } from './googleOAuthCallback';
import { createLogger } from '../utils/logger';

const log = createLogger('googleAuth');

// Janela de tolerância no Android: o `openAuthSessionAsync` resolve { type: 'dismiss' }
// assim que o app volta a ficar ativo, potencialmente antes de o evento de deep link
// ser despachado pelo sistema para o Linking.
const OAUTH_REDIRECT_GRACE_MS = 2000;

export interface OAuthBrowserFlowMessages {
  label: string;
  cancel: string;
  failure: string;
}

export interface WebBrowserLike {
  openAuthSessionAsync?: (
    url: string,
    redirectUrl: string,
    options: Record<string, unknown>
  ) => Promise<{ type?: string; url?: string } | null | undefined>;
  dismissBrowser?: () => Promise<unknown> | void;
}

function waitForRedirectGracePeriod(): Promise<null> {
  return new Promise((resolve) => {
    setTimeout(() => resolve(null), OAUTH_REDIRECT_GRACE_MS);
  });
}

function matchesOAuthRedirect(candidate: string, redirectUrl: string): boolean {
  const expected = redirectUrl.replace(/\/+$/, '');
  const withoutHash = candidate.split('#')[0];
  if (
    withoutHash === expected ||
    withoutHash.startsWith(`${expected}?`) ||
    withoutHash.startsWith(`${expected}/?`)
  ) {
    return true;
  }
  // O Android pode normalizar o scheme/URL do deep link; o path canônico
  // /oauth/callback é o discriminante confiável.
  return isGoogleOAuthCallbackUrl(candidate);
}

/**
 * Abre o navegador in-app e aguarda o callback OAuth por duas vias simultâneas:
 * 1. o retorno do `openAuthSessionAsync` (quando o expo-web-browser consegue
 *    capturar o redirect dentro da própria Custom Tab);
 * 2. o listener de `Linking` (quando o Android entrega o deep link ao MainActivity).
 *
 * A corrida evita a perda do callback quando o app volta a ficar ativo antes de
 * o evento de URL ser despachado, incluindo uma pequena janela de tolerância
 * após `dismiss`/`cancel`.
 */
export async function openOAuthBrowserAndWait(
  webBrowser: WebBrowserLike | null,
  authStartUrl: string,
  redirectUrl: string,
  browserOptions: Record<string, unknown>,
  messages: OAuthBrowserFlowMessages
): Promise<string> {
  if (webBrowser === null || typeof webBrowser.openAuthSessionAsync !== 'function') {
    throw new Error('Esta versão do aplicativo não suporta a autenticação com Google.');
  }

  let resolveRedirect: ((url: string) => void) | null = null;
  const redirectPromise = new Promise<string>((resolve) => {
    resolveRedirect = resolve;
  });

  const deliverRedirect = (url: string | null | undefined) => {
    if (!url || !resolveRedirect || !matchesOAuthRedirect(url, redirectUrl)) return;
    const resolve = resolveRedirect;
    resolveRedirect = null;
    resolve(url);
  };

  const subscription = Linking.addEventListener('url', (event: { url: string }) => {
    deliverRedirect(event.url);
  });

  try {
    log.info(`Abrindo navegador OAuth (${messages.label})`);
    log.info(`URL de início (${messages.label}):`, authStartUrl);
    log.info(`Redirect esperado (${messages.label}):`, redirectUrl);

    const browserOutcome = webBrowser
      .openAuthSessionAsync(authStartUrl, redirectUrl, browserOptions)
      .then((result) => ({ source: 'browser' as const, result }))
      .catch((error: unknown) => ({ source: 'browser-error' as const, error }));

    const firstOutcome = await Promise.race([
      browserOutcome,
      redirectPromise.then((url) => ({ source: 'redirect' as const, url })),
    ]);

    if (firstOutcome.source === 'redirect') {
      // O deep link chegou antes do WebBrowser concluir: fecha a aba para não
      // deixar uma Custom Tab órfã na frente do app.
      try {
        await webBrowser.dismissBrowser?.();
      } catch {}
      log.info(`Callback capturado via Linking (${messages.label})`);
      return firstOutcome.url;
    }

    if (firstOutcome.source === 'browser-error') {
      console.warn(`[googleAuthService] Navegador falhou (${messages.label}):`, firstOutcome.error);
      throw firstOutcome.error;
    }

    const result = firstOutcome.result;
    log.info(`Resultado do navegador (${messages.label}):`, JSON.stringify(result));

    if (result?.type === 'success' && typeof result.url === 'string') {
      return result.url;
    }

    if (result?.type === 'cancel' || result?.type === 'dismiss') {
      // No Android, o app pode voltar a ficar ativo antes do evento de URL.
      const lateRedirect = await Promise.race([redirectPromise, waitForRedirectGracePeriod()]);
      if (lateRedirect) {
        log.info(`Callback capturado na janela de tolerância (${messages.label})`);
        return lateRedirect;
      }
      throw new Error(messages.cancel);
    }

    throw new Error(messages.failure);
  } finally {
    subscription.remove();
  }
}
