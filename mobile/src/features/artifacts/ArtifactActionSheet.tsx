import React, { useEffect, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { VitoSheet } from '../../components/ui/VitoSheet';
import { useTheme } from '../../context/ThemeContext';
import { ProtoUiIcon, type ProtoUiIconName } from '../../icons/ProtoUiIcons';
import { tokens } from '../../theme/tokens';
import type { ArtifactEntry } from './artifactPreviewUtils';

interface ArtifactActionSheetProps {
  visible: boolean;
  entry: ArtifactEntry | null;
  fromViewer?: boolean;
  onClose: () => void;
  onOpen?: (entry: ArtifactEntry) => void;
  onRename: (entry: ArtifactEntry, newTitle: string) => Promise<void> | void;
  onCopyLink: (entry: ArtifactEntry) => void;
  onCopyCode: (entry: ArtifactEntry) => void;
  onShare: (entry: ArtifactEntry) => void;
  onImproveWithVito: (entry: ArtifactEntry) => void;
  onDelete: (entry: ArtifactEntry) => Promise<void> | void;
}

type SheetMode = 'actions' | 'rename' | 'confirm_delete';

interface ActionRow {
  key: string;
  icon: ProtoUiIconName;
  title: string;
  sub?: string;
  toneBg: string;
  toneFg: string;
  destructive?: boolean;
  onPress: () => void;
}

export const ArtifactActionSheet: React.FC<ArtifactActionSheetProps> = ({
  visible,
  entry,
  fromViewer = false,
  onClose,
  onOpen,
  onRename,
  onCopyLink,
  onCopyCode,
  onShare,
  onImproveWithVito,
  onDelete,
}) => {
  const { colors } = useTheme();
  const [mode, setMode] = useState<SheetMode>('actions');
  const [draftTitle, setDraftTitle] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!visible) return;
    setMode('actions');
    setBusy(false);
    setDraftTitle(entry?.title ?? '');
  }, [visible, entry]);

  if (!entry) return null;

  const handleConfirmRename = async () => {
    const trimmed = draftTitle.trim();
    if (!trimmed || busy) return;
    setBusy(true);
    try {
      await onRename(entry, trimmed);
      onClose();
    } finally {
      setBusy(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (busy) return;
    setBusy(true);
    try {
      await onDelete(entry);
      onClose();
    } finally {
      setBusy(false);
    }
  };

  const rows: ActionRow[] = [
    ...(!fromViewer && onOpen
      ? [
          {
            key: 'open',
            icon: 'open-in-full' as ProtoUiIconName,
            title: 'Abrir artefato',
            sub: 'Visualizar app completo e código',
            toneBg: colors.greenBg,
            toneFg: colors.acc,
            onPress: () => {
              onClose();
              onOpen(entry);
            },
          },
        ]
      : []),
    {
      key: 'rename',
      icon: 'edit',
      title: 'Editar nome',
      sub: 'Renomear este artefato',
      toneBg: colors.blueBg,
      toneFg: colors.blue,
      onPress: () => setMode('rename'),
    },
    {
      key: 'improve',
      icon: 'auto-awesome',
      title: 'Melhorar com o Vito',
      sub: 'Pedir ajustes de layout ou conteúdo no chat',
      toneBg: colors.purpleBg,
      toneFg: colors.purple,
      onPress: () => {
        onClose();
        onImproveWithVito(entry);
      },
    },
    {
      key: 'copy-link',
      icon: 'content-copy',
      title: 'Copiar link público',
      toneBg: colors.surfaceContainerHigh,
      toneFg: colors.ink,
      onPress: () => {
        onClose();
        onCopyLink(entry);
      },
    },
    ...(entry.code
      ? [
          {
            key: 'copy-code',
            icon: 'code' as ProtoUiIconName,
            title: 'Copiar código',
            toneBg: colors.surfaceContainerHigh,
            toneFg: colors.ink,
            onPress: () => {
              onClose();
              onCopyCode(entry);
            },
          },
        ]
      : []),
    {
      key: 'share',
      icon: 'share',
      title: 'Compartilhar',
      toneBg: colors.surfaceContainerHigh,
      toneFg: colors.ink,
      onPress: () => {
        onClose();
        onShare(entry);
      },
    },
    {
      key: 'delete',
      icon: 'delete-outline',
      title: 'Remover artefato',
      sub: 'Apaga permanentemente da sua galeria',
      toneBg: colors.redBg,
      toneFg: colors.red,
      destructive: true,
      onPress: () => setMode('confirm_delete'),
    },
  ];

  return (
    <VitoSheet visible={visible} onClose={onClose} title={entry.title} subtitle={entry.metaLabel}>
      {mode === 'rename' ? (
        <View style={styles.formWrap}>
          <Text style={[styles.label, { color: colors.muted }]}>Nome do artefato</Text>
          <TextInput
            value={draftTitle}
            onChangeText={setDraftTitle}
            autoFocus
            placeholder="Ex.: Calculadora de Investimentos"
            placeholderTextColor={colors.muted}
            style={[
              styles.input,
              { color: colors.ink, backgroundColor: colors.surfaceContainerLow, borderColor: colors.line },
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
          <Text style={[styles.confirmTitle, { color: colors.ink }]}>Remover este artefato?</Text>
          <Text style={[styles.confirmSub, { color: colors.muted }]}>
            Ele será apagado da sua galeria e o link compartilhado deixará de funcionar.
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
                <Text style={[styles.primaryText, { color: '#ffffff' }]}>Confirmar remoção</Text>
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
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12 },
  tile: { width: 40, height: 40, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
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
  ghostBtn: { flex: 1, minHeight: 46, borderRadius: 999, alignItems: 'center', justifyContent: 'center' },
  ghostText: { fontFamily: tokens.typography.family.semibold, fontSize: 14.5 },
  primaryBtn: { flex: 1.2, minHeight: 46, borderRadius: 999, alignItems: 'center', justifyContent: 'center' },
  primaryText: { fontFamily: tokens.typography.family.semibold, fontSize: 14.5 },
});
