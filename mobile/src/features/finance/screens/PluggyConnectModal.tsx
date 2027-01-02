import React, { useCallback, useState } from 'react';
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
import { PassportMcpConnectCard } from '../components/byok/PassportMcpConnectCard';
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
    dataSync.notify('refresh_events');
    onConnectionSuccess?.();
  }, [onConnectionSuccess]);

  const setup = useByokSetup({ visible, isDark, onSynced: handleSynced });
  const inSyncScreen = setup.syncPhase !== 'idle';
  const [showManualKeys, setShowManualKeys] = useState(false);
  const manualVisible = showManualKeys || setup.shortcut;

  const handleConfirmResetAll = () => {
    Alert.alert(
      'Desconectar Pluggy e remover bancos',
      'Apaga Client ID, Client Secret, backup cifrado e todos os bancos e lançamentos sincronizados do Open Finance.',
      [
        { text: 'Cancelar', style: 'cancel' },
        {
          text: 'Desconectar tudo',
          style: 'destructive',
          onPress: async () => {
            await setup.resetFromScratch();
            dataSync.notify('refresh_finance');
            dataSync.notify('refresh_events');
          },
        },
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
            <Text style={[styles.actionTitle, { color: colors.red }]}>Desconectar Pluggy e remover bancos</Text>
            <Text style={[styles.actionSub, { color: colors.muted }]}>Remove credenciais, bancos e dados sincronizados</Text>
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
          partialWarning={setup.partialWarning}
          limitSuggestions={setup.limitSuggestions}
          onActivateSuggestion={async (s) => {
            await setup.activateLimitSuggestion(s);
            dataSync.notify('refresh_finance');
          }}
          onOpenCustomLimits={onOpenCustomLimits || onClose}
          onOpenPassport={() => void setup.openPassportExternal()}
          onBack={setup.resetSyncView}
          onFinish={onClose}
        />
      );
    }
    if (setup.step === 'tutorial') return <ByokTutorialCards onDone={setup.finishTutorial} />;

    return (
      <>
        <PassportMcpConnectCard visible={visible} onSynced={handleSynced} />

        {!manualVisible ? (
          <Pressable
            onPress={() => setShowManualKeys(true)}
            accessibilityRole="button"
            style={({ pressed }) => [
              styles.manualToggle,
              { borderColor: colors.hairline, backgroundColor: colors.surfaceContainerLow, opacity: pressed ? 0.72 : 1 },
            ]}
          >
            <View style={[styles.actionTile, { backgroundColor: colors.surfaceContainer }]}>
              <ProtoUiIcon name="vpn-key" size={18} color={colors.ink} />
            </View>
            <View style={styles.flexOne}>
              <Text style={[styles.actionTitle, { color: colors.ink }]}>Configurar manualmente (chaves da API)</Text>
              <Text style={[styles.actionSub, { color: colors.muted }]}>Usar Client ID, Client Secret e Item ID</Text>
            </View>
            <ProtoUiIcon name="chevron-right" size={18} color={colors.muted} />
          </Pressable>
        ) : (
          <View style={{ marginTop: 18 }}>
            {!setup.shortcut ? (
              <Pressable onPress={() => setShowManualKeys(false)} hitSlop={8} style={{ marginBottom: 8 }}>
                <Text style={[styles.actionSub, { color: colors.muted }]}>Ocultar configuração manual</Text>
              </Pressable>
            ) : null}
            {setup.shortcut ? <ByokShortcut setup={setup} /> : <ByokStepper setup={setup} />}
          </View>
        )}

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
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        >
          <ScrollView
            showsVerticalScrollIndicator={false}
            keyboardShouldPersistTaps="always"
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
  manualToggle: {
    marginTop: 14,
    padding: 14,
    borderRadius: 18,
    borderWidth: StyleSheet.hairlineWidth,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
});
