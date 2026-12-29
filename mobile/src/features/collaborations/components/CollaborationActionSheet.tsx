import React, { useEffect, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { VitoSheet } from '../../../components/ui/VitoSheet';
import { useTheme } from '../../../context/ThemeContext';
import { ProtoUiIcon, type ProtoUiIconName } from '../../../icons/ProtoUiIcons';
import { tokens } from '../../../theme/tokens';
import type { Negotiation, Space } from '../services/collaborationsApi';
import { resolveSpaceTitle } from '../services/collaborationsTypes';

export type CollaborationMenuTarget =
  | { kind: 'space'; space: Space }
  | { kind: 'neg'; neg: Negotiation }
  | null;

interface CollaborationActionSheetProps {
  visible: boolean;
  target: CollaborationMenuTarget;
  onClose: () => void;
  onOpenSpace?: (sp: Space) => void;
  onRenameSpace?: (sp: Space, newTitle: string) => Promise<void> | void;
  onCopySpaceLink?: (sp: Space) => void;
  onShareSpace?: (sp: Space) => void;
  onOpenBrowser?: (sp: Space) => void;
  onDeleteSpace?: (sp: Space) => Promise<void> | void;
  onOpenNeg?: (neg: Negotiation) => void;
  onApproveNeg?: (id: string) => void;
  onRescheduleNeg?: (neg: Negotiation) => void;
  onDeclineNeg?: (id: string) => Promise<void> | void;
}

type SheetMode = 'actions' | 'rename' | 'confirm_delete';

interface ActionRowItem {
  key: string;
  icon: ProtoUiIconName;
  title: string;
  sub?: string;
  toneBg: string;
  toneFg: string;
  destructive?: boolean;
  onPress: () => void;
}

export const CollaborationActionSheet: React.FC<CollaborationActionSheetProps> = ({
  visible,
  target,
  onClose,
  onOpenSpace,
  onRenameSpace,
  onCopySpaceLink,
  onShareSpace,
  onOpenBrowser,
  onDeleteSpace,
  onOpenNeg,
  onApproveNeg,
  onRescheduleNeg,
  onDeclineNeg,
}) => {
  const { colors } = useTheme();
  const [mode, setMode] = useState<SheetMode>('actions');
  const [draftTitle, setDraftTitle] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!visible) return;
    setMode('actions');
    setBusy(false);
    if (target?.kind === 'space') {
      setDraftTitle(resolveSpaceTitle(target.space));
    } else {
      setDraftTitle('');
    }
  }, [visible, target]);

  if (!target) return null;

  const title =
    target.kind === 'space' ? resolveSpaceTitle(target.space) : target.neg.topic;
  const subtitle =
    target.kind === 'space'
      ? 'Opções da colaboração'
      : 'Opções da negociação entre Vitos';

  const handleConfirmRename = async () => {
    if (target.kind !== 'space' || !onRenameSpace || busy) return;
    const trimmed = draftTitle.trim();
    if (!trimmed) return;
    setBusy(true);
    try {
      await onRenameSpace(target.space, trimmed);
      onClose();
    } finally {
      setBusy(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (busy) return;
    setBusy(true);
    try {
      if (target.kind === 'space' && onDeleteSpace) {
        await onDeleteSpace(target.space);
      } else if (target.kind === 'neg' && onDeclineNeg) {
        await onDeclineNeg(target.neg.id);
      }
      onClose();
    } finally {
      setBusy(false);
    }
  };

  const rows: ActionRowItem[] = [];
  if (target.kind === 'space') {
    const sp = target.space;
    if (onOpenSpace) {
      rows.push({
        key: 'open',
        icon: 'open-in-full',
        title: 'Abrir e editar itens',
        sub: 'Gerenciar opções, checklist e participantes',
        toneBg: colors.greenBg,
        toneFg: colors.acc,
        onPress: () => {
          onClose();
          onOpenSpace(sp);
        },
      });
    }
    if (onRenameSpace) {
      rows.push({
        key: 'rename',
        icon: 'edit',
        title: 'Editar nome',
        sub: 'Alterar o título desta colaboração',
        toneBg: colors.blueBg,
        toneFg: colors.blue,
        onPress: () => setMode('rename'),
      });
    }
    if (onShareSpace) {
      rows.push({
        key: 'share',
        icon: 'share',
        title: 'Compartilhar acesso',
        sub: 'Convidar contatos ou gerar link',
        toneBg: colors.surfaceContainerHigh,
        toneFg: colors.ink,
        onPress: () => {
          onClose();
          onShareSpace(sp);
        },
      });
    }
    if (onCopySpaceLink) {
      rows.push({
        key: 'copy',
        icon: 'content-copy',
        title: 'Copiar link',
        toneBg: colors.surfaceContainerHigh,
        toneFg: colors.ink,
        onPress: () => {
          onClose();
          onCopySpaceLink(sp);
        },
      });
    }
    if (onOpenBrowser) {
      rows.push({
        key: 'browser',
        icon: 'open-in-new',
        title: 'Abrir no navegador',
        toneBg: colors.surfaceContainerHigh,
        toneFg: colors.ink,
        onPress: () => {
          onClose();
          onOpenBrowser(sp);
        },
      });
    }
    if (onDeleteSpace) {
      rows.push({
        key: 'delete',
        icon: 'delete-outline',
        title: 'Remover colaboração',
        sub: 'Apaga este item permanentemente',
        toneBg: colors.redBg,
        toneFg: colors.red,
        destructive: true,
        onPress: () => setMode('confirm_delete'),
      });
    }
  } else {
    const neg = target.neg;
    if (onOpenNeg) {
      rows.push({
        key: 'open-neg',
        icon: 'groups',
        title: 'Abrir linha do tempo',
        sub: 'Ver rodadas de negociação entre os Vitos',
        toneBg: colors.purpleBg,
        toneFg: colors.purple,
        onPress: () => {
          onClose();
          onOpenNeg(neg);
        },
      });
    }
    if (neg.status === 'awaiting_approval' && onApproveNeg) {
      rows.push({
        key: 'approve',
        icon: 'check',
        title: 'Confirmar na agenda',
        toneBg: colors.greenBg,
        toneFg: colors.acc,
        onPress: () => {
          onClose();
          onApproveNeg(neg.id);
        },
      });
    }
    if (onRescheduleNeg) {
      rows.push({
        key: 'reschedule',
        icon: 'edit',
        title: 'Remarcar encontro',
        toneBg: colors.blueBg,
        toneFg: colors.blue,
        onPress: () => {
          onClose();
          onRescheduleNeg(neg);
        },
      });
    }
    if (onDeclineNeg) {
      rows.push({
        key: 'decline',
        icon: 'delete-outline',
        title: 'Encerrar negociação',
        toneBg: colors.redBg,
        toneFg: colors.red,
        destructive: true,
        onPress: () => setMode('confirm_delete'),
      });
    }
  }

  return (
    <VitoSheet visible={visible} onClose={onClose} title={title} subtitle={subtitle}>
      {mode === 'rename' ? (
        <View style={styles.formWrap}>
          <Text style={[styles.label, { color: colors.muted }]}>Nome da colaboração</Text>
          <TextInput
            value={draftTitle}
            onChangeText={setDraftTitle}
            autoFocus
            placeholder="Ex.: Viagem Campos do Jordão"
            placeholderTextColor={colors.muted}
            style={[
              styles.input,
              {
                color: colors.ink,
                backgroundColor: colors.surfaceContainerLow,
                borderColor: colors.line,
              },
            ]}
          />
          <View style={styles.btnRow}>
            <TouchableOpacity
              onPress={() => setMode('actions')}
              style={[styles.ghostBtn, { backgroundColor: colors.surfaceContainerHigh }]}
            >
              <Text style={[styles.ghostText, { color: colors.ink }]}>Voltar</Text>
            </TouchableOpacity>
            <TouchableOpacity
              onPress={() => void handleConfirmRename()}
              disabled={busy || !draftTitle.trim()}
              style={[styles.primaryBtn, { backgroundColor: colors.primary }]}
            >
              {busy ? (
                <ActivityIndicator size="small" color={colors.onPrimary} />
              ) : (
                <Text style={[styles.primaryText, { color: colors.onPrimary }]}>Salvar</Text>
              )}
            </TouchableOpacity>
          </View>
        </View>
      ) : mode === 'confirm_delete' ? (
        <View style={styles.formWrap}>
          <Text style={[styles.confirmTitle, { color: colors.ink }]}>
            {target.kind === 'space' ? 'Remover esta colaboração?' : 'Encerrar esta negociação?'}
          </Text>
          <Text style={[styles.confirmSub, { color: colors.muted }]}>
            {target.kind === 'space'
              ? 'O item e o link compartilhado serão removidos permanentemente.'
              : 'Os participantes serão avisados que este pedido foi encerrado.'}
          </Text>
          <View style={styles.btnRow}>
            <TouchableOpacity
              onPress={() => setMode('actions')}
              style={[styles.ghostBtn, { backgroundColor: colors.surfaceContainerHigh }]}
            >
              <Text style={[styles.ghostText, { color: colors.ink }]}>Cancelar</Text>
            </TouchableOpacity>
            <TouchableOpacity
              onPress={() => void handleConfirmDelete()}
              disabled={busy}
              style={[styles.primaryBtn, { backgroundColor: colors.red }]}
            >
              {busy ? (
                <ActivityIndicator size="small" color="#ffffff" />
              ) : (
                <Text style={[styles.primaryText, { color: '#ffffff' }]}>
                  {target.kind === 'space' ? 'Confirmar remoção' : 'Encerrar'}
                </Text>
              )}
            </TouchableOpacity>
          </View>
        </View>
      ) : (
        <View style={styles.list}>
          {rows.map((row, idx) => (
            <TouchableOpacity
              key={row.key}
              activeOpacity={0.76}
              onPress={row.onPress}
              accessibilityRole="button"
              accessibilityLabel={row.title}
              style={[
                styles.row,
                idx > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.hairline },
              ]}
            >
              <View style={[styles.tile, { backgroundColor: row.toneBg }]}>
                <ProtoUiIcon name={row.icon} size={18} color={row.toneFg} />
              </View>
              <View style={styles.rowText}>
                <Text style={[styles.rowTitle, { color: row.destructive ? colors.red : colors.ink }]}>
                  {row.title}
                </Text>
                {row.sub ? (
                  <Text style={[styles.rowSub, { color: colors.muted }]} numberOfLines={1}>
                    {row.sub}
                  </Text>
                ) : null}
              </View>
              <ProtoUiIcon name="chevron-right" size={18} color={colors.muted} />
            </TouchableOpacity>
          ))}
        </View>
      )}
    </VitoSheet>
  );
};

const styles = StyleSheet.create({
  list: { paddingBottom: 8 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 12,
  },
  tile: {
    width: 40,
    height: 40,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rowText: { flex: 1, gap: 2 },
  rowTitle: { fontFamily: tokens.typography.family.semibold, fontSize: 15 },
  rowSub: { fontFamily: tokens.typography.family.regular, fontSize: 12.5 },
  formWrap: { gap: 12, paddingTop: 4, paddingBottom: 10 },
  label: { fontFamily: tokens.typography.family.semibold, fontSize: 13 },
  input: {
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: 14,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontFamily: tokens.typography.family.regular,
    fontSize: 15,
  },
  confirmTitle: { fontFamily: tokens.typography.family.bold, fontSize: 16 },
  confirmSub: { fontFamily: tokens.typography.family.regular, fontSize: 13.5, lineHeight: 19 },
  btnRow: { flexDirection: 'row', gap: 10, marginTop: 4 },
  ghostBtn: {
    flex: 1,
    minHeight: 46,
    borderRadius: 999,
    alignItems: 'center',
    justifyContent: 'center',
  },
  ghostText: { fontFamily: tokens.typography.family.semibold, fontSize: 14.5 },
  primaryBtn: {
    flex: 1.2,
    minHeight: 46,
    borderRadius: 999,
    alignItems: 'center',
    justifyContent: 'center',
  },
  primaryText: { fontFamily: tokens.typography.family.semibold, fontSize: 14.5 },
});
