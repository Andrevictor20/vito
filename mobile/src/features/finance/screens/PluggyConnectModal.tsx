import React, { useCallback } from 'react';
import { ActivityIndicator, Alert, KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { ProtoUiIcon } from '../../../icons/ProtoUiIcons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { PressableScale } from '../../../theme/vitoMotion';
import { useTheme } from '../../../context/ThemeContext';
import { getCenteredContentStyle, useResponsiveLayout } from '../../../utils/device/responsiveLayout';
import { hapticFeedback } from '../../../theme/motion';
import { dataSync } from '../../../services/dataSync';
import { useByokSetup } from '../hooks/useByokSetup';
import { ByokTutorialCards } from '../components/byok/ByokTutorialCards';
import { ByokStepper } from '../components/byok/ByokStepper';
import { ByokShortcut } from '../components/byok/ByokShortcut';
import { ByokSyncProgress } from '../components/byok/ByokSyncProgress';
import { PluggyConnectWidgetModal } from '../components/byok/PluggyConnectWidgetModal';
import { resolveModalBottomInset, resolveModalTopInset } from '../../../utils/device/safeArea';

interface PluggyConnectModalProps {
  visible: boolean;
  onClose: () => void;
  onConnectionSuccess?: () => void;
  onOpenCustomLimits?: () => void;
}

/**
 * Tela cheia `#s-fon` do fluxo BYOK Pluggy (DS v6 / protótipo):
 * onboarding financeiro → stepper limpo → progresso em 6 etapas → atalho pós-configuração.
 */
export const PluggyConnectModal: React.FC<PluggyConnectModalProps> = ({
  visible,
  onClose,
  onConnectionSuccess,
  onOpenCustomLimits,
}) => {
  const { colors, isDark } = useTheme();
  const layout = useResponsiveLayout();
  const insets = useSafeAreaInsets();

  const handleSynced = useCallback(() => {
    hapticFeedback.selection();
    dataSync.notify('refresh_finance');
    onConnectionSuccess?.();
  }, [onConnectionSuccess]);

  const setup = useByokSetup({ visible, isDark, onSynced: handleSynced });
  const inSyncScreen = setup.syncPhase !== 'idle';

  const handleConfirmResetAll = () => {
    Alert.alert(
      'Começar do zero',
      'Apaga Client ID, Client Secret e o backup cifrado armazenado no servidor.',
      [
        { text: 'Cancelar', style: 'cancel' },
        { text: 'Apagar e recomeçar', style: 'destructive', onPress: () => void setup.resetFromScratch() },
      ],
    );
  };

  const renderOptionsList = () => (
    <View style={[styles.optionsGroup, { borderTopColor: colors.hairline }]}>
      <View style={styles.actionList}>
        {setup.validated ? (
          <Pressable
            onPress={setup.changeKeys}
            accessibilityRole="button"
            style={({ pressed }) => [styles.actionRow, { borderBottomColor: colors.hairline, opacity: pressed ? 0.72 : 1 }]}
          >
            <View style={[styles.actionTile, { backgroundColor: colors.surfaceContainer }]}>
              <ProtoUiIcon name="vpn-key" size={18} color={colors.ink} />
            </View>
            <View style={styles.flexOne}>
              <Text style={[styles.actionTitle, { color: colors.ink }]}>Trocar chaves da Pluggy</Text>
              <Text style={[styles.actionSub, { color: colors.muted }]}>Informar outro Client ID ou Secret</Text>
            </View>
            <ProtoUiIcon name="chevron-right" size={18} color={colors.muted} />
          </Pressable>
        ) : null}

        <Pressable
          onPress={setup.showTutorial}
          accessibilityRole="button"
          style={({ pressed }) => [styles.actionRow, { borderBottomColor: colors.hairline, opacity: pressed ? 0.72 : 1 }]}
        >
          <View style={[styles.actionTile, { backgroundColor: colors.surfaceContainer }]}>
            <ProtoUiIcon name="help-outline" size={18} color={colors.ink} />
          </View>
          <View style={styles.flexOne}>
            <Text style={[styles.actionTitle, { color: colors.ink }]}>Ver tutorial novamente</Text>
            <Text style={[styles.actionSub, { color: colors.muted }]}>Como funciona a conexão segura</Text>
          </View>
          <ProtoUiIcon name="chevron-right" size={18} color={colors.muted} />
        </Pressable>

        <Pressable
          onPress={handleConfirmResetAll}
          accessibilityRole="button"
          style={({ pressed }) => [styles.actionRow, { borderBottomColor: colors.hairline, opacity: pressed ? 0.72 : 1 }]}
        >
          <View style={[styles.actionTile, { backgroundColor: colors.redBg }]}>
            <ProtoUiIcon name="delete-outline" size={18} color={colors.red} />
          </View>
          <View style={styles.flexOne}>
            <Text style={[styles.actionTitle, { color: colors.red }]}>Apagar chaves e recomeçar</Text>
            <Text style={[styles.actionSub, { color: colors.muted }]}>Remove as credenciais salvas neste aparelho</Text>
          </View>
          <ProtoUiIcon name="chevron-right" size={18} color={colors.muted} />
        </Pressable>
      </View>
    </View>
  );

  const renderFlow = () => {
    if (!setup.ready) return <ActivityIndicator size="small" color={colors.ink} style={{ marginVertical: 32 }} />;
    if (setup.syncPhase !== 'idle') {
      return (
        <ByokSyncProgress
          phase={setup.syncPhase}
          completedCount={setup.syncCompletedCount}
          banks={setup.syncedBanks}
          error={setup.error}
          connectionItemId={setup.connectionItemId}
          limitSuggestions={setup.limitSuggestions}
          onActivateSuggestion={async (s) => {
            await setup.activateLimitSuggestion(s);
            dataSync.notify('refresh_finance');
          }}
          onOpenCustomLimits={onOpenCustomLimits || onClose}
          onUpdateItemId={setup.updateConnectionItemId}
          onPasteItemId={setup.pasteConnectionItemId}
          onSyncWithItemId={setup.completeConnectSync}
          onRetrySync={() => void setup.openConnectWidget()}
          onBack={setup.resetSyncView}
          onFinish={onClose}
        />
      );
    }
    if (setup.step === 'tutorial') return <ByokTutorialCards onDone={setup.finishTutorial} />;

    return (
      <>
        {setup.shortcut ? <ByokShortcut setup={setup} /> : <ByokStepper setup={setup} />}
        {renderOptionsList()}
      </>
    );
  };

  return (
    <Modal visible={visible} animationType="slide" presentationStyle="fullScreen" statusBarTranslucent onRequestClose={onClose}>
      <View
        style={[
          styles.screen,
          {
            backgroundColor: colors.bg,
            paddingTop: resolveModalTopInset(insets.top, 8),
            paddingBottom: resolveModalBottomInset(insets.bottom),
          },
        ]}
      >
        <View style={[styles.ftop, getCenteredContentStyle(layout)]}>
          <PressableScale
            onPress={onClose}
            accessibilityRole="button"
            accessibilityLabel="Fechar"
          >
            <View
              style={[
                styles.closeCircle,
                {
                  borderColor: colors.hairline,
                  backgroundColor: colors.surfaceContainer,
                },
              ]}
            >
              <ProtoUiIcon name="close" size={20} color={colors.ink} />
            </View>
          </PressableScale>
          <Text style={[styles.contextLabel, { color: colors.muted }]}>
            {inSyncScreen
              ? 'Sincronizando via Pluggy'
              : setup.step === 'tutorial'
                ? 'Como funciona'
                : 'Open Finance · Pluggy'}
          </Text>
        </View>

        <KeyboardAvoidingView
          style={{ flex: 1 }}
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        >
          <ScrollView
            showsVerticalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
            keyboardDismissMode="on-drag"
            automaticallyAdjustKeyboardInsets
            contentContainerStyle={[
              styles.scrollContent,
              getCenteredContentStyle(layout),
              setup.step === 'tutorial' ? styles.tutorialScroll : styles.stepScroll,
            ]}
          >
            {renderFlow()}
          </ScrollView>
        </KeyboardAvoidingView>
      </View>

      <PluggyConnectWidgetModal
        visible={Boolean(setup.widgetSession?.connectToken)}
        connectToken={setup.widgetSession?.connectToken ?? ''}
        updateItemId={setup.widgetSession?.updateItemId}
        isDark={isDark}
        onSuccess={setup.handleWidgetSuccess}
        onError={setup.handleWidgetError}
        onClose={setup.closeConnectWidget}
        onFallbackExternal={setup.fallbackWidgetToExternal}
      />
    </Modal>
  );
};

const styles = StyleSheet.create({
  screen: { flex: 1, paddingHorizontal: 22 },
  flexOne: { flex: 1, minWidth: 0 },
  ftop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 },
  closeCircle: { width: 42, height: 42, borderRadius: 21, borderWidth: StyleSheet.hairlineWidth, alignItems: 'center', justifyContent: 'center' },
  contextLabel: { fontFamily: 'Inter_500Medium', fontSize: 13, fontWeight: '500' },
  scrollContent: { flexGrow: 1 },
  tutorialScroll: { paddingBottom: 18 },
  stepScroll: { paddingBottom: 72 },
  optionsGroup: { marginTop: 28, paddingTop: 10, borderTopWidth: StyleSheet.hairlineWidth },
  actionList: {},
  actionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    minHeight: 58,
    paddingVertical: 11,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  actionTile: { width: 38, height: 38, borderRadius: 19, alignItems: 'center', justifyContent: 'center' },
  actionTitle: { fontFamily: 'Inter_600SemiBold', fontSize: 14.5 },
  actionSub: { fontFamily: 'Inter_400Regular', fontSize: 12.5, marginTop: 1 },
});
