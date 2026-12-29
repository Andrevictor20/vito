import React, { useState } from 'react';
import {
  ActivityIndicator,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import { VitoSheet } from '../../../../components/ui/VitoSheet';
import { VitoSwitch } from '../../../../components/ui/VitoSwitch';
import { ProtoUiIcon } from '../../../../icons/ProtoUiIcons';
import { useTheme } from '../../../../context/ThemeContext';
import { tabularNumbers, v5Radii } from '../../../../theme/tokens';
import { dataSync } from '../../../../services/dataSync';
import { api } from '../../../../services/api';
import { formatBRL, formatShortTxDate, maskBRL } from '../../utils/financeHelpers';
import { cleanMerchantName, translateCategoryPtBr } from '../../utils/transactionHygiene';
import { fmtSignedMoney } from '../../utils/financeProtoFormat';
import { FinanceSheetKV } from '../lens/FinanceProtoPrimitives';
import type { FinanceTag, FinanceTransaction } from '../../types/finance';

const DEBIT_CATEGORIES = [
  'Mercado',
  'Transferências',
  'Pagamento de fatura',
  'Internet e celular',
  'Assinaturas',
  'Transporte',
  'Lazer',
  'Outros',
] as const;

const CREDIT_CATEGORIES = ['Salário', 'Transferências', 'Outros'] as const;

interface TransactionDetailSheetProps {
  visible: boolean;
  transaction: FinanceTransaction | null;
  accountLabel?: string;
  syncLabel?: string;
  isPrivacyHidden: boolean;
  onClose: () => void;
  onOpenSplit: (tx: FinanceTransaction) => void;
  onOpenReimbursement: (tx: FinanceTransaction) => void;
  onAskVito: (prompt: string) => void;
}

export const TransactionDetailSheet: React.FC<TransactionDetailSheetProps> = ({
  visible,
  transaction,
  accountLabel,
  syncLabel = 'recente',
  isPrivacyHidden,
  onClose,
  onOpenSplit,
  onOpenReimbursement,
  onAskVito,
}) => {
  const { colors } = useTheme();
  const [saving, setSaving] = useState(false);
  const [activeCat, setActiveCat] = useState('');
  const [moreOpen, setMoreOpen] = useState(false);
  const [allTags, setAllTags] = useState<FinanceTag[]>([]);
  const [txTagIds, setTxTagIds] = useState<string[]>([]);
  const [newTagDraft, setNewTagDraft] = useState('');
  const [receiptFeedback, setReceiptFeedback] = useState('');

  React.useEffect(() => {
    if (!visible || !transaction) return;
    setActiveCat(translateCategoryPtBr(transaction.category) || 'Outros');
    setMoreOpen(false);
    void Promise.allSettled([api.finance.listTags(), api.finance.getTransactionTags(transaction.id)]).then(
      ([allRes, txRes]) => {
        if (allRes.status === 'fulfilled') setAllTags(allRes.value);
        if (txRes.status === 'fulfilled') setTxTagIds(txRes.value.map((t) => t.id || '').filter(Boolean));
      },
    );
  }, [visible, transaction]);

  if (!transaction) return null;

  const toggleTag = async (tagId: string) => {
    const next = txTagIds.includes(tagId) ? txTagIds.filter((id) => id !== tagId) : [...txTagIds, tagId];
    setTxTagIds(next);
    await api.finance.setTransactionTags(transaction.id, next).catch(() => {});
  };

  const handleQuickCreateTag = async () => {
    const name = newTagDraft.trim().replace(/^#/, '');
    if (!name) return;
    const created = await api.finance.upsertTag({ name, is_active: true }).catch(() => null);
    if (created?.id) {
      setAllTags((prev) => [...prev, created]);
      await toggleTag(created.id);
      setNewTagDraft('');
    }
  };

  const handleAttachReceipt = async () => {
    setReceiptFeedback('');
    const perm = await ImagePicker.requestMediaLibraryPermissionsAsync().catch(() => null);
    if (perm && !perm.granted) {
      setReceiptFeedback('Permissão de galeria necessária.');
      return;
    }
    const picked = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      base64: true,
      quality: 0.7,
    });
    if (picked.canceled || !picked.assets?.[0]?.base64) return;
    const asset = picked.assets[0];
    setSaving(true);
    try {
      await api.finance.uploadTransactionReceipt(transaction.id, {
        mime_type: asset.mimeType || 'image/jpeg',
        data_base64: asset.base64 || '',
      });
      setReceiptFeedback('Comprovante anexado à pasta IRPF.');
      dataSync.notify('refresh_finance');
    } catch {
      setReceiptFeedback('Erro ao enviar comprovante (máx. 5 MB).');
    } finally {
      setSaving(false);
    }
  };

  const isDebit = transaction.amount < 0 || transaction.transaction_type === 'DEBIT';
  const title = cleanMerchantName(transaction.clean_merchant_name || transaction.description || 'Lançamento');
  const excluded = Boolean(transaction.exclude_from_totals);

  const handleToggleExclude = async (val: boolean) => {
    setSaving(true);
    try {
      await api.finance.patchTransaction(transaction.id, { exclude_from_totals: val });
      dataSync.notify('refresh_finance');
      onClose();
    } finally {
      setSaving(false);
    }
  };

  const handlePickCategory = async (cat: string) => {
    if (cat === activeCat || saving) return;
    setActiveCat(cat);
    setSaving(true);
    try {
      await api.finance.patchTransaction(transaction.id, { category: cat, apply_to_merchant: true });
      dataSync.notify('refresh_finance');
    } finally {
      setSaving(false);
    }
  };

  const catOptions = isDebit ? DEBIT_CATEGORIES : CREDIT_CATEGORIES;
  const resolvedAccount = accountLabel || 'Conta conectada · via Pluggy';
  const signedAmount = isDebit ? -Math.abs(transaction.amount) : Math.abs(transaction.amount);

  return (
    <VitoSheet
      visible={visible}
      onClose={onClose}
      title={title}
      subtitle={`${resolvedAccount} · via Pluggy`}
    >
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.content}>
        <View style={styles.heroPlain}>
          <Text style={[styles.heroLabel, { color: colors.muted }]}>
            {`${isDebit ? 'Saída' : 'Entrada'} · ${formatShortTxDate(transaction.occurred_at)}`}
          </Text>
          <Text style={[styles.amount, tabularNumbers, { color: isDebit ? colors.ink : colors.acc }]}>
            {fmtSignedMoney(signedAmount, isPrivacyHidden)}
          </Text>
        </View>

        <View>
          <FinanceSheetKV isFirst label="Conta ou cartão" value={resolvedAccount} />
          <FinanceSheetKV label="Origem" value={`Pluggy · sincronizado ${syncLabel}`} />
        </View>

        {typeof transaction.net_amount === 'number' && transaction.reimbursed_amount ? (
          <View style={[styles.infoPill, { backgroundColor: colors.greenBg }]}>
            <Text style={[styles.infoText, { color: colors.acc }]}>
              Líq. {maskBRL(isPrivacyHidden, formatBRL(transaction.net_amount))} após reembolso de{' '}
              {maskBRL(isPrivacyHidden, formatBRL(transaction.reimbursed_amount))}
            </Text>
          </View>
        ) : null}

        <Text style={[styles.sectionTitle, { color: colors.muted }]}>Categoria no Vito</Text>
        <Text style={[styles.catHelper, { color: colors.muted }]}>
          A categoria é organização do Vito e alimenta recap e orçamento. Valor e data são do banco e não mudam.
        </Text>
        <View style={styles.catChipsWrap}>
          {catOptions.map((cat) => {
            const on = activeCat === cat;
            return (
              <TouchableOpacity
                key={cat}
                disabled={saving}
                onPress={() => void handlePickCategory(cat)}
                style={[
                  styles.catChip,
                  on
                    ? { backgroundColor: colors.primary, borderColor: 'transparent' }
                    : { backgroundColor: 'transparent', borderColor: colors.line },
                ]}
              >
                <Text style={[styles.catChipText, { color: on ? colors.onPrimary : colors.muted }]}>
                  {cat}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>

        <TouchableOpacity
          style={[styles.askBtn, { backgroundColor: colors.surfaceContainerHigh }]}
          onPress={() => {
            onClose();
            onAskVito(`Explica esse lançamento: ${title} de ${fmtSignedMoney(signedAmount, false)}`);
          }}
        >
          <ProtoUiIcon name="auto-awesome" size={18} color={colors.ink} />
          <Text style={[styles.askBtnText, { color: colors.ink }]}>Perguntar ao Vito</Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={styles.moreToggle}
          onPress={() => setMoreOpen((v) => !v)}
          accessibilityRole="button"
        >
          <Text style={[styles.moreToggleText, { color: colors.muted }]}>
            {moreOpen ? 'Ocultar opções avançadas' : 'Dividir, reembolso ou IRPF'}
          </Text>
          <ProtoUiIcon name={moreOpen ? 'expand-less' : 'chevron-right'} size={18} color={colors.muted} />
        </TouchableOpacity>

        {moreOpen ? (
          <View style={styles.moreBox}>
            <View style={[styles.rowCard, { backgroundColor: colors.surf, borderColor: colors.hairline }]}>
              <View style={{ flex: 1 }}>
                <Text style={[styles.rowTitle, { color: colors.ink }]}>Ignorar nos cálculos</Text>
                <Text style={[styles.rowMeta, { color: colors.muted }]}>
                  Exclui de gastos, saldo livre e limites (ex.: Pix próprio)
                </Text>
              </View>
              {saving ? (
                <ActivityIndicator size="small" color={colors.ink} />
              ) : (
                <VitoSwitch value={excluded} onValueChange={(v) => void handleToggleExclude(v)} />
              )}
            </View>

            {isDebit ? (
              <View style={styles.dualRow}>
                <TouchableOpacity
                  style={[styles.dualBtn, { backgroundColor: colors.surf, borderColor: colors.hairline }]}
                  onPress={() => {
                    onClose();
                    onOpenSplit(transaction);
                  }}
                >
                  <ProtoUiIcon name="call-split" size={18} color={colors.ink} />
                  <Text style={[styles.dualBtnText, { color: colors.ink }]}>Dividir categoria</Text>
                </TouchableOpacity>

                <TouchableOpacity
                  style={[styles.dualBtn, { backgroundColor: colors.surf, borderColor: colors.hairline }]}
                  onPress={() => {
                    onClose();
                    onOpenReimbursement(transaction);
                  }}
                >
                  <ProtoUiIcon name="replay" size={18} color={colors.ink} />
                  <Text style={[styles.dualBtnText, { color: colors.ink }]}>Vincular reembolso</Text>
                </TouchableOpacity>
              </View>
            ) : null}

            <View style={[styles.rowCard, { backgroundColor: colors.surf, borderColor: colors.hairline }]}>
              <View style={{ flex: 1 }}>
                <Text style={[styles.rowTitle, { color: colors.ink }]}>Dedutível no IRPF</Text>
                <Text style={[styles.rowMeta, { color: colors.muted }]}>
                  Inclui na pasta de Saúde / Educação do IRPF
                </Text>
              </View>
              <Switch
                value={Boolean(transaction.tax_deductible_category)}
                onValueChange={(v) => {
                  setSaving(true);
                  void api.finance
                    .patchTransaction(transaction.id, { tax_deductible_category: v ? 'HEALTH' : '' })
                    .then(() => {
                      dataSync.notify('refresh_finance');
                      onClose();
                    })
                    .finally(() => setSaving(false));
                }}
              />
            </View>

            <TouchableOpacity
              style={[styles.actionBtn, { borderColor: colors.hairline }]}
              onPress={() => void handleAttachReceipt()}
              disabled={saving}
            >
              <ProtoUiIcon name="receipt-long" size={18} color={colors.ink} />
              <Text style={[styles.actionText, { color: colors.ink }]}>Anexar comprovante (IRPF)</Text>
            </TouchableOpacity>
            {!!receiptFeedback ? (
              <Text style={[styles.rowMeta, { color: colors.muted }]}>{receiptFeedback}</Text>
            ) : null}

            <View style={styles.catEditRow}>
              <TextInput
                value={newTagDraft}
                onChangeText={setNewTagDraft}
                placeholder="Nova tag (ex.: #viagem)"
                placeholderTextColor={colors.muted}
                style={[styles.input, { color: colors.ink, borderColor: colors.hairline, backgroundColor: colors.surf }]}
              />
              <TouchableOpacity style={[styles.miniBtn, { backgroundColor: colors.surf, borderWidth: 1, borderColor: colors.hairline }]} onPress={() => void handleQuickCreateTag()}>
                <Text style={[styles.miniBtnText, { color: colors.ink }]}>+ Tag</Text>
              </TouchableOpacity>
            </View>
            {allTags.length > 0 ? (
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
                {allTags.map((tg) => {
                  const tid = tg.id || '';
                  const active = txTagIds.includes(tid);
                  return (
                    <TouchableOpacity
                      key={tid || tg.name}
                      style={{
                        paddingHorizontal: 10,
                        paddingVertical: 5,
                        borderRadius: 999,
                        backgroundColor: active ? colors.ink : colors.surf,
                        borderWidth: 1,
                        borderColor: colors.hairline,
                      }}
                      onPress={() => tid && void toggleTag(tid)}
                    >
                      <Text style={{ fontFamily: 'Inter_600SemiBold', fontSize: 12, fontWeight: '600', color: active ? colors.bg : colors.ink }}>
                        #{tg.name}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
            ) : null}
          </View>
        ) : null}
      </ScrollView>
    </VitoSheet>
  );
};

const styles = StyleSheet.create({
  content: { gap: 12, paddingBottom: 14 },
  heroPlain: { gap: 2 },
  heroLabel: { fontFamily: 'Inter_500Medium', fontSize: 14, fontWeight: '500' },
  amount: { fontFamily: 'Inter_500Medium', fontSize: 40, lineHeight: 44, fontWeight: '500', letterSpacing: -1.1 },
  sectionTitle: { fontFamily: 'Inter_600SemiBold', fontSize: 13.5, fontWeight: '600', marginTop: 4 },
  catHelper: { fontFamily: 'Inter_500Medium', fontSize: 13, lineHeight: 19 },
  catChipsWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 7 },
  catChip: {
    minHeight: 44,
    paddingHorizontal: 12,
    borderRadius: v5Radii.pill,
    borderWidth: 1,
    justifyContent: 'center',
  },
  catChipText: { fontFamily: 'Inter_600SemiBold', fontSize: 14, fontWeight: '600' },
  infoPill: { borderRadius: 12, paddingHorizontal: 12, paddingVertical: 8 },
  infoText: { fontFamily: 'Inter_600SemiBold', fontSize: 12.5, fontWeight: '600' },
  rowCard: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14, borderRadius: 16, borderWidth: 1 },
  rowTitle: { fontFamily: 'Inter_600SemiBold', fontSize: 14.5, fontWeight: '600' },
  rowMeta: { fontFamily: 'Inter_400Regular', fontSize: 12, marginTop: 2 },
  catEditRow: { flexDirection: 'row', gap: 8, alignItems: 'center' },
  input: { flex: 1, height: 42, borderRadius: 12, borderWidth: 1, paddingHorizontal: 12, fontFamily: 'Inter_400Regular', fontSize: 14 },
  miniBtn: { height: 42, paddingHorizontal: 16, borderRadius: 12, justifyContent: 'center' },
  miniBtnText: { fontFamily: 'Inter_700Bold', fontSize: 13.5, fontWeight: '700' },
  actionBtn: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 12, borderRadius: 14, borderWidth: 1 },
  actionText: { fontFamily: 'Inter_600SemiBold', fontSize: 14, fontWeight: '600' },
  dualRow: { flexDirection: 'row', gap: 10 },
  dualBtn: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, paddingVertical: 12, borderRadius: 14, borderWidth: 1 },
  dualBtnText: { fontFamily: 'Inter_600SemiBold', fontSize: 13, fontWeight: '600' },
  askBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, minHeight: 52, borderRadius: v5Radii.pill, marginTop: 4 },
  askBtnText: { fontFamily: 'Inter_600SemiBold', fontSize: 15, fontWeight: '600' },
  moreToggle: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 8, marginTop: 2 },
  moreToggleText: { fontFamily: 'Inter_500Medium', fontSize: 13.5, fontWeight: '500' },
  moreBox: { gap: 10 },
});
