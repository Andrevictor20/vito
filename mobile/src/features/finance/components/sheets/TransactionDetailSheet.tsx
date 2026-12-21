import React, { useState } from 'react';
import {
  ActivityIndicator,
  Modal,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as ImagePicker from 'expo-image-picker';
import { ProtoUiIcon } from '../../../../icons/ProtoUiIcons';
import { useTheme } from '../../../../context/ThemeContext';
import { tabularNumbers } from '../../../../theme/tokens';
import { dataSync } from '../../../../services/dataSync';
import { api } from '../../../../services/api';
import { formatBRL, formatShortTxDate, maskBRL } from '../../utils/financeHelpers';
import { cleanMerchantName } from '../../utils/transactionHygiene';
import type { FinanceTag, FinanceTransaction } from '../../types/finance';

interface TransactionDetailSheetProps {
  visible: boolean;
  transaction: FinanceTransaction | null;
  isPrivacyHidden: boolean;
  onClose: () => void;
  onOpenSplit: (tx: FinanceTransaction) => void;
  onOpenReimbursement: (tx: FinanceTransaction) => void;
  onAskVito: (prompt: string) => void;
}

export const TransactionDetailSheet: React.FC<TransactionDetailSheetProps> = ({
  visible,
  transaction,
  isPrivacyHidden,
  onClose,
  onOpenSplit,
  onOpenReimbursement,
  onAskVito,
}) => {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const [saving, setSaving] = useState(false);
  const [categoryDraft, setCategoryDraft] = useState('');
  const [editingCat, setEditingCat] = useState(false);
  const [allTags, setAllTags] = useState<FinanceTag[]>([]);
  const [txTagIds, setTxTagIds] = useState<string[]>([]);
  const [newTagDraft, setNewTagDraft] = useState('');
  const [receiptFeedback, setReceiptFeedback] = useState('');

  React.useEffect(() => {
    if (!visible || !transaction) return;
    void Promise.allSettled([api.finance.listTags(), api.finance.getTransactionTags(transaction.id)]).then(
      ([allRes, txRes]) => {
        if (allRes.status === 'fulfilled') setAllTags(allRes.value);
        if (txRes.status === 'fulfilled') setTxTagIds(txRes.value.map((t) => t.id || '').filter(Boolean));
      },
    );
  }, [visible, transaction]);

  if (!visible || !transaction) return null;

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

  const handleSaveCategory = async () => {
    const clean = categoryDraft.trim();
    if (!clean) return;
    setSaving(true);
    try {
      await api.finance.patchTransaction(transaction.id, { category: clean, apply_to_merchant: true });
      dataSync.notify('refresh_finance');
      setEditingCat(false);
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <TouchableOpacity style={styles.backdrop} activeOpacity={1} onPress={onClose}>
        <TouchableOpacity
          activeOpacity={1}
          style={[
            styles.sheet,
            { backgroundColor: colors.bg, borderColor: colors.hairline, paddingBottom: Math.max(20, insets.bottom + 12) },
          ]}
        >
          <View style={styles.head}>
            <View style={{ flex: 1 }}>
              <Text style={[styles.title, { color: colors.ink }]} numberOfLines={2}>
                {title}
              </Text>
              <Text style={[styles.sub, { color: colors.muted }]}>
                {formatShortTxDate(transaction.occurred_at)} · {transaction.category || 'Outros'}
              </Text>
            </View>
            <Text style={[styles.amount, tabularNumbers, { color: isDebit ? colors.ink : colors.acc }]}>
              {isPrivacyHidden ? maskBRL(true, '') : `${isDebit ? '−' : '+'}${formatBRL(transaction.amount)}`}
            </Text>
          </View>

          {typeof transaction.net_amount === 'number' && transaction.reimbursed_amount ? (
            <View style={[styles.infoPill, { backgroundColor: colors.greenBg }]}>
              <Text style={[styles.infoText, { color: colors.acc }]}>
                Líq. {maskBRL(isPrivacyHidden, formatBRL(transaction.net_amount))} após reembolso de{' '}
                {maskBRL(isPrivacyHidden, formatBRL(transaction.reimbursed_amount))}
              </Text>
            </View>
          ) : null}

          <View style={[styles.rowCard, { backgroundColor: colors.surf, borderColor: colors.hairline }]}>
            <View style={{ flex: 1 }}>
              <Text style={[styles.rowTitle, { color: colors.ink }]}>Ignorar nos cálculos</Text>
              <Text style={[styles.rowMeta, { color: colors.muted }]}>
                Exclui de gastos, saldo livre diário e limites (ex.: Pix próprio)
              </Text>
            </View>
            {saving ? (
              <ActivityIndicator size="small" color={colors.ink} />
            ) : (
              <Switch value={excluded} onValueChange={(v) => void handleToggleExclude(v)} />
            )}
          </View>

          {editingCat ? (
            <View style={styles.catEditRow}>
              <TextInput
                value={categoryDraft}
                onChangeText={setCategoryDraft}
                placeholder="Nova categoria (ex.: Mercado)"
                placeholderTextColor={colors.muted}
                style={[styles.input, { color: colors.ink, borderColor: colors.hairline, backgroundColor: colors.surf }]}
              />
              <TouchableOpacity
                style={[styles.miniBtn, { backgroundColor: colors.ink }]}
                onPress={() => void handleSaveCategory()}
              >
                <Text style={[styles.miniBtnText, { color: colors.bg }]}>Salvar</Text>
              </TouchableOpacity>
            </View>
          ) : (
            <TouchableOpacity
              style={[styles.actionBtn, { borderColor: colors.hairline }]}
              onPress={() => {
                setCategoryDraft(transaction.category || '');
                setEditingCat(true);
              }}
            >
              <ProtoUiIcon name="label" size={18} color={colors.ink} />
              <Text style={[styles.actionText, { color: colors.ink }]}>Alterar categoria</Text>
            </TouchableOpacity>
          )}

          {isDebit && (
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
          )}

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
          {!!receiptFeedback && (
            <Text style={[styles.rowMeta, { color: colors.muted }]}>{receiptFeedback}</Text>
          )}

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
          {allTags.length > 0 && (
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
                    <Text style={{ fontSize: 12, fontWeight: '600', color: active ? colors.bg : colors.ink }}>
                      #{tg.name}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>
          )}

          <TouchableOpacity
            style={[styles.askBtn, { backgroundColor: colors.ink }]}
            onPress={() => {
              onClose();
              onAskVito(`Analise este lançamento: "${title}" (${formatBRL(transaction.amount)}).`);
            }}
          >
            <ProtoUiIcon name="auto-awesome" size={16} color={colors.bg} />
            <Text style={[styles.askBtnText, { color: colors.bg }]}>Perguntar ao Vito</Text>
          </TouchableOpacity>
        </TouchableOpacity>
      </TouchableOpacity>
    </Modal>
  );
};

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.45)', justifyContent: 'flex-end' },
  sheet: { borderTopLeftRadius: 24, borderTopRightRadius: 24, borderTopWidth: 1, padding: 20, gap: 12 },
  head: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', gap: 12 },
  title: { fontSize: 18, fontWeight: '700' },
  sub: { fontSize: 13, marginTop: 3 },
  amount: { fontSize: 18, fontWeight: '700' },
  infoPill: { borderRadius: 12, paddingHorizontal: 12, paddingVertical: 8 },
  infoText: { fontSize: 12.5, fontWeight: '600' },
  rowCard: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14, borderRadius: 16, borderWidth: 1 },
  rowTitle: { fontSize: 14.5, fontWeight: '600' },
  rowMeta: { fontSize: 12, marginTop: 2 },
  catEditRow: { flexDirection: 'row', gap: 8, alignItems: 'center' },
  input: { flex: 1, height: 42, borderRadius: 12, borderWidth: 1, paddingHorizontal: 12, fontSize: 14 },
  miniBtn: { height: 42, paddingHorizontal: 16, borderRadius: 12, justifyContent: 'center' },
  miniBtnText: { fontSize: 13.5, fontWeight: '700' },
  actionBtn: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 12, borderRadius: 14, borderWidth: 1 },
  actionText: { fontSize: 14, fontWeight: '600' },
  dualRow: { flexDirection: 'row', gap: 10 },
  dualBtn: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, paddingVertical: 12, borderRadius: 14, borderWidth: 1 },
  dualBtnText: { fontSize: 13, fontWeight: '600' },
  askBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, height: 44, borderRadius: 22, marginTop: 4 },
  askBtnText: { fontSize: 14, fontWeight: '700' },
});
