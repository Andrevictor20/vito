import React, { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { VitoSheet } from '../../../../components/ui/VitoSheet';
import { useTheme } from '../../../../context/ThemeContext';
import { ProtoUiIcon } from '../../../../icons/ProtoUiIcons';
import { tabularNumbers, v5Radii } from '../../../../theme/tokens';
import {
  fmtMoneyInt,
  fmtMoneyNum,
  formatPctWidth,
  goalArrivalEstimate,
} from '../../utils/financeProtoFormat';
import type { LensBankRowItem } from '../lens/FinanceBanksTab';
import type { LensGoalRowItem } from '../lens/FinanceGoalsTab';
import {
  FinanceOriginNote,
  FinanceSheetKV,
  FinanceSlider,
} from '../lens/FinanceProtoPrimitives';
import { FinanceBankBadge } from '../shared/FinanceSemanticIcons';

export const FinanceGoalDetailSheet: React.FC<{
  visible: boolean;
  goal: LensGoalRowItem | null;
  onClose: () => void;
  onSaveContribution: (goalId: string, monthlyContribution: number) => void;
  onAskVitoTrack: (goalTitle: string) => void;
}> = ({ visible, goal, onClose, onSaveContribution, onAskVitoTrack }) => {
  const { colors } = useTheme();
  const [contribution, setContribution] = useState(200);

  useEffect(() => {
    if (!visible || !goal) return;
    setContribution(Math.max(50, Math.round(goal.monthlyContribution || 200)));
  }, [visible, goal]);

  if (!goal) return null;
  const pct = goal.target > 0 ? Math.min(100, (goal.current / goal.target) * 100) : 0;
  const remaining = Math.max(0, goal.target - goal.current);
  const arrival = goalArrivalEstimate(goal.current, goal.target, contribution);
  const maxSlider = Math.max(1000, Math.ceil((Math.max(contribution * 1.5, goal.target * 0.25)) / 50) * 50);

  return (
    <VitoSheet
      visible={visible}
      onClose={onClose}
      title={goal.title}
      subtitle="Meta sua no Vito · saldo via Pluggy"
    >
      <View style={styles.container}>
        <View style={styles.statsRow}>
          <View style={styles.statCol}>
            <Text style={[styles.statLabel, { color: colors.muted }]}>Já guardado</Text>
            <Text style={[styles.statValue, tabularNumbers, { color: colors.ink }]}>
              {fmtMoneyNum(goal.current)}
            </Text>
          </View>
          <View style={styles.statCol}>
            <Text style={[styles.statLabel, { color: colors.muted }]}>Faltam</Text>
            <Text style={[styles.statValue, tabularNumbers, { color: colors.ink }]}>
              {fmtMoneyNum(remaining)}
            </Text>
          </View>
        </View>

        <View style={[styles.pbar, { backgroundColor: colors.surfaceContainerHighest }]}>
          <View style={[styles.pbarFill, { width: formatPctWidth(pct), backgroundColor: colors.acc }]} />
        </View>

        <View style={styles.rangeHead}>
          <Text style={[styles.rangeLabel, { color: colors.muted }]}>Guardar por mês nesta meta</Text>
          <Text style={[styles.rangeVal, tabularNumbers, { color: colors.ink }]}>{fmtMoneyInt(contribution)}</Text>
        </View>

        <FinanceSlider
          value={contribution}
          min={50}
          max={maxSlider}
          step={50}
          onChange={setContribution}
          accessibilityLabel={`Quanto guardar por mês em ${goal.title}, em reais`}
        />

        <View>
          <FinanceSheetKV
            isFirst
            label="Chegada prevista"
            value={
              Number.isFinite(arrival.months)
                ? `${arrival.label} · ${arrival.months} ${arrival.months === 1 ? 'mês' : 'meses'}`
                : arrival.label
            }
          />
          <FinanceSheetKV label="Objetivo" value={fmtMoneyNum(goal.target)} />
        </View>

        <View style={styles.actions}>
          <Pressable
            onPress={() => {
              onSaveContribution(goal.id, contribution);
              onClose();
            }}
            accessibilityRole="button"
            style={[styles.btnDark, { backgroundColor: colors.ink }]}
          >
            <Text style={[styles.btnDarkText, { color: colors.bg }]}>Salvar aporte</Text>
          </Pressable>
          <Pressable
            onPress={() => {
              onClose();
              onAskVitoTrack(goal.title);
            }}
            accessibilityRole="button"
            style={[styles.btnSoft, { backgroundColor: colors.surfaceContainerHigh }]}
          >
            <ProtoUiIcon name="auto-awesome" size={18} color={colors.ink} />
            <Text style={[styles.btnSoftText, { color: colors.ink }]}>Vito acompanhar esta meta</Text>
          </Pressable>
        </View>
      </View>
    </VitoSheet>
  );
};

export const FinanceNewGoalSheet: React.FC<{
  visible: boolean;
  onClose: () => void;
  onCreate: (payload: { title: string; target: number; monthlyContribution: number }) => Promise<void> | void;
}> = ({ visible, onClose, onCreate }) => {
  const { colors } = useTheme();
  const [title, setTitle] = useState('');
  const [targetText, setTargetText] = useState('');
  const [monthlyText, setMonthlyText] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!visible) return;
    setTitle('');
    setTargetText('');
    setMonthlyText('');
    setSaving(false);
  }, [visible]);

  const parseBrl = (raw: string) => parseFloat(raw.replace(/\./g, '').replace(',', '.'));

  const handleSubmit = async () => {
    const cleanTitle = title.trim();
    const target = parseBrl(targetText);
    const monthly = parseBrl(monthlyText);
    if (!cleanTitle || !Number.isFinite(target) || target <= 0 || !Number.isFinite(monthly) || monthly <= 0) return;
    setSaving(true);
    try {
      await onCreate({ title: cleanTitle, target, monthlyContribution: monthly });
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <VitoSheet
      visible={visible}
      onClose={onClose}
      title="Nova meta"
      subtitle="O Vito acompanha o ritmo e avisa se atrasar"
    >
      <View style={styles.container}>
        <View style={styles.field}>
          <Text style={[styles.label, { color: colors.muted }]}>Nome da meta</Text>
          <TextInput
            value={title}
            onChangeText={setTitle}
            placeholder="Ex.: Viagem de fim de ano"
            placeholderTextColor={colors.muted}
            style={[styles.input, { color: colors.ink, borderColor: colors.line, backgroundColor: colors.surfaceContainerLow }]}
          />
        </View>
        <View style={styles.field}>
          <Text style={[styles.label, { color: colors.muted }]}>Objetivo (R$)</Text>
          <TextInput
            value={targetText}
            onChangeText={setTargetText}
            keyboardType="decimal-pad"
            placeholder="Ex.: 3.500"
            placeholderTextColor={colors.muted}
            style={[styles.input, tabularNumbers, { color: colors.ink, borderColor: colors.line, backgroundColor: colors.surfaceContainerLow }]}
          />
        </View>
        <View style={styles.field}>
          <Text style={[styles.label, { color: colors.muted }]}>Guardar por mês (R$)</Text>
          <TextInput
            value={monthlyText}
            onChangeText={setMonthlyText}
            keyboardType="decimal-pad"
            placeholder="Ex.: 350"
            placeholderTextColor={colors.muted}
            style={[styles.input, tabularNumbers, { color: colors.ink, borderColor: colors.line, backgroundColor: colors.surfaceContainerLow }]}
          />
        </View>

        <Pressable
          disabled={saving}
          onPress={() => void handleSubmit()}
          accessibilityRole="button"
          style={[styles.btnDark, { backgroundColor: colors.ink, opacity: saving ? 0.6 : 1, marginTop: 4 }]}
        >
          <Text style={[styles.btnDarkText, { color: colors.bg }]}>Criar meta</Text>
        </Pressable>
      </View>
    </VitoSheet>
  );
};

export const FinanceBankDetailSheet: React.FC<{
  visible: boolean;
  bank: LensBankRowItem | null;
  onClose: () => void;
  onSyncNow: () => void;
  onViewCards: () => void;
  onRemoveBank?: (bank: LensBankRowItem) => void;
}> = ({ visible, bank, onClose, onSyncNow, onViewCards, onRemoveBank }) => {
  const { colors } = useTheme();
  if (!bank) return null;

  return (
    <VitoSheet
      visible={visible}
      onClose={onClose}
      title={bank.institutionName}
      subtitle="Conexão via Pluggy Passport · Open Finance"
    >
      <View style={styles.container}>
        <View style={styles.bankHero}>
          <FinanceBankBadge institutionName={bank.institutionName} size={44} rounded />
          <View style={styles.bankHeroMeta}>
            <Text style={[styles.bankHeroName, { color: colors.ink }]} numberOfLines={1}>
              {bank.institutionName}
            </Text>
            <Text style={[styles.bankHeroSub, { color: colors.muted }]} numberOfLines={1}>
              {bank.foundSummary}
            </Text>
          </View>
        </View>
        <View>
          <FinanceSheetKV isFirst label="Conexão" value="Pluggy Passport" />
          <FinanceSheetKV
            label="Estado"
            value={bank.statusLabel}
            valueColor={bank.tone === 'red' ? colors.red : bank.tone === 'amber' ? colors.fin : colors.acc}
          />
          <FinanceSheetKV label="Consentimento" value={bank.consentLabel} />
          <FinanceSheetKV label="Última sincronização" value={bank.syncLabel.replace('Sincronizado ', '')} />
          <FinanceSheetKV label="Encontrado na conta" value={bank.foundSummary} />
        </View>

        {bank.errorMessage ? (
          <FinanceOriginNote tone="warn" title="Atenção:" text={bank.errorMessage} />
        ) : (
          <FinanceOriginNote
            text="Com seu consentimento no Pluggy Passport, o Vito lê saldo, cartões e lançamentos sem nunca movimentar dinheiro."
          />
        )}

        <View style={styles.actions}>
          <Pressable
            onPress={() => {
              onClose();
              onSyncNow();
            }}
            accessibilityRole="button"
            style={[styles.btnDark, { backgroundColor: colors.ink }]}
          >
            <Text style={[styles.btnDarkText, { color: colors.bg }]}>Sincronizar agora</Text>
          </Pressable>
          <Pressable
            onPress={() => {
              onClose();
              onViewCards();
            }}
            accessibilityRole="button"
            style={[styles.btnSoft, { backgroundColor: colors.surfaceContainerHigh }]}
          >
            <Text style={[styles.btnSoftText, { color: colors.ink }]}>Ver cartões deste banco</Text>
          </Pressable>
          {onRemoveBank ? (
            <Pressable
              onPress={() => {
                onClose();
                onRemoveBank(bank);
              }}
              accessibilityRole="button"
              style={[styles.btnSoft, { backgroundColor: colors.redBg }]}
            >
              <ProtoUiIcon name="delete-outline" size={18} color={colors.red} />
              <Text style={[styles.btnSoftText, { color: colors.red }]}>Remover este banco</Text>
            </Pressable>
          ) : null}
        </View>
      </View>
    </VitoSheet>
  );
};

export const FinancePluggyInfoSheet: React.FC<{
  visible: boolean;
  onClose: () => void;
  onConnectBank: () => void;
}> = ({ visible, onClose, onConnectBank }) => {
  const { colors } = useTheme();
  return (
    <VitoSheet
      visible={visible}
      onClose={onClose}
      title="Como funciona o Pluggy"
      subtitle="Open Finance, com seu consentimento"
    >
      <View style={styles.container}>
        <View>
          <FinanceSheetKV isFirst label="O que o Vito lê" value="Saldo, cartões e lançamentos" />
          <FinanceSheetKV label="O que o Vito nunca faz" value="Movimentar ou alterar dados" />
          <FinanceSheetKV label="Consentimento" value="Você concede e revoga no banco" />
        </View>

        <FinanceOriginNote
          text="Por isso não existe editar cartão nem lançamento aqui: o dado é do banco, via Pluggy. Orçamento, metas e categorias são a camada do Vito — essas você ajusta."
        />

        <Pressable
          onPress={() => {
            onClose();
            onConnectBank();
          }}
          accessibilityRole="button"
          style={[styles.btnDark, { backgroundColor: colors.ink, marginTop: 4 }]}
        >
          <Text style={[styles.btnDarkText, { color: colors.bg }]}>Conectar outro banco</Text>
        </Pressable>
      </View>
    </VitoSheet>
  );
};

export const FinanceBankSplitMenuSheet: React.FC<{
  visible: boolean;
  hasConnections?: boolean;
  onClose: () => void;
  onViewCards: () => void;
  onSyncNow: () => void;
  onOpenCalendarSync?: () => void;
  onOpenPluggyInfo: () => void;
  onRemoveAllBanks?: () => void;
}> = ({
  visible,
  hasConnections = false,
  onClose,
  onViewCards,
  onSyncNow,
  onOpenCalendarSync,
  onOpenPluggyInfo,
  onRemoveAllBanks,
}) => {
  const { colors } = useTheme();
  const options: Array<{ title: string; sub: string; destructive?: boolean; onPress: () => void }> = [
    {
      title: 'Sincronizar agora',
      sub: 'Atualizar saldo, fatura e lançamentos',
      onPress: onSyncNow,
    },
    ...(onOpenCalendarSync
      ? [
          {
            title: 'Finanças na Agenda do Vito',
            sub: 'Fechamento, vencimento e melhor dia de compra',
            onPress: onOpenCalendarSync,
          },
        ]
      : []),
    {
      title: 'Ver cartões e assinaturas',
      sub: 'O que já chegou via Pluggy Passport',
      onPress: onViewCards,
    },
    {
      title: 'Como funciona o Pluggy Passport',
      sub: 'Consentimento e somente leitura',
      onPress: onOpenPluggyInfo,
    },
    ...(hasConnections && onRemoveAllBanks
      ? [
          {
            title: 'Remover todos os bancos',
            sub: 'Desconecta Pluggy e apaga todos os dados importados',
            destructive: true,
            onPress: onRemoveAllBanks,
          },
        ]
      : []),
  ];

  return (
    <VitoSheet visible={visible} onClose={onClose} title="Mais opções de bancos">
      <View style={styles.menuList}>
        {options.map((opt, idx) => (
          <Pressable
            key={opt.title}
            onPress={() => {
              onClose();
              opt.onPress();
            }}
            accessibilityRole="button"
            style={({ pressed }) => [
              styles.menuRow,
              idx > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.hairline },
              { opacity: pressed ? 0.72 : 1 },
            ]}
          >
            <View style={{ flex: 1 }}>
              <Text style={[styles.menuTitle, { color: opt.destructive ? colors.red : colors.ink }]}>
                {opt.title}
              </Text>
              <Text style={[styles.menuSub, { color: colors.muted }]}>{opt.sub}</Text>
            </View>
            <ProtoUiIcon name="chevron-right" size={18} color={opt.destructive ? colors.red : colors.muted} />
          </Pressable>
        ))}
      </View>
    </VitoSheet>
  );
};

const styles = StyleSheet.create({
  container: { gap: 12, paddingBottom: 16 },
  statsRow: { flexDirection: 'row', gap: 18 },
  statCol: { flex: 1 },
  statLabel: { fontFamily: 'Inter_500Medium', fontSize: 13, fontWeight: '500' },
  statValue: { fontFamily: 'Inter_600SemiBold', fontSize: 17, fontWeight: '600', marginTop: 2 },
  pbar: { height: 6, borderRadius: 999, overflow: 'hidden' },
  pbarFill: { height: 6, borderRadius: 999 },
  rangeHead: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', gap: 12, marginTop: 4 },
  rangeLabel: { flex: 1, fontFamily: 'Inter_500Medium', fontSize: 14, fontWeight: '500' },
  rangeVal: { fontFamily: 'Inter_600SemiBold', fontSize: 18, fontWeight: '600' },
  field: { gap: 6 },
  label: { fontFamily: 'Inter_500Medium', fontSize: 13, fontWeight: '500' },
  input: {
    minHeight: 48,
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 14,
    fontFamily: 'Inter_400Regular',
    fontSize: 15,
  },
  actions: { gap: 10, marginTop: 4 },
  btnDark: { minHeight: 52, borderRadius: v5Radii.pill, alignItems: 'center', justifyContent: 'center' },
  btnDarkText: { fontFamily: 'Inter_600SemiBold', fontSize: 15, fontWeight: '600' },
  btnSoft: {
    minHeight: 50,
    borderRadius: v5Radii.pill,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  btnSoftText: { fontFamily: 'Inter_600SemiBold', fontSize: 15, fontWeight: '600' },
  menuList: { paddingBottom: 14 },
  menuRow: { flexDirection: 'row', alignItems: 'center', paddingVertical: 14, gap: 12 },
  menuTitle: { fontFamily: 'Inter_600SemiBold', fontSize: 15.5, fontWeight: '600' },
  menuSub: { fontFamily: 'Inter_400Regular', fontSize: 13, marginTop: 2 },
  bankHero: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingBottom: 6 },
  bankHeroMeta: { flex: 1, minWidth: 0 },
  bankHeroName: { fontFamily: 'Inter_600SemiBold', fontSize: 17, fontWeight: '600' },
  bankHeroSub: { fontFamily: 'Inter_400Regular', fontSize: 13.5, marginTop: 2 },
});
