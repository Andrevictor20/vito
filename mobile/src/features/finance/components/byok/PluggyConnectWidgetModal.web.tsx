import React, { useEffect } from 'react';
import type { PluggyConnectWidgetModalProps } from './PluggyConnectWidgetModal';

/** Fallback Web: mantém bundle web livre de `react-native-webview` e abre no navegador. */
export const PluggyConnectWidgetModal: React.FC<PluggyConnectWidgetModalProps> = ({
  visible,
  connectToken,
  onFallbackExternal,
}) => {
  useEffect(() => {
    if (visible && connectToken) onFallbackExternal();
  }, [visible, connectToken, onFallbackExternal]);

  return null;
};
