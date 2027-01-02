import React, { useState } from 'react';
import { StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { useTheme } from '../../../context/ThemeContext';
import { getSoftShadow } from '../../../theme/surfaces';
import { VitoSplitButton } from '../../../components/ui';
import { BrandLogo } from '../../../icons/IconRegistry';
import { ProtoUiIcon, type ProtoUiIconName } from '../../../icons/ProtoUiIcons';
import { tokens } from '../../../theme/tokens';
import type { FeedItem } from '../types/feed';
import type { FeedDraftRow } from '../utils/feedAggregationHelpers';

export interface DecisionActionOverrides {
  subject?: string;
  body?: string;
  amount?: string;
  due?: string;
  mode?: 'execute' | 'draft' | 'copy';
}

const WORKER_LABELS: Record<string, string> = {
  reminder_worker: 'Lembrete',
  finance_trigger: 'Finanças',
  executive_summary_worker: 'Resumo',
  bot_runner: 'Rotina',
};

export function sanitizeFeedSource(raw?: unknown): string {
  const value = String(raw ?? '').trim();
  if (!value) return '';
  const mapped = WORKER_LABELS[value.toLowerCase()];
  if (mapped) return mapped;
  return value.replace(/_/g, ' ');
}

export function deduplicateFeedItems(items: FeedItem[]): FeedItem[] {
  const seen = new Set<string>();
  const out: FeedItem[] = [];
  for (const item of items) {
    const key = item.group_key
      ? `group:${item.group_key}`
      : `item:${item.kind}:${item.title.trim().toLowerCase()}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(item);
  }
  return out;
}

export function formatRelativeTime(iso: string): string {
  const diffMs = Math.max(0, Date.now() - new Date(iso).getTime());
  const min = Math.floor(diffMs / 60000);
  if (min < 2) return 'agora';
  if (min < 60) return `há ${min}m`;
  const hrs = Math.floor(min / 60);
  if (hrs < 24) return `há ${hrs}h`;
  return `há ${Math.floor(hrs / 24)}d`;
}

export interface VitoDecisionCardProps {
  item: FeedItem;
  onConfirm: (item: FeedItem, overrides?: DecisionActionOverrides) => void;
  onDiscuss: (item: FeedItem) => void;
  onDismiss: (id: string) => void;
  onSnooze?: (id: string) => void;
  onUndo?: (item: FeedItem) => void;
}

export function VitoDecisionCard({
  item,
  onConfirm,
  onDiscuss,
  onDismiss,
  onSnooze,
  onUndo,
}: VitoDecisionCardProps) {
  const { colors, isDark } = useTheme();
  const editMode = String(item.provenance?._editMode || '');
  const [editing, setEditing] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [draft, setDraft] = useState(item.body_markdown);
  const [savedBody, setSavedBody] = useState(item.body_markdown);
  const [subjectDraft, setSubjectDraft] = useState(String(item.provenance?._emailSubject || ''));
  const [savedSubject, setSavedSubject] = useState(String(item.provenance?._emailSubject || ''));
  const [amountDraft, setAmountDraft] = useState(String(item.provenance?._billAmount || ''));
  const [savedAmount, setSavedAmount] = useState(String(item.provenance?._billAmount || ''));
  const [dueDraft, setDueDraft] = useState(String(item.provenance?._billDue || ''));
  const [savedDue, setSavedDue] = useState(String(item.provenance?._billDue || ''));
  const [done, setDone] = useState(false);

  const sourceLabel = sanitizeFeedSource(item.provenance?.source || item.provenance?.toolkit);
  const customSub = String(item.provenance?._decisionSub || '').trim();
  const subtitle = customSub || (sourceLabel ? `${sourceLabel} · ${formatRelativeTime(item.created_at)}` : formatRelativeTime(item.created_at));
  const primaryLabel = item.action_label || (item.kind === 'proactive_idea' ? 'Criar rotina' : 'Confirmar');

  const rawRows = Array.isArray(item.provenance?._draftRows)
    ? (item.provenance._draftRows as FeedDraftRow[])
    : [];
  const draftRows = rawRows.map((r) => {
    if (r.label === 'Assunto' && savedSubject) return { ...r, value: savedSubject };
    if (r.label === 'Valor' && savedAmount) return { ...r, value: savedAmount };
    if (r.label === 'Vencimento' && savedDue) return { ...r, value: savedDue };
    return r;
  });
  const brandApp = String(item.provenance?._brandApp || '');

  const icon: { name: ProtoUiIconName; color: string; bg: string } = (() => {
    switch (item.icon_key) {
      case 'scissors_receipt':
      case 'card_due':
        return { name: 'account-balance', color: colors.fin, bg: '#ffffff' };
      case 'target_price':
        return { name: 'insights', color: colors.acc, bg: colors.greenBg };
      case 'calendar_conflict':
        return { name: 'calendar-today', color: colors.blue, bg: colors.blueBg };
      case 'code_bracket':
        return { name: 'groups', color: colors.purple, bg: colors.purpleBg };
      default:
        return { name: 'mail', color: colors.blue, bg: brandApp === 'gmail' ? '#ffffff' : colors.blueBg };
    }
  })();

  const currentOverrides = (mode: DecisionActionOverrides['mode'] = 'execute'): DecisionActionOverrides => ({
    subject: savedSubject || undefined,
    body: savedBody,
    amount: savedAmount || undefined,
    due: savedDue || undefined,
    mode,
  });

  const handleConfirm = (mode: DecisionActionOverrides['mode'] = 'execute') => {
    setDone(true);
    setEditing(false);
    setMenuOpen(false);
    onConfirm(item, currentOverrides(mode));
  };

  const handleUndo = () => {
    setDone(false);
    onUndo?.(item);
  };

  const handleSaveDraft = () => {
    const trimmed = draft.trim() || item.body_markdown;
    setSavedBody(trimmed);
    setDraft(trimmed);
    if (subjectDraft.trim()) setSavedSubject(subjectDraft.trim());
    if (amountDraft.trim()) setSavedAmount(amountDraft.trim());
    if (dueDraft.trim()) setSavedDue(dueDraft.trim());
    setEditing(false);
  };

  const handleCancelDraft = () => {
    setDraft(savedBody);
    setSubjectDraft(savedSubject);
    setAmountDraft(savedAmount);
    setDueDraft(savedDue);
    setEditing(false);
  };

  return (
    <View style={[styles.card, getSoftShadow(isDark, 'card'), { backgroundColor: colors.surfaceContainer }]}>
      <View style={styles.header}>
        <View style={[styles.iconTile, { backgroundColor: icon.bg }]}>
          {brandApp === 'gmail' || brandApp === 'whatsapp' || brandApp === 'gcalendar' ? (
            <BrandLogo group="app" id={brandApp === 'gcalendar' ? 'calendar' : brandApp} size={26} />
          ) : (
            <ProtoUiIcon name={icon.name} size={22} color={icon.color} />
          )}
        </View>
        <View style={styles.titleWrap}>
          <Text style={[styles.title, { color: colors.ink }]} numberOfLines={2}>
            {item.title}
          </Text>
          <Text style={[styles.subtitle, { color: colors.muted }]} numberOfLines={1}>
            {subtitle}
          </Text>
        </View>
        {done ? (
          <View style={styles.donePill}>
            <View style={[styles.doneDot, { backgroundColor: colors.acc }]} />
            <Text style={[styles.doneText, { color: colors.acc }]}>Feito</Text>
          </View>
        ) : (
          <TouchableOpacity
            onPress={() => onDismiss(item.id)}
            accessibilityLabel="Dispensar"
            hitSlop={8}
            style={styles.dismissBtn}
          >
            <ProtoUiIcon name="close" size={16} color={colors.muted} />
          </TouchableOpacity>
        )}
      </View>

      {editing && !done ? (
        <View style={styles.editWrap}>
          {editMode === 'email' && (
            <TextInput
              value={subjectDraft}
              onChangeText={setSubjectDraft}
              style={[styles.singleInput, { color: colors.ink, backgroundColor: colors.surfaceContainerLow, borderColor: colors.line }]}
              placeholder="Assunto do e-mail"
              placeholderTextColor={colors.muted}
            />
          )}
          {editMode === 'payment' ? (
            <View style={styles.payEditRow}>
              <TextInput
                value={amountDraft}
                onChangeText={setAmountDraft}
                style={[styles.singleInput, { flex: 1, color: colors.ink, backgroundColor: colors.surfaceContainerLow, borderColor: colors.line }]}
                placeholder="Valor (R$)"
                placeholderTextColor={colors.muted}
              />
              <TextInput
                value={dueDraft}
                onChangeText={setDueDraft}
                style={[styles.singleInput, { flex: 1, color: colors.ink, backgroundColor: colors.surfaceContainerLow, borderColor: colors.line }]}
                placeholder="Vencimento"
                placeholderTextColor={colors.muted}
              />
            </View>
          ) : (
            <TextInput
              value={draft}
              onChangeText={setDraft}
              multiline
              style={[styles.draftInput, { color: colors.ink, backgroundColor: colors.surfaceContainerLow, borderColor: colors.line }]}
              placeholder="Edite o rascunho antes de confirmar..."
              placeholderTextColor={colors.muted}
            />
          )}
          <View style={styles.editActions}>
            <TouchableOpacity onPress={handleCancelDraft} style={[styles.ghostBtn, { flex: 1, backgroundColor: colors.surfaceContainerHigh }]}>
              <Text style={[styles.ghostLabel, { color: colors.ink }]}>Cancelar</Text>
            </TouchableOpacity>
            <TouchableOpacity onPress={handleSaveDraft} style={[styles.saveBtn, { backgroundColor: colors.ink }]}>
              <Text style={[styles.saveLabel, { color: colors.bg }]}>Salvar</Text>
            </TouchableOpacity>
          </View>
        </View>
      ) : (
        <View style={[styles.draftBlock, { borderTopColor: colors.hairline, opacity: done ? 0.72 : 1 }]}>
          {draftRows.map((row, idx) => (
            <View key={`${row.label}-${idx}`} style={styles.draftRow}>
              <Text style={[styles.draftLabel, { color: colors.muted }]}>{row.label}</Text>
              <Text style={[styles.draftValue, { color: colors.ink }]} numberOfLines={2}>
                {row.value}
              </Text>
            </View>
          ))}
          {savedBody && !draftRows.some((r) => r.value === savedBody) ? (
            <Text style={[styles.body, { color: colors.ink }]}>{savedBody}</Text>
          ) : null}
        </View>
      )}

      {done ? (
        <View style={styles.actionsSingle}>
          <TouchableOpacity
            style={[styles.ghostBtn, { backgroundColor: colors.surfaceContainerHigh }]}
            onPress={handleUndo}
            accessibilityRole="button"
          >
            <Text style={[styles.ghostLabel, { color: colors.ink }]}>Desfazer</Text>
          </TouchableOpacity>
        </View>
      ) : (
        !editing && (
          <>
            <View style={styles.actionsRow}>
              <TouchableOpacity
                style={[styles.ghostBtn, styles.editHalf, { backgroundColor: colors.surfaceContainerHigh }]}
                onPress={() => {
                  setMenuOpen(false);
                  setEditing(true);
                }}
                accessibilityRole="button"
              >
                <Text style={[styles.ghostLabel, { color: colors.ink }]}>Editar</Text>
              </TouchableOpacity>
              <View style={styles.splitWrap}>
                <VitoSplitButton
                  label={primaryLabel}
                  onPress={() => handleConfirm('execute')}
                  onPressMenu={() => setMenuOpen((v) => !v)}
                  variant="primary"
                  style={styles.splitBtn}
                />
              </View>
            </View>
            {menuOpen && (
              <View style={[styles.splitMenu, { backgroundColor: colors.surfaceContainerLow, borderColor: colors.hairline }]}>
                <TouchableOpacity style={styles.splitOpt} onPress={() => handleConfirm('execute')}>
                  <Text style={[styles.splitOptTitle, { color: colors.ink }]}>{primaryLabel} agora</Text>
                  <Text style={[styles.splitOptSub, { color: colors.muted }]}>Do jeito que está no rascunho</Text>
                </TouchableOpacity>
                {editMode === 'email' && (
                  <TouchableOpacity style={styles.splitOpt} onPress={() => handleConfirm('draft')}>
                    <Text style={[styles.splitOptTitle, { color: colors.ink }]}>Salvar rascunho</Text>
                    <Text style={[styles.splitOptSub, { color: colors.muted }]}>Nada sai sem seu ok</Text>
                  </TouchableOpacity>
                )}
                {editMode === 'payment' && (
                  <TouchableOpacity style={styles.splitOpt} onPress={() => handleConfirm('copy')}>
                    <Text style={[styles.splitOptTitle, { color: colors.ink }]}>Copiar código de pagamento</Text>
                    <Text style={[styles.splitOptSub, { color: colors.muted }]}>Cole direto no aplicativo do banco</Text>
                  </TouchableOpacity>
                )}
                {onSnooze && (
                  <TouchableOpacity style={styles.splitOpt} onPress={() => { setMenuOpen(false); onSnooze(item.id); }}>
                    <Text style={[styles.splitOptTitle, { color: colors.ink }]}>Lembrar depois</Text>
                    <Text style={[styles.splitOptSub, { color: colors.muted }]}>Pausa por 24 horas</Text>
                  </TouchableOpacity>
                )}
                <TouchableOpacity style={styles.splitOpt} onPress={() => { setMenuOpen(false); onDiscuss(item); }}>
                  <Text style={[styles.splitOptTitle, { color: colors.ink }]}>Conversar com o Vito</Text>
                  <Text style={[styles.splitOptSub, { color: colors.muted }]}>Ajustar detalhes antes de agir</Text>
                </TouchableOpacity>
              </View>
            )}
          </>
        )
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    borderRadius: 20,
    padding: 16,
    marginBottom: 12,
  },
  header: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  iconTile: {
    width: 44,
    height: 44,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  titleWrap: { flex: 1, gap: 2 },
  title: { fontFamily: tokens.typography.family.semibold, fontSize: 15.5, lineHeight: 20, letterSpacing: -0.2 },
  subtitle: { fontFamily: tokens.typography.family.regular, fontSize: 13 },
  dismissBtn: { width: 28, height: 28, alignItems: 'center', justifyContent: 'center' },
  donePill: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  doneDot: { width: 7, height: 7, borderRadius: 3.5 },
  doneText: { fontFamily: tokens.typography.family.bold, fontSize: 12 },
  draftBlock: {
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingTop: 12,
    marginTop: 12,
    gap: 8,
  },
  draftRow: { flexDirection: 'row', gap: 10, alignItems: 'flex-start' },
  draftLabel: { fontFamily: tokens.typography.family.semibold, fontSize: 13.5, minWidth: 74 },
  draftValue: { flex: 1, fontFamily: tokens.typography.family.semibold, fontSize: 13.5, lineHeight: 19 },
  body: { fontFamily: tokens.typography.family.regular, fontSize: 14.5, lineHeight: 21 },
  editWrap: { gap: 10, marginTop: 12 },
  payEditRow: { flexDirection: 'row', gap: 10 },
  singleInput: { fontFamily: tokens.typography.family.regular, fontSize: 15, borderWidth: StyleSheet.hairlineWidth, borderRadius: 12, paddingHorizontal: 12, minHeight: 46 },
  draftInput: { fontFamily: tokens.typography.family.regular, fontSize: 15, lineHeight: 21, borderWidth: StyleSheet.hairlineWidth, borderRadius: 14, padding: 12, minHeight: 84, textAlignVertical: 'top' },
  editActions: { flexDirection: 'row', gap: 10 },
  actionsSingle: { marginTop: 14 },
  actionsRow: { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 14 },
  editHalf: { flex: 1 },
  splitWrap: { flex: 1.25 },
  splitBtn: { minHeight: 44 },
  splitMenu: { marginTop: 8, borderRadius: 16, borderWidth: StyleSheet.hairlineWidth, padding: 6, gap: 2 },
  splitOpt: { paddingHorizontal: 12, paddingVertical: 9, borderRadius: 10 },
  splitOptTitle: { fontFamily: tokens.typography.family.semibold, fontSize: 14 },
  splitOptSub: { fontFamily: tokens.typography.family.regular, fontSize: 12, marginTop: 1 },
  ghostBtn: { minHeight: 44, borderRadius: 999, paddingHorizontal: 16, alignItems: 'center', justifyContent: 'center' },
  ghostLabel: { fontFamily: tokens.typography.family.semibold, fontSize: 14 },
  saveBtn: { flex: 1, minHeight: 44, borderRadius: 999, alignItems: 'center', justifyContent: 'center' },
  saveLabel: { fontFamily: tokens.typography.family.semibold, fontSize: 14 },
});
