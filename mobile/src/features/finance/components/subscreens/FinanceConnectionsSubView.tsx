import React, { useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { ProtoUiIcon } from '../../../../icons/ProtoUiIcons';
import { tokens, tabularNumbers } from '../../../../theme/tokens';
import { useTheme } from '../../../../context/ThemeContext';
import { getBankBrand } from '../../utils/bankBrands';
import { forceBankRefresh } from '../../services/financeSyncRunner';
import { dataSync } from '../../../../services/dataSync';
import type { FinanceAccount, FinanceConnection } from '../../types/finance';
import { formatBRL, formatRelativeSync, maskBRL } from '../../utils/financeHelpers';
import { FinanceBankBadge } from '../shared/FinanceSemanticIcons';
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
      const item = report.items[0];
      if (item?.cooldownBlocked) {
        setConnFeedback((prev) => ({
          ...prev,
          [connId]: 'Pluggy permite nova busca no banco a cada 1h; dados mais recentes já foram lidos.',
        }));
      } else if (item?.pendingFollowUp || item?.status === 'UPDATING') {
        setConnFeedback((prev) => ({
          ...prev,
          [connId]: 'Banco ainda processando. O Vito conclui a coleta em segundos.',
        }));
      } else {
        setConnFeedback((prev) => ({ ...prev, [connId]: 'Atualizado agora.' }));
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
      <View style={[localStyles.noticeCard, { backgroundColor: colors.surf, borderColor: colors.hairline }]}>
        <View style={[styles.chip, { backgroundColor: colors.greenBg }]}>
          <ProtoUiIcon name="verified-user" size={20} color={colors.acc} />
        </View>
        <Text style={[localStyles.noticeText, { color: colors.muted }]}>
          Seus dados ficam em modo leitura no seu servidor privado. O Vito nunca movimenta dinheiro e você pode revogar quando quiser.
        </Text>
      </View>

      <View style={styles.secHeader}>
        <Text style={[styles.secTitle, { color: colors.ink }]}>Instituições</Text>
        <View style={[styles.countPill, { backgroundColor: colors.surf }]}>
          <Text style={[styles.countText, { color: colors.muted }]}>
            {connections.length} conectadas
          </Text>
        </View>
      </View>

      {connections.length === 0 ? (
        <View style={[styles.card2, { backgroundColor: colors.surf, borderColor: colors.hairline }]}>
          <Text style={[styles.emptyText, { color: colors.muted }]}>
            Nenhuma instituição conectada ainda via Open Finance.
          </Text>
        </View>
      ) : (
        connections.map((conn, idx) => {
          const isOk = conn.status === 'UPDATED';
          const isUpdating = conn.status === 'UPDATING' || refreshingConnId === conn.id;
          const brand = getBankBrand(conn.institution_name);
          const connAccounts = accounts.filter(
            (a) => a.connection_id === conn.id || (a.source !== 'MANUAL' && a.institution_name === conn.institution_name)
          );
          const bankFreshRef = conn.pluggy_last_updated_at || conn.last_bank_refresh_at || conn.last_sync_at;
          const feedback = connFeedback[conn.id];

          return (
            <View
              key={conn.id || `conn_${idx}`}
              style={[styles.card2, { backgroundColor: colors.surf, borderColor: colors.hairline }]}
            >
              <View style={localStyles.connTop}>
                <FinanceBankBadge institutionName={conn.institution_name} size={40} />
                <View style={styles.rowBody}>
                  <Text style={[styles.rowTitle, { color: colors.ink }]}>
                    {conn.institution_name || brand.name}
                  </Text>
                  <Text style={[styles.rowMeta, { color: colors.muted }]}>
                    {isUpdating
                      ? 'Atualizando dados no banco...'
                      : `Banco atualizado ${formatRelativeSync(bankFreshRef)}`}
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
                <TouchableOpacity
                  style={[localStyles.connRefreshBtn, { borderColor: colors.hairline }]}
                  onPress={() => void handleForceRefresh(conn.id)}
                  disabled={refreshingConnId === conn.id}
                  activeOpacity={0.75}
                >
                  {refreshingConnId === conn.id ? (
                    <ActivityIndicator size="small" color={colors.ink} />
                  ) : (
                    <ProtoUiIcon name="refresh" size={14} color={colors.ink} />
                  )}
                  <Text style={[localStyles.connRefreshText, { color: colors.ink }]}>
                    Atualizar banco agora
                  </Text>
                </TouchableOpacity>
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
                        {acc.name}
                      </Text>
                      <Text style={[styles.rowMeta, tabularNumbers, { color: colors.ink, fontWeight: '600' }]}>
                        {maskBRL(isPrivacyHidden, formatBRL(acc.balance))}
                      </Text>
                    </View>
                  ))}
                </View>
              )}
            </View>
          );
        })
      )}

      {connections.length > 0 && <FinanceWebhookCard />}

      {manualAccounts.length > 0 && (
        <>
          <View style={styles.secHeader}>
            <Text style={[styles.secTitle, { color: colors.ink }]}>Carteiras manuais & Benefícios</Text>
            <View style={[styles.countPill, { backgroundColor: colors.surf }]}>
              <Text style={[styles.countText, { color: colors.muted }]}>{manualAccounts.length}</Text>
            </View>
          </View>
          <View style={[styles.card2Flush, { backgroundColor: colors.surf, borderColor: colors.hairline }]}>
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
          </View>
        </>
      )}

      <TouchableOpacity
        style={[styles.primaryPillBtn, { backgroundColor: colors.ink, marginTop: 18 }]}
        onPress={onOpenPluggyModal}
        activeOpacity={0.82}
      >
        <Text style={[styles.primaryPillBtnText, { color: colors.bg }]}>
          {connections.length > 0 ? 'Conectar ou gerenciar instituições' : 'Conectar primeira instituição'}
        </Text>
      </TouchableOpacity>

      {onOpenManualWallet && (
        <TouchableOpacity
          style={[localStyles.outlinePillBtn, { borderColor: colors.ink, marginTop: 10 }]}
          onPress={onOpenManualWallet}
          activeOpacity={0.82}
        >
          <Text style={[localStyles.outlinePillBtnText, { color: colors.ink }]}>
            + Adicionar carteira (VR, VA ou Dinheiro)
          </Text>
        </TouchableOpacity>
      )}
    </View>
  );
};

const localStyles = StyleSheet.create({
  noticeCard: { flexDirection: 'row', alignItems: 'flex-start', gap: 12, borderWidth: 1, borderRadius: 18, padding: 14, marginTop: 10 },
  noticeText: { flex: 1, fontSize: 13.5, lineHeight: 19 },
  connTop: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  statusPill: { flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 10, paddingVertical: 4, borderRadius: 10 },
  statusDot: { width: 6, height: 6, borderRadius: 3 },
  statusText: { fontSize: 12, fontWeight: '600' },
  connAccountsList: { marginTop: 10 },
  connAccRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingTop: 8, marginTop: 8, borderTopWidth: 1 },
  connActionsRow: { marginTop: 10, paddingTop: 10, borderTopWidth: 1, flexDirection: 'row', alignItems: 'center' },
  connRefreshBtn: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 12, paddingVertical: 7, borderRadius: 999, borderWidth: 1 },
  connRefreshText: { fontSize: 12, fontWeight: '600' },
  outlinePillBtn: { height: 42, borderRadius: 21, borderWidth: 1.5, alignItems: 'center', justifyContent: 'center' },
  outlinePillBtnText: { fontSize: 14, fontWeight: '600' },
});
