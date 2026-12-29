import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Linking from 'expo-linking';
import { User } from '../types';
import { sharedOAuthCallbackTracker } from './authSessionGuard';
import {
  getMobileDeviceName,
  IN_APP_BROWSER_OPTIONS,
  IN_APP_BROWSER_OPTIONS_WITH_PROXY,
  isWebRuntime,
} from '../utils/device/platformInfo';
import {
  parseGoogleOAuthCallback,
  parseOAuthCallbackQuery,
} from './googleOAuthCallback';
import { openOAuthBrowserAndWait } from './googleOAuthBrowser';
import {
  GoogleSignInCancelledError,
  isCancelledSignInResult,
  isConfigurationError,
  isPlayServicesUnavailable,
  isUserCancellation,
  normalizeGoogleSignInErrorCode,
} from './googleSignInErrors';
import { GOOGLE_SIGN_IN_OPTIONS } from './googleSignInOptions';
import { createLogger } from '../utils/logger';

const log = createLogger('googleAuth');

export { getMobileDeviceName, IN_APP_BROWSER_OPTIONS, IN_APP_BROWSER_OPTIONS_WITH_PROXY };

const GOOGLE_WEB_CLIENT_ID = GOOGLE_SIGN_IN_OPTIONS.webClientId;

// Carregamento defensivo do módulo nativo GoogleSignin (Google Play Services nativo One Tap)
let GoogleSignin: any = null;
let statusCodes: any = null;
try {
  const gModule = require('@react-native-google-signin/google-signin');
  GoogleSignin = gModule.GoogleSignin;
  statusCodes = gModule.statusCodes;
  if (GoogleSignin && typeof GoogleSignin.configure === 'function') {
    // Sem `offlineAccess`/`forceCodeForRefreshToken`: o Play Services deixa de forçar a tela
    // de consentimento a cada login (que gerava o e-mail do Google e mostrava só a última
    // conta). A sessão do Vito é emitida pelo backend a partir do ID token.
    GoogleSignin.configure(GOOGLE_SIGN_IN_OPTIONS);
    log.info('GoogleSignin configurado com sucesso', { 
      hasStatusCodes: !!statusCodes,
      statusCodesKeys: statusCodes ? Object.keys(statusCodes) : [],
    });
  }
} catch (e) {
  console.warn('[googleAuthService] Módulo @react-native-google-signin/google-signin não disponível:', e);
  GoogleSignin = null;
  statusCodes = null;
}

// Carregamento defensivo do módulo nativo WebBrowser para fallback de autenticação web
let WebBrowser: any = null;
try {
  WebBrowser = require('expo-web-browser');
} catch (e) {
  console.warn('[googleAuthService] expo-web-browser não disponível neste runtime:', e);
  WebBrowser = null;
}

if (WebBrowser && typeof WebBrowser.maybeCompleteAuthSession === 'function') {
  const shouldCompletePopup =
    !isWebRuntime() || (typeof window !== 'undefined' && Boolean(window.opener && window.opener !== window));
  if (shouldCompletePopup) {
    try {
      WebBrowser.maybeCompleteAuthSession();
      log.info('WebBrowser.maybeCompleteAuthSession() chamado');
    } catch (e) {
      // Nunca invalida `WebBrowser` se um popup antigo ou COOP severar window.opener.
      console.warn('[googleAuthService] maybeCompleteAuthSession falhou silenciosamente:', e);
    }
  }
}

function clearStaleWebBrowserHandles(): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    const staleHandle = window.localStorage.getItem('ExpoWebBrowserRedirectHandle');
    if (staleHandle) {
      window.localStorage.removeItem('ExpoWebBrowserRedirectHandle');
      window.localStorage.removeItem(`ExpoWebBrowser_OriginUrl_${staleHandle}`);
      window.localStorage.removeItem(`ExpoWebBrowser_RedirectUrl_${staleHandle}`);
    }
  } catch {
    // Ignora caso storage esteja bloqueado em webview restrita
  }
}

function startSameTabWebOAuthLogin(serverUrl: string, deviceName: string): Promise<GoogleLoginResult> {
  clearStaleWebBrowserHandles();
  const origin = window.location.origin.replace(/\/+$/, '');
  const redirectUrl = `${origin}/oauth/callback`;
  const authStartUrl = `${serverUrl.replace(/\/+$/, '')}/api/v1/auth/google/start?mode=login&redirect_scheme=${encodeURIComponent(redirectUrl)}&device_name=${encodeURIComponent(deviceName)}`;
  log.info('Iniciando OAuth Web na mesma aba (evita bloqueio de popup e COOP):', redirectUrl);

  return new Promise<GoogleLoginResult>((_resolve, reject) => {
    const onPageShow = (event: PageTransitionEvent) => {
      if (event.persisted) {
        window.removeEventListener('pageshow', onPageShow);
        reject(new GoogleSignInCancelledError());
      }
    };
    window.addEventListener('pageshow', onPageShow);
    window.location.assign(authStartUrl);
  });
}

export interface GoogleLoginResult {
  token: string;
  accessToken?: string;
  refreshToken?: string;
  sessionId?: string;
  user: User;
}

export interface GoogleCalendarConnectResult {
  status: string;
  email: string;
}

export interface GmailConnectResult {
  status: string;
  email: string;
}

export const googleAuthService = {
  isAvailable(): boolean {
    const hasNative = GoogleSignin !== null && typeof GoogleSignin.signIn === 'function';
    const hasWeb = WebBrowser !== null && typeof WebBrowser.openAuthSessionAsync === 'function';
    return hasNative || hasWeb;
  },

  /**
   * Encerra a sessão do Google Play Services no aparelho.
   *
   * Sem isso, o Play Services guarda a conta usada como "padrão" do app e passa a fazer
   * sign-in silencioso: o usuário encerra a sessão e, ao logar novamente, entra direto na
   * última conta — sem ver as opções. O signOut (local) limpa essa preferência e faz o
   * seletor de contas voltar a listar **todas** as contas. A concessão OAuth do Google
   * permanece no servidor (sem nova tela de consentimento e sem novo e-mail).
   */
  async signOut(): Promise<void> {
    if (!GoogleSignin || typeof GoogleSignin.signOut !== 'function') {
      return;
    }
    try {
      await GoogleSignin.signOut();
      log.info('Sessão do Google Play Services encerrada (seletor de contas será exibido).');
    } catch (e) {
      console.warn('[googleAuthService] Falha ao encerrar sessão do Google Play Services:', e);
    }
  },

  /**
   * Inicia o fluxo de Login / Cadastro via Google OAuth2.
   * Prioriza o Google Play Services nativo (sem navegador).
   * Caso o módulo nativo não esteja presente ou ocorra erro de Play Services/configuração,
   * aciona o fallback resiliente com Custom Tabs integrado (useProxyActivity: true).
   */
  async loginWithGoogle(serverUrl: string): Promise<GoogleLoginResult> {
    const deviceName = getMobileDeviceName();
    log.info('Iniciando loginWithGoogle, deviceName:', deviceName);

    // 1. Tenta fluxo nativo do Google Play Services (One Tap nativo sem abrir navegador)
    if (GoogleSignin && typeof GoogleSignin.hasPlayServices === 'function') {
      try {
        log.info('Verificando Google Play Services...');
        await GoogleSignin.hasPlayServices({ showPlayServicesUpdateDialog: true });
        log.info('Google Play Services disponível, iniciando signIn...');
        const signinResult = await GoogleSignin.signIn();
        log.info('signIn resultado:', JSON.stringify(signinResult));

        // v16 do módulo retorna { type: 'cancelled' } ao fechar o seletor de contas,
        // sem lançar exceção. Tratar aqui evita o falso erro de "SHA-1" e o fallback web indevido.
        if (isCancelledSignInResult(signinResult)) {
          log.info('Usuário fechou o seletor de contas do Google (type=cancelled)');
          throw new GoogleSignInCancelledError();
        }

        const idToken = signinResult?.data?.idToken || signinResult?.idToken;
        if (idToken) {
          log.info('idToken obtido, enviando para backend...');
          const resp = await fetch(`${serverUrl.replace(/\/+$/, '')}/api/v1/auth/google/native`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              id_token: idToken,
              device_name: deviceName,
            }),
          });

          if (resp.ok) {
            const json = await resp.json();
            const pair = json.data?.token_pair;
            const user = json.data?.user;
            if (pair?.access_token && user) {
              log.info('Login nativo bem-sucedido');
              return {
                token: pair.access_token,
                accessToken: pair.access_token,
                refreshToken: pair.refresh_token,
                sessionId: pair.session_id,
                user,
              };
            }
            console.warn('[googleAuthService] Resposta do backend sem token_pair ou user:', json);
            throw new Error('Resposta de autenticação nativa incompleta do servidor');
          } else {
            const errJson = await resp.json().catch(() => ({}));
            const backendError = errJson?.error || `Erro HTTP ${resp.status} na autenticação nativa`;
            console.warn('[googleAuthService] Backend rejeitou ID Token nativo:', backendError);
            throw new Error(`Falha no login com Google nativo: ${backendError}`);
          }
        } else {
          console.warn('[googleAuthService] GoogleSignin não retornou idToken válido. Resultado completo:', JSON.stringify(signinResult));
          throw new Error('Google Sign-in nativo não retornou token de identificação. Verifique a configuração do SHA-1 no Google Cloud Console.');
        }
      } catch (err: any) {
        const normalizedCode = normalizeGoogleSignInErrorCode(err);
        log.info('Erro no fluxo nativo:', { 
          originalCode: err?.code, 
          normalizedCode, 
          message: err?.message,
          isUserCancellation: isUserCancellation(err),
          isConfigError: isConfigurationError(err),
          isPlayServicesUnavailable: isPlayServicesUnavailable(err),
        });

        // Erros de cancelamento genuíno do usuário: propaga para a UI tratar silenciosamente
        if (isUserCancellation(err)) {
          log.info('Usuário cancelou o login nativo');
          throw new GoogleSignInCancelledError();
        }

        // Erros de configuração (SHA-1 mismatch, package name, etc.): loga claramente e aciona fallback web
        if (isConfigurationError(err)) {
          console.error('[googleAuthService] Erro de configuração do Google Sign-In nativo (SHA-1/package name mismatch). Acionando fallback web:', {
            code: normalizedCode,
            message: err?.message,
            hint: 'Verifique se o SHA-1 do keystore de assinatura do APK está cadastrado no Google Cloud Console para o OAuth Client ID Web.',
          });
          // NÃO lança erro - deixa cair para o fallback web abaixo
        }
        // Play Services indisponível/desatualizado: loga e aciona fallback web
        else if (isPlayServicesUnavailable(err)) {
          console.warn('[googleAuthService] Google Play Services indisponível, acionando fallback web:', {
            code: normalizedCode,
            message: err?.message,
          });
        }
        // Erro do backend (token rejeitado): NÃO mascara com fallback - lança para o usuário ver a causa raiz
        else if (err?.message?.includes('Falha no login com Google nativo') || err?.message?.includes('não retornou token de identificação') || err?.message?.includes('Resposta de autenticação nativa incompleta')) {
          console.error('[googleAuthService] Erro crítico no fluxo nativo (não mascarando com fallback):', err?.message);
          throw err;
        }
        // Erros de rede/timeout: aciona fallback web
        else if (normalizedCode === 'NETWORK_ERROR' || normalizedCode === 'INTERNAL_ERROR') {
          console.warn('[googleAuthService] Erro de rede/interno no fluxo nativo, acionando fallback web:', {
            code: normalizedCode,
            message: err?.message,
          });
        }
        // Outros erros inesperados: loga detalhes e aciona fallback web
        else {
          console.warn('[googleAuthService] Google Sign-in nativo falhou inesperadamente, acionando fallback web seguro:', {
            code: normalizedCode,
            originalCode: err?.code,
            message: err?.message,
            stack: err?.stack,
          });
        }
      }
    } else {
      console.warn('[googleAuthService] GoogleSignin não disponível ou hasPlayServices não é função, pulando para fallback web');
    }

    // 2. Navegador Web / Webview interna (ex: browser do IDE / desktop):
    // Redireciona na mesma aba para evitar bloqueio de popups e quebra de window.opener por COOP do Google.
    if (isWebRuntime()) {
      return startSameTabWebOAuthLogin(serverUrl, deviceName);
    }

    // 3. Fallback Nativo com Custom Tabs integrado (proxy activity + task própria)
    if (WebBrowser === null || typeof WebBrowser.openAuthSessionAsync !== 'function') {
      throw new Error('A autenticação com Google requer a versão mais recente do aplicativo.');
    }

    log.info('Iniciando fallback web com WebBrowser.openAuthSessionAsync');

    const redirectUrl = Linking.createURL('oauth/callback');
    const authStartUrl = `${serverUrl.replace(/\/+$/, '')}/api/v1/auth/google/start?mode=login&redirect_scheme=${encodeURIComponent(redirectUrl)}&device_name=${encodeURIComponent(deviceName)}`;

    const callbackUrl = await openOAuthBrowserAndWait(
      WebBrowser,
      authStartUrl,
      redirectUrl,
      IN_APP_BROWSER_OPTIONS_WITH_PROXY,
      {
        label: 'login',
        cancel: 'Login com Google cancelado.',
        failure: 'Falha ao abrir autenticação Google.',
      }
    );

    sharedOAuthCallbackTracker.claimSync(callbackUrl, AsyncStorage);

    const callback = parseGoogleOAuthCallback(callbackUrl);
    if (!callback) {
      console.error('[googleAuthService] URL de callback não reconhecida:', callbackUrl);
      throw new Error('Resposta de autenticação Google incompleta.');
    }
    if (callback.kind === 'error') {
      console.error('[googleAuthService] Google retornou erro no callback:', callback.error);
      throw new Error(`Google retornou erro: ${callback.error}`);
    }
    if (callback.kind === 'invalid') {
      console.error('[googleAuthService] Callback OAuth inválido:', callback.reason);
      throw new Error(callback.reason);
    }

    log.info('Login via fallback web bem-sucedido para:', callback.user.email);
    return {
      token: callback.accessToken,
      accessToken: callback.accessToken,
      refreshToken: callback.refreshToken,
      sessionId: callback.sessionId,
      user: callback.user,
    };
  },

  /**
   * Inicia o fluxo de concessão de permissão e vinculação do Google Calendar.
   */
  async connectGoogleCalendar(serverUrl: string, jwtToken: string): Promise<GoogleCalendarConnectResult> {
    if (WebBrowser === null || typeof WebBrowser.openAuthSessionAsync !== 'function') {
      throw new Error('A sincronização com Google Calendar requer a versão mais recente do aplicativo.');
    }

    const redirectUrl = Linking.createURL('oauth/callback');
    const authStartUrl = `${serverUrl.replace(/\/+$/, '')}/api/v1/auth/google/start?mode=calendar&token=${encodeURIComponent(jwtToken)}&redirect_scheme=${encodeURIComponent(redirectUrl)}`;

    const callbackUrl = await openOAuthBrowserAndWait(
      WebBrowser,
      authStartUrl,
      redirectUrl,
      IN_APP_BROWSER_OPTIONS_WITH_PROXY,
      {
        label: 'calendar',
        cancel: 'Conexão com Google Calendar cancelada.',
        failure: 'Falha ao conectar com o Google Calendar.',
      }
    );

    const query = parseOAuthCallbackQuery(callbackUrl) || {};

    if (query.error) {
      throw new Error(`Permissão de calendário negada ou erro: ${query.error}`);
    }

    const status = query.status || 'success';
    const email = query.email || '';

    return { status, email };
  },

  /**
   * Inicia o fluxo de concessão de permissão incremental e vinculação do Gmail.
   */
  async connectGmail(serverUrl: string, jwtToken: string): Promise<GmailConnectResult> {
    if (WebBrowser === null || typeof WebBrowser.openAuthSessionAsync !== 'function') {
      throw new Error('A integração com Gmail requer a versão mais recente do aplicativo.');
    }

    const redirectUrl = Linking.createURL('oauth/callback');
    const authStartUrl = `${serverUrl.replace(/\/+$/, '')}/api/v1/auth/google/start?mode=gmail&token=${encodeURIComponent(jwtToken)}&redirect_scheme=${encodeURIComponent(redirectUrl)}`;

    const callbackUrl = await openOAuthBrowserAndWait(
      WebBrowser,
      authStartUrl,
      redirectUrl,
      IN_APP_BROWSER_OPTIONS_WITH_PROXY,
      {
        label: 'gmail',
        cancel: 'Conexão com Gmail cancelada.',
        failure: 'Falha ao conectar com o Gmail.',
      }
    );

    const query = parseOAuthCallbackQuery(callbackUrl) || {};

    if (query.error) {
      throw new Error(`Permissão do Gmail negada ou erro: ${query.error}`);
    }

    const status = query.status || 'success';
    const email = query.email || '';

    return { status, email };
  },

  /**
   * Inicia o fluxo OAuth incremental para Google Docs, Sheets & Drive.
   */
  async connectWorkspace(serverUrl: string, jwtToken: string): Promise<GmailConnectResult> {
    if (WebBrowser === null || typeof WebBrowser.openAuthSessionAsync !== 'function') {
      throw new Error('A integração com Google Docs/Sheets requer a versão mais recente do aplicativo.');
    }

    const redirectUrl = Linking.createURL('oauth/callback');
    const authStartUrl = `${serverUrl.replace(/\/+$/, '')}/api/v1/auth/google/start?mode=workspace&token=${encodeURIComponent(jwtToken)}&redirect_scheme=${encodeURIComponent(redirectUrl)}`;

    const callbackUrl = await openOAuthBrowserAndWait(
      WebBrowser,
      authStartUrl,
      redirectUrl,
      IN_APP_BROWSER_OPTIONS_WITH_PROXY,
      {
        label: 'workspace',
        cancel: 'Conexão com Google Docs & Sheets cancelada.',
        failure: 'Falha ao conectar com Google Docs & Sheets.',
      }
    );

    const query = parseOAuthCallbackQuery(callbackUrl) || {};
    if (query.error) {
      throw new Error(`Permissão do Google Workspace negada ou erro: ${query.error}`);
    }

    return { status: query.status || 'success', email: query.email || '' };
  },
};
