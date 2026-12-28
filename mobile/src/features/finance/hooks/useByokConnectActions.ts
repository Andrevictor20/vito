import { useCallback, useState, type MutableRefObject } from 'react';
import { Platform } from 'react-native';
import * as WebBrowser from 'expo-web-browser';
import { buildPluggyConnectUrl, parseItemId } from '../utils/byokFlow';
import { normalizeKey } from '../utils/pluggyKeys';
import type { ByokStep2Status } from './useByokSetup';
import {
  formatByokError,
  formatPluggyWidgetError,
  prepareConnectSession,
  readFilteredClipboardKeys,
} from './byokSetupHelpers';

interface UseByokConnectActionsOptions {
  isDark: boolean;
  clientId: string;
  clientSecret: string;
  pendingApiKeyRef: MutableRefObject<string>;
  apiKeyFromStore: () => Promise<string>;
  completeConnectSync: (overrideItemId?: string) => Promise<void>;
  setBusy: (b: boolean) => void;
  setError: (e: string) => void;
  setClipboardUuids: (u: string[]) => void;
  setStep2Status: (s: ByokStep2Status) => void;
  setConnectionItemId: (id: string) => void;
}

export function useByokConnectActions({
  isDark,
  clientId,
  clientSecret,
  pendingApiKeyRef,
  apiKeyFromStore,
  completeConnectSync,
  setBusy,
  setError,
  setClipboardUuids,
  setStep2Status,
  setConnectionItemId,
}: UseByokConnectActionsOptions) {
  const [widgetSession, setWidgetSession] = useState<{
    connectToken: string;
    updateItemId?: string;
  } | null>(null);

  const launchConnectSession = useCallback(
    async (reconnectItemId?: string) => {
      setBusy(true);
      setError('');
      try {
        const { apiKey, token } = await prepareConnectSession(apiKeyFromStore, reconnectItemId);
        pendingApiKeyRef.current = apiKey;
        const url = buildPluggyConnectUrl(token, isDark);
        const authRes = await WebBrowser.openAuthSessionAsync(url, 'vito://pluggy-success');
        if (authRes.type === 'success' && authRes.url) {
          const callbackItemId = parseItemId(authRes.url);
          if (callbackItemId || reconnectItemId) {
            await completeConnectSync(callbackItemId || reconnectItemId);
            return;
          }
        }
        const found = await readFilteredClipboardKeys(clientId, clientSecret);
        if (found.length > 0) setClipboardUuids(found);
        setStep2Status('found');
      } catch (e) {
        setError(formatByokError(e, 'Falha ao abrir Pluggy Connect.'));
      } finally {
        setBusy(false);
      }
    },
    [
      apiKeyFromStore,
      clientId,
      clientSecret,
      completeConnectSync,
      isDark,
      pendingApiKeyRef,
      setBusy,
      setClipboardUuids,
      setError,
      setStep2Status,
    ],
  );

  const openConnectExternal = useCallback(() => launchConnectSession(), [launchConnectSession]);
  const openReconnectExternal = useCallback(
    (itemId: string) => launchConnectSession(itemId),
    [launchConnectSession],
  );

  const openConnectWidget = useCallback(
    async (reconnectItemId?: string) => {
      if (Platform.OS === 'web') {
        await launchConnectSession(reconnectItemId);
        return;
      }
      setBusy(true);
      setError('');
      try {
        const { apiKey, token } = await prepareConnectSession(apiKeyFromStore, reconnectItemId);
        pendingApiKeyRef.current = apiKey;
        setWidgetSession({ connectToken: token, updateItemId: reconnectItemId });
      } catch (e) {
        setError(formatByokError(e, 'Falha ao iniciar o Pluggy Connect.'));
      } finally {
        setBusy(false);
      }
    },
    [apiKeyFromStore, launchConnectSession, pendingApiKeyRef, setBusy, setError],
  );

  const openReconnectWidget = useCallback(
    (itemId: string) => openConnectWidget(itemId),
    [openConnectWidget],
  );
  const closeConnectWidget = useCallback(() => setWidgetSession(null), []);

  const handleWidgetSuccess = useCallback(
    (itemId: string) => {
      const targetId = normalizeKey(itemId || widgetSession?.updateItemId || '');
      setWidgetSession(null);
      if (targetId) setConnectionItemId(targetId);
      void completeConnectSync(targetId);
    },
    [completeConnectSync, setConnectionItemId, widgetSession],
  );

  const handleWidgetError = useCallback(
    (err: { message?: string; code?: string; itemId?: string }) => {
      setWidgetSession(null);
      if (err.itemId) setConnectionItemId(normalizeKey(err.itemId));
      setError(formatPluggyWidgetError(err));
    },
    [setConnectionItemId, setError],
  );

  const fallbackWidgetToExternal = useCallback(() => {
    const reconnectId = widgetSession?.updateItemId;
    setWidgetSession(null);
    void launchConnectSession(reconnectId);
  }, [launchConnectSession, widgetSession]);

  return {
    widgetSession,
    setWidgetSession,
    openConnectWidget,
    openReconnectWidget,
    closeConnectWidget,
    handleWidgetSuccess,
    handleWidgetError,
    fallbackWidgetToExternal,
    openConnectExternal,
    openReconnectExternal,
  };
}
