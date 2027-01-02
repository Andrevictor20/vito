import React, { createContext, useContext, useState, useEffect, useRef } from 'react';
import { AppState, DeviceEventEmitter, Linking, type AppStateStatus } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { secureStorage } from '../services/secureStore';
import { User } from '../types';
import { api } from '../services/api';
import { isJwtExpiringSoon } from '../services/api/client';
import {
  canRestoreCachedSession,
  hasValidAuthSessionPayload,
  sharedOAuthCallbackTracker,
} from '../services/authSessionGuard';
import { googleAuthService } from '../services/googleAuthService';
import { clearWidgetOnLogout } from '../features/home/utils/widgetSyncBridge';
import { GoogleSignInCancelledError } from '../services/googleSignInErrors';
import { parseGoogleOAuthCallback, parseOAuthCallbackQuery } from '../services/googleOAuthCallback';
import { notificationService } from '../features/notifications/services/notificationService';
import { createLogger } from '../utils/logger';

const log = createLogger('auth');


const USER_KEY = '@vito_user';

interface AuthContextType {
  user: User | null;
  isLoading: boolean;
  isInitialLoading: boolean;
  authError: string | null;
  clearAuthError: () => void;
  login: (email: string, pass: string) => Promise<void>;
  register: (name: string, email: string, pass: string) => Promise<void>;
  loginWithGoogle: () => Promise<void>;
  loginWithWhatsApp: (phone: string, code: string) => Promise<void>;
  updateUserAvatar: (avatarUrl: string | null) => Promise<void>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType>({} as AuthContextType);

function cleanWebOAuthLocation(targetPath: string): void {
  if (typeof window !== 'undefined' && typeof window.history?.replaceState === 'function') {
    window.history.replaceState({}, '', targetPath);
  }
}

async function readInitialOAuthUrl(): Promise<string | null> {
  if (typeof window !== 'undefined' && typeof window.location?.href === 'string') {
    return window.location.href;
  }
  return Linking.getInitialURL();
}

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<User | null>(null);
  const [isInitialLoading, setIsInitialLoading] = useState(true);
  const [isLoading, setIsLoading] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const isGoogleLoginInFlightRef = useRef(false);
  const isAuthActionInFlightRef = useRef(false);

  const clearAuthError = () => setAuthError(null);

  const applyOAuthCallbackUrl = async (rawUrl: string | null, isDisposed?: () => boolean): Promise<boolean> => {
    const callback = parseGoogleOAuthCallback(rawUrl);
    if (!callback || isDisposed?.()) return false;

    const claimed = await sharedOAuthCallbackTracker.claim(rawUrl, AsyncStorage);
    if (!claimed) {
      log.info('Callback OAuth duplicado/rejogado ignorado.');
      return false;
    }

    if (callback.kind === 'error') {
      console.warn('[AuthContext] Callback OAuth retornou erro:', callback.error);
      setAuthError(
        callback.error === 'access_denied'
          ? 'Login com Google cancelado.'
          : `Não foi possível entrar com Google (${callback.error}).`
      );
      cleanWebOAuthLocation('/auth');
      return true;
    }

    if (callback.kind === 'invalid') {
      const query = parseOAuthCallbackQuery(rawUrl);
      if (query?.provider) {
        // Callback incremental de integração (Calendar/Gmail/Workspace), não de login.
        cleanWebOAuthLocation('/');
        return true;
      }
      console.warn('[AuthContext] Callback OAuth inválido:', callback.reason);
      setAuthError(callback.reason);
      cleanWebOAuthLocation('/auth');
      return true;
    }

    if (!hasValidAuthSessionPayload({ user: callback.user, accessToken: callback.accessToken })) {
      console.warn('[AuthContext] Callback OAuth sem usuário ou token válido.');
      setAuthError('Sessão Google incompleta. Tente entrar novamente.');
      cleanWebOAuthLocation('/auth');
      return true;
    }

    log.info('Aplicando sessão do callback OAuth.');
    await api.setAuthTokens(
      callback.accessToken,
      callback.refreshToken ?? null,
      callback.sessionId ?? null
    );
    await secureStorage.setItem(USER_KEY, JSON.stringify(callback.user));
    if (isDisposed?.()) return true;
    setAuthError(null);
    setUser(callback.user);
    cleanWebOAuthLocation('/');
    notificationService.syncPushTokenWithBackend().catch(() => {});
    return true;
  };

  useEffect(() => {
    const handleAppStateChange = (nextState: AppStateStatus) => {
      if (nextState === 'active' && api.getRefreshToken()) {
        (api as any).ensureFreshToken?.().catch(() => {});
      }
    };
    const sub = AppState.addEventListener('change', handleAppStateChange);
    return () => sub.remove();
  }, []);

  useEffect(() => {
    const bootstrap = async () => {
      try {
        await api.init();

        // Callback OAuth entregue por cold start ou redirecionamento Web (/oauth/callback):
        try {
          const initialUrl = await readInitialOAuthUrl();
          await applyOAuthCallbackUrl(initialUrl);
        } catch (deepLinkError) {
          console.warn('[AuthContext] Falha ao processar deep link OAuth inicial:', deepLinkError);
        }

        let token = api.getToken();
        const initialRefreshToken = api.getRefreshToken();

        // Se houver refresh token e o token de acesso estiver ausente ou prestes a expirar, renova proativamente
        if (initialRefreshToken && (!token || (api as any).isTokenExpiringSoon?.())) {
          try {
            token = (await (api as any).ensureFreshToken?.()) || api.getToken();
          } catch (e) {
            log.info('Falha ao renovar token no bootstrap, prosseguindo com cache:', e);
          }
        }

        // Re-lê os tokens após ensureFreshToken (pode ter sido invalidado em 401/403).
        const currentToken = api.getToken();
        const currentRefreshToken = api.getRefreshToken();

        const cachedUser = await secureStorage.getItem(USER_KEY);
        if (cachedUser) {
          let parsedUser: any = null;
          let cacheIsValid = false;
          try {
            parsedUser = JSON.parse(cachedUser);
            cacheIsValid = !!parsedUser && !!parsedUser.id;
          } catch {
            cacheIsValid = false;
          }

          if (!cacheIsValid) {
            // Cache corrompido (ex.: a string "undefined" gravada por um payload inválido):
            // descarta sozinho, sem exigir que o usuário limpe o cache do aplicativo.
            console.warn('[AuthContext] Cache de usuário corrompido, descartando.');
            await secureStorage.removeItem(USER_KEY);
            setUser(null);
          } else if (
            canRestoreCachedSession({
              cachedUser: parsedUser,
              currentAccessToken: currentToken,
              currentRefreshToken,
              accessTokenExpired: isJwtExpiringSoon(currentToken, 0),
            })
          ) {
            setUser(parsedUser);
            setIsInitialLoading(false);
          } else {
            console.warn('[AuthContext] Usuário em cache sem token/refresh válido. Limpando sessão inconsistente.');
            await api.setAuthTokens(null, null, null);
            await secureStorage.removeItem(USER_KEY);
            setUser(null);
          }
        }

        // Validação ou atualização silenciosa do perfil em background se houver token ou refresh token
        if (api.getToken() || api.getRefreshToken()) {
          try {
            const res = await api.getMe();
            if (res?.user) {
              setUser(res.user);
              await secureStorage.setItem(USER_KEY, JSON.stringify(res.user));
              // Auto-upgrade: se o backend devolveu refresh_token que o cliente não tinha (ex: Google OAuth anterior), salva na hora
              if ((res as any).refresh_token && !api.getRefreshToken()) {
                await (api as any).setAuthTokens(
                  (res as any).access_token || api.getToken(),
                  (res as any).refresh_token,
                  (res as any).session_id
                );
              }
            }
          } catch (meErr: any) {
            const errMsg = meErr?.message || '';
            const hasRefreshToken = !!api.getRefreshToken();
            // Apenas desloga se o token for explicitamente rejeitado e NÃO houver refresh token para recuperar
            if (!hasRefreshToken && (errMsg.includes('401') || errMsg.includes('inválido') || errMsg.includes('expirado') || errMsg.includes('revogada') || errMsg.includes('não autorizado') || errMsg.includes('ausente'))) {
              console.warn('[AuthContext] Sessão sem refresh token expirada no servidor, deslogando:', errMsg);
              await api.setAuthTokens(null, null, null);
              await secureStorage.removeItem(USER_KEY);
              setUser(null);
            } else {
              // Erros transitórios de rede/timeout ou refresh pendente: mantém o usuário autenticado com cache local
              log.info('Mantendo sessão ativa com cache local offline:', errMsg);
            }
          }
        }
      } catch (e: any) {
        console.warn('[AuthContext] Erro no bootstrap de autenticação:', e);
      } finally {
        setIsInitialLoading(false);
      }
    };
    bootstrap();
  }, []);

  // Rede de segurança para o fallback web do Google OAuth: o Android pode entregar
  // o deep link `vito://oauth/callback?...` ao MainActivity antes (ou depois) de o
  // `openAuthSessionAsync` resolver. Aplicar a sessão aqui garante que o app saia da
  // tela de login mesmo se o serviço perder a corrida do redirect.
  useEffect(() => {
    let disposed = false;

    const subscription = Linking.addEventListener('url', (event) => {
      if (isGoogleLoginInFlightRef.current) {
        // loginWithGoogle/openOAuthBrowserAndWait já consome e aplica o callback ativo sem corrida.
        return;
      }
      void applyOAuthCallbackUrl(event.url, () => disposed).catch((error) => {
        console.warn('[AuthContext] Falha ao aplicar sessão do deep link OAuth:', error);
      });
    });

    return () => {
      disposed = true;
      subscription.remove();
    };
  }, []);

  const login = async (email: string, pass: string) => {
    if (isAuthActionInFlightRef.current) return;
    isAuthActionInFlightRef.current = true;
    setAuthError(null);
    setIsLoading(true);
    try {
      const res = await api.login(email, pass);
      if (!hasValidAuthSessionPayload({ user: res?.user, accessToken: res?.access_token, token: res?.token })) {
        throw new Error('Sessão inválida retornada no login. Tente novamente.');
      }
      setUser(res.user);
      await secureStorage.setItem(USER_KEY, JSON.stringify(res.user));
      notificationService.syncPushTokenWithBackend().catch(() => {});
    } finally {
      isAuthActionInFlightRef.current = false;
      setIsLoading(false);
    }
  };

  const register = async (name: string, email: string, pass: string) => {
    if (isAuthActionInFlightRef.current) return;
    isAuthActionInFlightRef.current = true;
    setAuthError(null);
    setIsLoading(true);
    try {
      const res = await api.register(name, email, pass);
      if (!hasValidAuthSessionPayload({ user: res?.user, accessToken: res?.access_token, token: res?.token })) {
        throw new Error('Sessão inválida retornada no cadastro. Tente novamente.');
      }
      setUser(res.user);
      await secureStorage.setItem(USER_KEY, JSON.stringify(res.user));
      notificationService.syncPushTokenWithBackend().catch(() => {});
    } finally {
      isAuthActionInFlightRef.current = false;
      setIsLoading(false);
    }
  };

  const loginWithGoogle = async () => {
    if (isAuthActionInFlightRef.current) return;
    isAuthActionInFlightRef.current = true;
    isGoogleLoginInFlightRef.current = true;
    setAuthError(null);
    setIsLoading(true);
    try {
      const res = await googleAuthService.loginWithGoogle(api.getBaseUrl());
      if (!hasValidAuthSessionPayload({ user: res?.user, accessToken: res?.accessToken, token: res?.token })) {
        throw new Error('Não foi possível validar os dados da sua conta Google. Tente novamente.');
      }
      if (typeof (api as any).setAuthTokens === 'function') {
        await (api as any).setAuthTokens(res.accessToken || res.token, res.refreshToken, res.sessionId);
      } else {
        await api.setToken(res.accessToken || res.token);
      }
      setAuthError(null);
      setUser(res.user);
      await secureStorage.setItem(USER_KEY, JSON.stringify(res.user));
      notificationService.syncPushTokenWithBackend().catch(() => {});
    } catch (error) {
      if (!(error instanceof GoogleSignInCancelledError)) {
        const message = error instanceof Error ? error.message : 'Falha ao continuar com Google.';
        setAuthError(message);
      }
      throw error;
    } finally {
      isGoogleLoginInFlightRef.current = false;
      isAuthActionInFlightRef.current = false;
      setIsLoading(false);
    }
  };

  const loginWithWhatsApp = async (phone: string, code: string) => {
    if (isAuthActionInFlightRef.current) return;
    isAuthActionInFlightRef.current = true;
    setAuthError(null);
    setIsLoading(true);
    try {
      const res = await api.verifyWhatsAppOTP(phone, code);
      // Guardrail: nunca persistir usuário ausente/inválido (gravava "undefined" no storage
      // e deixava o app travado em loading até o usuário limpar o cache).
      if (!hasValidAuthSessionPayload({ user: res?.user, accessToken: res?.access_token })) {
        throw new Error('Login do WhatsApp não devolveu o usuário. Tente novamente.');
      }
      setUser(res.user);
      await secureStorage.setItem(USER_KEY, JSON.stringify(res.user));
      notificationService.syncPushTokenWithBackend().catch(() => {});
    } finally {
      isAuthActionInFlightRef.current = false;
      setIsLoading(false);
    }
  };

  const logout = async () => {
    setIsLoading(true);
    try {
      // 1. Revoga o push token no backend Go para prevenir push leakage para outro usuário no mesmo hardware
      try {
        const pushToken = await notificationService.getSavedPushToken();
        if (pushToken && api.getToken()) {
          await api.revokePushToken(pushToken);
        }
      } catch (tokErr) {
        console.warn('[AuthContext] Falha ao revogar push token no logout:', tokErr);
      }

      // 2. Revoga a sessão de Refresh Token atual no servidor e limpa tokens locais
      await api.logoutSession().catch((err) => {
        console.warn('[AuthContext] Falha ao revogar sessão no logout:', err);
      });

      // 3. Cancela todos os alarmes locais do SO para não tocar alertas da conta anterior
      await notificationService.cancelAllUpcomingReminders().catch(() => {});

      // 4. Remove credenciais e chaves do usuário
      await api.setAuthTokens(null, null, null);
      await secureStorage.removeItem(USER_KEY);
      clearWidgetOnLogout();
      setUser(null);
      DeviceEventEmitter.emit('vito:avatar-updated');

      // 5. Limpa a sessão do Google Play Services: sem isso o Play Services mantém a conta
      //    como padrão do app e o próximo login entra direto nela, sem mostrar as opções.
      await googleAuthService.signOut().catch(() => {});
    } finally {
      setIsLoading(false);
    }
  };



  const updateUserAvatar = async (avatarUrl: string | null) => {
    setUser((prev) => {
      if (!prev) return prev;
      const next = { ...prev, avatar_url: avatarUrl || undefined } as User;
      void secureStorage.setItem(USER_KEY, JSON.stringify(next)).catch(() => {});
      return next;
    });
    DeviceEventEmitter.emit('vito:avatar-updated');
  };

  return (
    <AuthContext.Provider value={{ user, isLoading, isInitialLoading, authError, clearAuthError, login, register, loginWithGoogle, loginWithWhatsApp, updateUserAvatar, logout }}>
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => useContext(AuthContext);
