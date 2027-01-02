import React, { useMemo } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { VitoEmptyState, VitoMorphLoading, VitoSplitButton } from '../../../../components/ui';
import { useTheme } from '../../../../context/ThemeContext';
import { ProtoUiIcon } from '../../../../icons/ProtoUiIcons';
import type { FinanceAccount, FinanceConnection } from '../../types/finance';
import {
  isGenericPluggyName,
  normalizeInstitutionName,
  resolveConnectionInstitutionName,
} from '../../utils/bankBrands';
import { formatRelativeSync, newestConnectionSyncIso } from '../../utils/financeProtoFormat';
import { FinanceBankBadge } from '../shared/FinanceSemanticIcons';
import { FinancePluggyBanner, FinanceStatusPill } from './FinanceProtoPrimitives';

export interface LensBankRowItem {
  id: string;
  pluggyItemId?: string;
  institutionName: string;
  statusLabel: 'Conectado' | 'Sincronizando' | 'Falha no login' | 'Revisar';
  syncLabel: string;
  consentLabel: string;
  foundSummary: string;
  errorMessage?: string;
  tone: 'green' | 'amber' | 'red';
}

export interface FinanceBanksTabProps {
  connections: FinanceConnection[];
  accounts: FinanceAccount[];
  syncLabel: string;
  isSyncing: boolean;
  onRefresh: () => void;
  onSelectBank: (bank: LensBankRowItem) => void;
  onRemoveBank: (bank: LensBankRowItem) => void;
  onConnectBank: () => void;
  onOpenSplitMenu: () => void;
}

export const FinanceBanksTab: React.FC<FinanceBanksTabProps> = ({
  connections,
  accounts,
  syncLabel,
  isSyncing,
  onRefresh,
  onSelectBank,
  onRemoveBank,
  onConnectBank,
  onOpenSplitMenu,
}) => {
  const { colors } = useTheme();

  const bankRows = useMemo<LensBankRowItem[]>(() => {
    const accountsByConnId = new Map<string, FinanceAccount[]>();
    const accountsByNormInst = new Map<string, FinanceAccount[]>();
    for (const acc of accounts) {
      if (acc.connection_id) {
        const bucket = accountsByConnId.get(acc.connection_id) || [];
        bucket.push(acc);
        accountsByConnId.set(acc.connection_id, bucket);
      }
      const normKey = normalizeInstitutionName(acc.institution_name || acc.name) || 'Banco conectado';
      const instBucket = accountsByNormInst.get(normKey) || [];
      instBucket.push(acc);
      accountsByNormInst.set(normKey, instBucket);
    }

    const summarizeAccounts = (matching: FinanceAccount[]): string => {
      if (matching.length === 0) return 'Conta sincronizada';
      const checkingCount = matching.filter((a) => a.account_type !== 'CREDIT').length;
      const cardCount = matching.filter((a) => a.account_type === 'CREDIT').length;
      const parts: string[] = [];
      if (checkingCount > 0) parts.push(checkingCount === 1 ? 'Conta' : `${checkingCount} contas`);
      if (cardCount > 0) parts.push(cardCount === 1 ? 'cartão' : `${cardCount} cartões`);
      return parts.join(' e ') || `${matching.length} conta(s)`;
    };

    if (connections.length > 0) {
      const matchedAccountIds = new Set<string>();
      for (const conn of connections) {
        const byId = accountsByConnId.get(conn.id) || [];
        if (byId.length > 0) {
          byId.forEach((a) => matchedAccountIds.add(a.id));
        } else if (!isGenericPluggyName(conn.institution_name)) {
          const normConn = normalizeInstitutionName(conn.institution_name);
          const byInst = accountsByNormInst.get(normConn) || [];
          byInst.forEach((a) => matchedAccountIds.add(a.id));
        }
      }
      const unmatchedAccounts = accounts.filter((a) => !matchedAccountIds.has(a.id));

      return connections.map((conn) => {
        const direct = accountsByConnId.get(conn.id) || [];
        const normConn = normalizeInstitutionName(conn.institution_name);
        const byInst = !isGenericPluggyName(conn.institution_name)
          ? accountsByNormInst.get(normConn) || []
          : [];
        const matching = direct.length > 0
          ? direct
          : byInst.length > 0
            ? byInst
            : isGenericPluggyName(conn.institution_name)
              ? unmatchedAccounts
              : [];

        const name = resolveConnectionInstitutionName(conn.institution_name, matching);
        const isLoginError = conn.status === 'LOGIN_ERROR';
        const isUpdating = conn.status === 'UPDATING';
        const needsReview = conn.status === 'OUTDATED' || conn.status === 'WAITING_USER_INPUT';
        const statusLabel: LensBankRowItem['statusLabel'] = isLoginError
          ? 'Falha no login'
          : needsReview
            ? 'Revisar'
            : isUpdating
              ? 'Sincronizando'
              : 'Conectado';
        const tone: LensBankRowItem['tone'] = isLoginError
          ? 'red'
          : needsReview || isUpdating
            ? 'amber'
            : 'green';
        const consent = conn.consent_expires_at
          ? `Válido até ${new Date(conn.consent_expires_at).toLocaleDateString('pt-BR', { month: 'short', year: 'numeric' })}`
          : 'Ativo via Pluggy Passport';
        const lastSync = formatRelativeSync(newestConnectionSyncIso(conn));
        return {
          id: conn.id,
          pluggyItemId: conn.pluggy_item_id,
          institutionName: name,
          statusLabel,
          syncLabel: isLoginError
            ? conn.last_error_message || 'Falha no login · reconecte no Passport'
            : needsReview
              ? `Requer atenção · ${lastSync}`
              : isUpdating
                ? 'Sincronizando no banco...'
                : `Sincronizado ${lastSync}`,
          consentLabel: consent,
          foundSummary: summarizeAccounts(matching),
          errorMessage: conn.last_error_message,
          tone,
        };
      });
    }

    return [];
  }, [connections, accounts]);

  return (
    <View style={styles.section}>
      {isSyncing ? (
        <View style={styles.syncWrap}>
          <VitoMorphLoading size={34} label="Sincronizando bancos..." />
        </View>
      ) : null}

      {bankRows.length > 0 ? (
        <FinancePluggyBanner syncText={syncLabel} isSyncing={isSyncing} onSync={onRefresh} />
      ) : null}

      {bankRows.length === 0 ? (
        <VitoEmptyState
          title="Nenhum banco conectado ainda"
          subtitle="Conecte sua conta bancária em modo somente leitura para o Vito acompanhar saldos, faturas e gastos automaticamente."
          actionLabel="Conectar banco"
          onAction={onConnectBank}
        />
      ) : (
        <View>
          {bankRows.map((bank) => (
            <View
              key={bank.id}
              style={[
                styles.row,
                { borderBottomColor: colors.hairline },
              ]}
            >
              <Pressable
                onPress={() => onSelectBank(bank)}
                accessibilityRole="button"
                style={({ pressed }) => [styles.rowMain, { opacity: pressed ? 0.72 : 1 }]}
              >
                <FinanceBankBadge institutionName={bank.institutionName} size={42} rounded />
                <View style={styles.flexOne}>
                  <Text style={[styles.rowTitle, { color: colors.ink }]} numberOfLines={1}>
                    {bank.institutionName}
                  </Text>
                  <Text style={[styles.rowSub, { color: colors.muted }]} numberOfLines={1}>
                    {`${bank.syncLabel} · ${bank.foundSummary}`}
                  </Text>
                </View>
                <FinanceStatusPill label={bank.statusLabel} tone={bank.tone} />
              </Pressable>
              <Pressable
                onPress={() => onRemoveBank(bank)}
                hitSlop={6}
                accessibilityRole="button"
                accessibilityLabel={`Remover ${bank.institutionName}`}
                style={({ pressed }) => [styles.removeBtn, { opacity: pressed ? 0.6 : 1 }]}
              >
                <ProtoUiIcon name="delete-outline" size={19} color={colors.red} />
              </Pressable>
            </View>
          ))}
        </View>
      )}

      {bankRows.length > 0 ? (
        <View style={styles.splitWrap}>
          <VitoSplitButton
            label="+ Conectar outro banco"
            onPress={onConnectBank}
            onPressMenu={onOpenSplitMenu}
          />
        </View>
      ) : null}
    </View>
  );
};

const styles = StyleSheet.create({
  section: { gap: 12 },
  flexOne: { flex: 1, minWidth: 0 },
  syncWrap: { paddingVertical: 8, alignItems: 'center' },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    minHeight: 62,
    paddingVertical: 11,
    paddingHorizontal: 2,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  rowMain: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    minWidth: 0,
  },
  tile: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
  rowTitle: { fontFamily: 'Inter_600SemiBold', fontSize: 16, fontWeight: '600' },
  rowSub: { fontFamily: 'Inter_400Regular', fontSize: 13.5, lineHeight: 19, marginTop: 1 },
  removeBtn: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
  splitWrap: { marginTop: 6 },
});
