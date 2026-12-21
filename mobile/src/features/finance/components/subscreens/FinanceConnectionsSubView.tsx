import React, { useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { VitoGlassSurface } from '../../../../components/glass';
import { ProtoUiIcon } from '../../../../icons/ProtoUiIcons';
import { tabularNumbers, v5Radii } from '../../../../theme/tokens';
import { useTheme } from '../../../../context/ThemeContext';
import { hapticFeedback } from '../../../../theme/motion';
import { PressableScale } from '../../../../theme/vitoMotion';
import { getBankBrand } from '../../utils/bankBrands';
import { forceBankRefresh } from '../../services/financeSyncRunner';
import { dataSync } from '../../../../services/dataSync';
import type { FinanceAccount, FinanceConnection } from '../../types/finance';
import { formatAccountDisplayName, formatBRL, formatRelativeSync, maskBRL } from '../../utils/financeHelpers';
import { FinanceBankBadge } from '../shared/FinanceSemanticIcons';
import { MerchantBrandIcon } from '../shared/MerchantBrandIcon';
import { FinanceWebhookCard } from './FinanceWebhookCard';
import { subScreenStyles as styles } from './financeSubScreenStyles';

export interface ConnectionsSubViewProps {
  connections: FinanceConnection[];
  accounts: FinanceAccount[];
  isPrivacyHidden: boolean;
  onOpenPluggyModal: () => void;
  onOpenManualWallet?: () => void;
}

export const ConnectionsSubView: React.FC<ConnectionsSubViewProps> = ({
  connections,
  accounts,
  isPrivacyHidden,
  onOpenPluggyModal,
  onOpenManualWallet,
}) => {
  const { colors } = useTheme();
  const [refreshingConnId, setRefreshingConnId] = useState<string | null>(null);
  const [connFeedback, setConnFeedback] = useState<Record<string, string>>({});

  const manualAccounts = accounts.filter((a) => a.source === 'MANUAL');

  const handleForceRefresh = async (connId: string) => {
    setRefreshingConnId(connId);
    setConnFeedback((prev) => ({ ...prev, [connId]: '' }));
    try {
      const report = await forceBankRefresh(connId);
      dataSync.notify('refresh_finance');
      if (report.skippedByLock) {
        setConnFeedback((prev) => ({
          ...prev,
          [connId]: 'Já existe uma sincronização em andamento. Aguarde alguns segundos.',
        }));
        return;
      }
      const item = report.items[0];
      if (!item) {
        const msg =
          report.skipReason === 'missing_keys'
            ? 'Chaves da Pluggy não encontradas neste aparelho. Toque em "Conectar ou gerenciar instituições" para salvar suas chaves.'
            : report.skipReason === 'no_connections'
              ? 'Nenhuma conexão bancária retornada pelo servidor.'
              : report.skipReason === 'no_matching_item'
                ? 'Esta conexão não possui identificador Pluggy válido. Reconecte a instituição.'
                : 'Nenhuma conexão elegível encontrada para atualizar.';
        setConnFeedback((prev) => ({ ...prev, [connId]: msg }));
      } else if (!item.ok && item.error) {
        setConnFeedback((prev) => ({
          ...prev,
          [connId]: `Falha ao atualizar: ${item.error}`,
        }));
      } else if (item.needsReconnect) {
        setConnFeedback((prev) => ({
          ...prev,
          [connId]: 'Esta instituição precisa de reconexão para liberar novos dados.',
        }));
      } else if (item.cooldownBlocked) {
        setConnFeedback((prev) => ({
          ...prev,
          [connId]: 'A instituição permite uma nova atualização a cada 1h; seus dados mais recentes já foram carregados.',
        }));
      } else if (item.refreshFailed) {
        setConnFeedback((prev) => ({
          ...prev,
          [connId]: item.refreshError
            ? `Dados lidos do cache (${item.refreshError}).`
            : 'Não foi possível solicitar coleta nova ao banco agora; dados locais sincronizados.',
        }));
      } else if (item.pendingFollowUp || item.status === 'UPDATING') {
        setConnFeedback((prev) => ({
          ...prev,
          [connId]: 'Banco ainda processando. O Vito conclui a coleta em segundos.',
        }));
      } else {
        setConnFeedback((prev) => ({
          ...prev,
          [connId]:
            item.transactionsCount > 0
              ? `Sincronizado (${item.transactionsCount} lançamento${item.transactionsCount === 1 ? '' : 's'} lido${item.transactionsCount === 1 ? '' : 's'}).`
              : 'Sincronizado agora (sem novas movimentações).',
        }));
      }
    } catch {
      setConnFeedback((prev) => ({
        ...prev,
        [connId]: 'Não foi possível atualizar agora. Tente novamente em instantes.',
      }));
    } finally {
      setRefreshingConnId(null);
    }
  };

  return (
    <View>
      <VitoGlassSurface variant="card" borderRadius={18} style={localStyles.noticeCard}>
        <View style={[styles.chip, { backgroundColor: colors.greenBg }]}>
          <ProtoUiIcon name="verified-user" size={20} color={colors.acc} />
        </View>
        <Text style={[localStyles.noticeText, { color: colors.muted }]}>
          Seus dados ficam em modo somente leitura, com privacidade total. O Vito nunca movimenta dinheiro e você pode desconectar quando quiser.
        </Text>
      </VitoGlassSurface>

      <View style={styles.secHeader}>
        <Text style={[styles.secTitle, { color: colors.ink }]}>Instituições</Text>
        <VitoGlassSurface variant="chip" borderRadius={999} style={styles.countPill}>
          <Text style={[styles.countText, { color: colors.muted }]}>
            {connections.length} {connections.length === 1 ? 'conectada' : 'conectadas'}
          </Text>
        </VitoGlassSurface>
      </View>

      {connections.length === 0 ? (
        <VitoGlassSurface variant="card" borderRadius={v5Radii.card} style={styles.card2}>
          <Text style={[styles.emptyText, { color: colors.muted }]}>
            Nenhuma instituição conectada ainda via Open Finance.
          </Text>
        </VitoGlassSurface>
      ) : (
        connections.map((conn, idx) => {
          const isOk = conn.status === 'UPDATED';
          const isUpdating = conn.status === 'UPDATING' || refreshingConnId === conn.id;
          const brand = getBankBrand(conn.institution_name);
          const displayName = brand.name || conn.institution_name;
          const connAccounts = accounts.filter(
            (a) => a.connection_id === conn.id || (a.source !== 'MANUAL' && a.institution_name === conn.institution_name)
          );
          const bankFreshRef = [conn.last_sync_at, conn.last_bank_refresh_at, conn.pluggy_last_updated_at]
            .filter((iso): iso is string => Boolean(iso && !Number.isNaN(Date.parse(iso))))
            .sort((a, b) => Date.parse(b) - Date.parse(a))[0] || conn.last_sync_at;
          const feedback = connFeedback[conn.id];

          return (
            <VitoGlassSurface
              key={conn.id || `conn_${idx}`}
              variant="card"
              borderRadius={v5Radii.card}
              style={styles.card2}
            >
              <View style={localStyles.connTop}>
                <MerchantBrandIcon name={displayName} size={40} />
                <View style={styles.rowBody}>
                  <Text style={[styles.rowTitle, { color: colors.ink }]} numberOfLines={1}>
                    {displayName}
                  </Text>
                  <Text style={[styles.rowMeta, { color: colors.muted }]}>
                    {isUpdating
                      ? 'Atualizando dados no banco...'
                      : `Atualizado ${formatRelativeSync(bankFreshRef)}`}
                  </Text>
                </View>
                <View
                  style={[
                    localStyles.statusPill,
                    { backgroundColor: isOk || isUpdating ? colors.greenBg : colors.redBg },
                  ]}
                >
                  <View
                    style={[
                      localStyles.statusDot,
                      { backgroundColor: isUpdating ? colors.orange : isOk ? colors.acc : colors.red },
                    ]}
                  />
                  <Text
                    style={[
                      localStyles.statusText,
                      { color: isUpdating ? colors.orange : isOk ? colors.acc : colors.red },
                    ]}
                  >
                    {isUpdating ? 'Atualizando' : isOk ? 'Atualizado' : 'Reconectar'}
                  </Text>
                </View>
              </View>

              <View style={[localStyles.connActionsRow, { borderTopColor: colors.line }]}>
                <PressableScale
                  onPress={() => {
                    hapticFeedback.selection();
                    void handleForceRefresh(conn.id);
                  }}
                  disabled={refreshingConnId === conn.id}
                  accessibilityRole="button"
                >
                  <VitoGlassSurface variant="chip" borderRadius={999} style={localStyles.connRefreshBtn}>
                    {refreshingConnId === conn.id ? (
                      <ActivityIndicator size="small" color={colors.ink} />
                    ) : (
                      <ProtoUiIcon name="refresh" size={14} color={colors.ink} />
                    )}
                    <Text style={[localStyles.connRefreshText, { color: colors.ink }]}>
                      Atualizar banco agora
                    </Text>
                  </VitoGlassSurface>
                </PressableScale>
              </View>
              {!!feedback && (
                <Text style={[styles.rowMeta, { color: colors.muted, marginTop: 6 }]}>
                  {feedback}
                </Text>
              )}

              {connAccounts.length > 0 && (
                <View style={localStyles.connAccountsList}>
                  {connAccounts.map((acc, aIdx) => (
                    <View
                      key={acc.id || `ca_${aIdx}`}
                      style={[localStyles.connAccRow, { borderTopColor: colors.line }]}
                    >
                      <Text style={[styles.rowMeta, { color: colors.muted, flex: 1 }]} numberOfLines={1}>
                        {formatAccountDisplayName(acc.name)}
                      </Text>
                      <Text style={[styles.rowMeta, tabularNumbers, { color: colors.ink, fontWeight: '600' }]}>
                        {maskBRL(isPrivacyHidden, formatBRL(acc.balance))}
                      </Text>
                    </View>
                  ))}
                </View>
              )}
            </VitoGlassSurface>
          );
        })
      )}

      {connections.length > 0 && <FinanceWebhookCard />}

      {manualAccounts.length > 0 && (
        <>
          <View style={styles.secHeader}>
            <Text style={[styles.secTitle, { color: colors.ink }]}>Carteiras manuais & Benefícios</Text>
            <VitoGlassSurface variant="chip" borderRadius={999} style={styles.countPill}>
              <Text style={[styles.countText, { color: colors.muted }]}>{manualAccounts.length}</Text>
            </VitoGlassSurface>
          </View>
          <VitoGlassSurface variant="card" borderRadius={v5Radii.card} style={styles.card2Flush}>
            {manualAccounts.map((acc, idx) => (
              <View
                key={acc.id}
                style={[styles.txRow, idx > 0 && { borderTopWidth: 1, borderTopColor: colors.line }]}
              >
                <FinanceBankBadge institutionName={acc.brand_key || acc.name} size={36} />
                <View style={styles.rowBody}>
                  <Text style={[styles.rowTitle, { color: colors.ink }]} numberOfLines={1}>
                    {acc.name}
                  </Text>
                  <Text style={[styles.rowMeta, { color: colors.muted }]}>
                    {acc.account_subtype === 'MEAL_VOUCHER'
                      ? 'VR'
                      : acc.account_subtype === 'FOOD_VOUCHER'
                        ? 'VA'
                        : 'Dinheiro'}{' '}
                    · Manual
                  </Text>
                </View>
                <Text style={[styles.rowAmount, tabularNumbers, { color: colors.ink }]}>
                  {maskBRL(isPrivacyHidden, formatBRL(acc.balance))}
                </Text>
              </View>
            ))}
          </VitoGlassSurface>
        </>
      )}

      <PressableScale
        style={[styles.primaryPillBtn, { backgroundColor: colors.ink, marginTop: 18 }]}
        onPress={() => {
          hapticFeedback.light();
          onOpenPluggyModal();
        }}
        accessibilityRole="button"
      >
        <Text style={[styles.primaryPillBtnText, { color: colors.bg }]}>
          {connections.length > 0 ? 'Conectar ou gerenciar instituições' : 'Conectar primeira instituição'}
        </Text>
      </PressableScale>

      {onOpenManualWallet && (
        <PressableScale
          style={localStyles.outlineWrap}
          onPress={() => {
            hapticFeedback.light();
            onOpenManualWallet();
          }}
          accessibilityRole="button"
        >
          <VitoGlassSurface variant="pill" borderRadius={23} style={localStyles.outlinePillBtn}>
            <Text style={[localStyles.outlinePillBtnText, { color: colors.ink }]}>
              + Adicionar carteira (VR, VA ou Dinheiro)
            </Text>
          </VitoGlassSurface>
        </PressableScale>
      )}
    </View>
  );
};

const localStyles = StyleSheet.create({
  noticeCard: { flexDirection: 'row', alignItems: 'flex-start', gap: 12, padding: 14, marginTop: 10 },
  noticeText: { flex: 1, fontSize: 13.5, lineHeight: 19 },
  connTop: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  statusPill: { flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 10, paddingVertical: 4, borderRadius: 10 },
  statusDot: { width: 6, height: 6, borderRadius: 3 },
  statusText: { fontSize: 12, fontWeight: '600' },
  connAccountsList: { marginTop: 10 },
  connAccRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingTop: 8, marginTop: 8, borderTopWidth: 1 },
  connActionsRow: { marginTop: 10, paddingTop: 10, borderTopWidth: 1, flexDirection: 'row', alignItems: 'center' },
  connRefreshBtn: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 12, paddingVertical: 7 },
  connRefreshText: { fontFamily: 'Geist_500Medium', fontSize: 12.5 },
  outlineWrap: { marginTop: 10, width: '100%' },
  outlinePillBtn: { height: 46, alignItems: 'center', justifyContent: 'center', width: '100%' },
  outlinePillBtnText: { fontFamily: 'Geist_600SemiBold', fontSize: 14 },
});
