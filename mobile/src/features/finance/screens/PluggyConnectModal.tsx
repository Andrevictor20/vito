import React, { useState, useEffect, useCallback } from 'react';
import { ActivityIndicator, Alert, KeyboardAvoidingView, Modal, Platform, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { ProtoUiIcon } from '../../../icons/ProtoUiIcons';
import { BrandLogo } from '../../../icons/IconRegistry';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { PressableScale } from '../../../theme/vitoMotion';
import { useTheme } from '../../../context/ThemeContext';
import { getCenteredContentStyle, useResponsiveLayout } from '../../../utils/device/responsiveLayout';
import { hapticFeedback } from '../../../theme/motion';
import { api } from '../../../services/api';
import { dataSync } from '../../../services/dataSync';
import type { FinanceAccount, FinanceConnection } from '../types/finance';
import { cleanMerchantName } from '../utils/transactionHygiene';
import { useByokSetup } from '../hooks/useByokSetup';
import { authenticate } from '../services/pluggyService';
import { syncPluggyItem } from '../services/pluggySync';
import * as byokStore from '../services/byokStore';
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
 * Tela cheia `#s-fon` do fluxo BYOK Pluggy (Plano 26 v2.0):
 * tutorial → stepper com WebView de captura → progresso em 6 etapas → atalho pós-configuração.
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
  const [connections, setConnections] = useState<FinanceConnection[]>([]);
  const [accounts, setAccounts] = useState<FinanceAccount[]>([]);
  const [loading, setLoading] = useState(false);
  const [syncingId, setSyncingId] = useState<string | null>(null);

  const loadConnections = useCallback(async () => {
    setLoading(true);
    try {
      const [connRes, accRes] = await Promise.allSettled([
        api.finance.getConnections(),
        api.finance.getAccounts(),
      ]);
      setConnections(connRes.status === 'fulfilled' && Array.isArray(connRes.value) ? connRes.value : []);
      setAccounts(accRes.status === 'fulfilled' && Array.isArray(accRes.value) ? accRes.value : []);
    } catch {
      setConnections([]);
      setAccounts([]);
    } finally {
      setLoading(false);
    }
  }, []);

  const resolveDisplayBankName = useCallback(
    (item: FinanceConnection): string => {
      const simplify = (raw?: string | null): string => {
        const s = (raw ?? '').trim();
        if (!s || /^meu\s*pluggy$/i.test(s) || /^pluggy$/i.test(s)) return '';
        if (/nu\s+pagamentos|nubank/i.test(s)) return 'Nubank';
        if (/banco\s+inter|\binter\b/i.test(s)) return 'Inter';
        if (/ita[uú]/i.test(s)) return 'Itaú';
        if (/bradesco/i.test(s)) return 'Bradesco';
        if (/santander/i.test(s)) return 'Santander';
        if (/banco\s+do\s+brasil/i.test(s)) return 'Banco do Brasil';
        if (/caixa/i.test(s)) return 'Caixa';
        if (/c6\s*bank|\bc6\b/i.test(s)) return 'C6 Bank';
        return cleanMerchantName(s);
      };
      const direct = simplify(item.institution_name);
      if (direct) return direct;
      // Fallback: busca o nome real da instituição nas contas vinculadas à conexão MeuPluggy.
      const linkedNames = Array.from(
        new Set(
          accounts
            .filter((a) => a.connection_id === item.id)
            .map((a) => simplify(a.institution_name || a.name))
            .filter(Boolean)
        )
      );
      if (linkedNames.length > 0) return linkedNames.join(' · ');
      return 'Conta conectada';
    },
    [accounts]
  );

  useEffect(() => {
    if (visible) void loadConnections();
  }, [visible, loadConnections]);

  const handleSynced = useCallback(() => {
    hapticFeedback.selection();
    dataSync.notify('refresh_finance');
    void loadConnections();
    onConnectionSuccess?.();
  }, [loadConnections, onConnectionSuccess]);

  const setup = useByokSetup({ visible, isDark, onSynced: handleSynced });

  const handleSyncConnection = async (conn: FinanceConnection) => {
    setSyncingId(conn.id);
    hapticFeedback.light();
    try {
      const keys = await byokStore.getKeys();
      if (!keys) throw new Error('Chaves não configuradas. Refaça o cadastro das chaves da Pluggy.');
      const apiKey = await authenticate(keys.clientId, keys.clientSecret);
      const res = await syncPluggyItem(apiKey, conn.pluggy_item_id, undefined, {
        mode: 'manual',
        connectionId: conn.id,
        lastSyncAt: conn.last_sync_at,
        lastBankRefreshAt: conn.last_bank_refresh_at,
        onRefreshApiKey: () => authenticate(keys.clientId, keys.clientSecret),
      });
      dataSync.notify('refresh_finance');
      await loadConnections();
      if (res.needsReconnect) {
        Alert.alert(
          'Reconexão necessária',
          `O banco "${res.institutionName || conn.institution_name}" precisa de nova autorização no Pluggy Connect.`,
          [
            { text: 'Depois', style: 'cancel' },
            { text: 'Reconectar', onPress: () => void setup.openReconnectWidget(conn.pluggy_item_id) },
            { text: 'Abrir no navegador', onPress: () => void setup.openReconnectExternal(conn.pluggy_item_id) },
          ],
        );
        return;
      }
      Alert.alert(
        'Sincronização concluída',
        `${res.accountsCount} contas e ${res.transactionsCount} transações de "${res.institutionName || conn.institution_name}".`,
      );
    } catch (err) {
      Alert.alert('Erro na sincronização', err instanceof Error ? err.message : 'Falha ao sincronizar com a Pluggy.');
    } finally {
      setSyncingId(null);
    }
  };

  const handleDeleteConnection = (conn: FinanceConnection) => {
    Alert.alert('Desconectar banco', `Deseja remover a conexão com "${conn.institution_name}"?`, [
      { text: 'Cancelar', style: 'cancel' },
      {
        text: 'Desconectar',
        style: 'destructive',
        onPress: async () => {
          try {
            hapticFeedback.medium();
            await api.finance.deleteConnection(conn.id);
            dataSync.notify('refresh_finance');
            void loadConnections();
          } catch (err) {
            Alert.alert('Erro', err instanceof Error ? err.message : 'Falha ao desconectar.');
          }
        },
      },
    ]);
  };

  const inSyncScreen = setup.syncPhase !== 'idle';
  const contextLabel =
    setup.step === 'tutorial'
      ? 'Como funciona'
      : inSyncScreen
        ? setup.syncPhase === 'done'
          ? 'Conectar bancos'
          : 'Sincronizando'
        : 'Conectar seus bancos';

  const showConnectionsSection =
    setup.ready && setup.step !== 'tutorial' && !inSyncScreen && (setup.shortcut || connections.length > 0);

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
        {setup.shortcut ? (
          <ByokShortcut setup={setup} />
        ) : (
          <>
            <ByokStepper setup={setup} />
            {setup.validated && (
              <TouchableOpacity onPress={setup.changeKeys} style={styles.linkBtn} accessibilityRole="button">
                <Text style={[styles.linkBtnText, { color: colors.muted }]}>Trocar chaves</Text>
              </TouchableOpacity>
            )}
          </>
        )}
        <TouchableOpacity onPress={handleConfirmResetAll} style={styles.linkBtn} accessibilityRole="button">
          <Text style={[styles.linkBtnText, { color: colors.red }]}>Apagar chaves e dados de navegação</Text>
        </TouchableOpacity>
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
                  borderRadius: 21,
                  borderWidth: StyleSheet.hairlineWidth,
                  borderColor: colors.hairline,
                  backgroundColor: colors.bg,
                },
              ]}
            >
              <ProtoUiIcon name="close" size={20} color={colors.ink} />
            </View>
          </PressableScale>
          <Text style={[styles.contextLabel, { color: colors.muted }]}>{contextLabel}</Text>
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
            contentContainerStyle={[styles.scrollContent, getCenteredContentStyle(layout), { paddingBottom: 140 }]}
          >
          {renderFlow()}

          {showConnectionsSection && (
            <View style={styles.connSection}>
              <Text style={[styles.section, { color: colors.muted }]}>INSTITUIÇÕES CONECTADAS</Text>
              {loading ? (
                <ActivityIndicator size="small" color={colors.ink} style={{ marginTop: 12 }} />
              ) : connections.length === 0 ? (
                <Text style={[styles.empty, { color: colors.muted }]}>Nenhum banco conectado ainda.</Text>
              ) : (
                connections.map((item) => {
                  const ok = item.status === 'UPDATED';
                  const displayName = resolveDisplayBankName(item);
                  const knownBanks = ['Nubank', 'Itaú', 'Inter', 'Banco do Brasil', 'Bradesco', 'Santander', 'C6 Bank', 'Caixa'];
                  const logoName = knownBanks.find((b) => displayName.includes(b));
                  return (
                    <View
                      key={item.id}
                      style={[
                        styles.connCard,
                        {
                          borderRadius: 20,
                          borderWidth: StyleSheet.hairlineWidth,
                          borderColor: colors.hairline,
                          backgroundColor: colors.bg,
                        },
                      ]}
                    >
                      <View style={{ marginRight: 12 }}>
                        {logoName ? (
                          <BrandLogo group="bank" id={logoName} size={22} color={colors.ink} />
                        ) : (
                          <ProtoUiIcon name="account-balance" size={20} color={colors.ink} />
                        )}
                      </View>
                      <View style={{ flex: 1 }}>
                        <Text style={[styles.connName, { color: colors.ink }]}>
                          {displayName}
                        </Text>
                        <Text style={[styles.connStatus, { color: ok ? colors.acc : colors.red }]}>
                          {ok ? 'Sincronizado' : 'Atenção necessária'}
                        </Text>
                      </View>
                      {!ok && (
                        <PressableScale
                          onPress={() => void setup.openReconnectWidget(item.pluggy_item_id)}
                          style={[styles.reconnectBtn, { borderColor: colors.red }]}
                          accessibilityLabel="Reconectar banco"
                        >
                          <Text style={[styles.reconnectText, { color: colors.red }]}>Reconectar</Text>
                        </PressableScale>
                      )}
                      <PressableScale
                        onPress={() => handleSyncConnection(item)}
                        disabled={syncingId === item.id}
                        style={styles.iconBtn}
                        accessibilityLabel="Sincronizar banco"
                      >
                        {syncingId === item.id ? (
                          <ActivityIndicator size="small" color={colors.ink} />
                        ) : (
                          <ProtoUiIcon name="sync" size={22} color={colors.ink} />
                        )}
                      </PressableScale>
                      <PressableScale
                        onPress={() => handleDeleteConnection(item)}
                        style={styles.iconBtn}
                        accessibilityLabel="Desconectar banco"
                      >
                        <ProtoUiIcon name="delete-outline" size={22} color={colors.red} />
                      </PressableScale>
                    </View>
                  );
                })
              )}
            </View>
          )}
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
  ftop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 },
  closeCircle: { width: 42, height: 42, alignItems: 'center', justifyContent: 'center' },
  contextLabel: { fontSize: 12.5, fontWeight: '500' },
  scrollContent: { flexGrow: 1, paddingBottom: 28 },
  linkBtn: { minHeight: 40, justifyContent: 'center', alignItems: 'center', marginTop: 4 },
  linkBtnText: { fontSize: 14, fontWeight: '600' },
  connSection: { marginTop: 22 },
  section: { fontSize: 11.5, fontWeight: '600', letterSpacing: 0.7, marginBottom: 10 },
  empty: { fontSize: 13 },
  connCard: { flexDirection: 'row', alignItems: 'center', padding: 14, marginBottom: 8 },
  connName: { fontSize: 14.5, fontWeight: '600' },
  connStatus: { fontSize: 12, fontWeight: '600', marginTop: 2 },
  reconnectBtn: { paddingHorizontal: 10, paddingVertical: 6, borderRadius: 10, borderWidth: StyleSheet.hairlineWidth, marginRight: 4 },
  reconnectText: { fontSize: 12, fontWeight: '700' },
  iconBtn: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
});
