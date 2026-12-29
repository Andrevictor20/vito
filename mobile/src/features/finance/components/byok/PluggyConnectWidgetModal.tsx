import React from 'react';
import { Modal, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { PluggyConnect } from 'react-native-pluggy-connect';
import { ProtoUiIcon } from '../../../../icons/ProtoUiIcons';
import { useTheme } from '../../../../context/ThemeContext';
import { resolveModalBottomInset, resolveModalTopInset } from '../../../../utils/device/safeArea';

export interface PluggyConnectWidgetError {
  message?: string;
  code?: string;
  itemId?: string;
}

export interface PluggyConnectWidgetModalProps {
  visible: boolean;
  connectToken: string;
  updateItemId?: string;
  isDark: boolean;
  onSuccess: (itemId: string) => void;
  onError: (err: PluggyConnectWidgetError) => void;
  onClose: () => void;
  onFallbackExternal: () => void;
}

/**
 * Widget oficial Pluggy Connect embutido no app (`react-native-pluggy-connect`).
 * Mantém a escolha do banco/MeuPluggy e o retorno `itemId` dentro do Vito,
 * usando `forceOauthInBrowser={true}` apenas no salto para biometria do banco.
 */
export const PluggyConnectWidgetModal: React.FC<PluggyConnectWidgetModalProps> = ({
  visible,
  connectToken,
  updateItemId,
  isDark,
  onSuccess,
  onError,
  onClose,
  onFallbackExternal,
}) => {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();

  if (!visible || !connectToken) return null;

  return (
    <Modal
      visible={visible}
      animationType="slide"
      presentationStyle="fullScreen"
      statusBarTranslucent
      onRequestClose={onClose}
    >
      <View
        style={[
          styles.screen,
          {
            backgroundColor: colors.bg,
            paddingTop: resolveModalTopInset(insets.top, 6),
            paddingBottom: resolveModalBottomInset(insets.bottom),
          },
        ]}
      >
        <View style={[styles.header, { borderBottomColor: colors.line }]}>
          <TouchableOpacity
            onPress={onClose}
            style={[styles.closeBtn, { borderColor: colors.line, backgroundColor: colors.bg }]}
            accessibilityRole="button"
            accessibilityLabel="Fechar Pluggy Connect"
          >
            <ProtoUiIcon name="close" size={18} color={colors.ink} />
          </TouchableOpacity>

          <View style={styles.titleWrap}>
            <Text style={[styles.title, { color: colors.ink }]} numberOfLines={1}>
              {updateItemId ? 'Reconectar banco' : 'Pluggy Connect'}
            </Text>
            <Text style={[styles.sub, { color: colors.muted }]} numberOfLines={1}>
              Conexão oficial direto no Vito
            </Text>
          </View>

          <TouchableOpacity
            onPress={onFallbackExternal}
            style={[styles.extBtn, { borderColor: colors.line, backgroundColor: colors.surf }]}
            accessibilityRole="button"
            accessibilityLabel="Abrir no navegador externo"
          >
            <ProtoUiIcon name="open-in-new" size={14} color={colors.ink} />
            <Text style={[styles.extBtnText, { color: colors.ink }]}>Navegador</Text>
          </TouchableOpacity>
        </View>

        <View style={styles.widgetWrap}>
          <PluggyConnect
            connectToken={connectToken}
            updateItem={updateItemId || undefined}
            theme={isDark ? 'dark' : 'light'}
            language="pt"
            forceOauthInBrowser={true}
            onSuccess={(data) => {
              onSuccess(data?.item?.id ?? updateItemId ?? '');
            }}
            onError={(err) => {
              onError({
                message: err?.message,
                code: err?.code,
                itemId: err?.data?.item?.id,
              });
            }}
            onClose={onClose}
          />
        </View>
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  screen: { flex: 1 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  closeBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
    justifyContent: 'center',
  },
  titleWrap: { flex: 1, minWidth: 0 },
  title: { fontFamily: 'Inter_600SemiBold', fontSize: 15, fontWeight: '600' },
  sub: { fontFamily: 'Inter_400Regular', fontSize: 12, marginTop: 1 },
  extBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    height: 34,
    borderRadius: 17,
    borderWidth: StyleSheet.hairlineWidth,
  },
  extBtnText: { fontFamily: 'Inter_600SemiBold', fontSize: 12, fontWeight: '600' },
  widgetWrap: { flex: 1 },
});
