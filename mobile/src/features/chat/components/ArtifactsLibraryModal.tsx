import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Linking,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { useTheme } from '../../../context/ThemeContext';
import { VitoDialog, VitoSheet } from '../../../components/ui';
import { ProtoUiIcon } from '../../../icons/ProtoUiIcons';
import { api } from '../../../services/api';
import { ArtifactsViewerView } from '../../collaborations/components/ArtifactsViewerView';
import type { SavedArtifactItem } from '../services/chatApi';

interface ArtifactsLibraryModalProps {
  visible: boolean;
  onClose: () => void;
}

function formatArtifactDate(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleDateString('pt-BR', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' });
}

export const ArtifactsLibraryModal: React.FC<ArtifactsLibraryModalProps> = ({ visible, onClose }) => {
  const { colors } = useTheme();
  const [items, setItems] = useState<SavedArtifactItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [previewItem, setPreviewItem] = useState<SavedArtifactItem | null>(null);
  const [pendingDelete, setPendingDelete] = useState<SavedArtifactItem | null>(null);
  const [deleting, setDeleting] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const list = await api.listArtifacts();
      setItems(list);
    } catch {
      setItems([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (visible) {
      void load();
    } else {
      setPreviewItem(null);
    }
  }, [visible, load]);

  const executeDelete = async () => {
    if (!pendingDelete) return;
    setDeleting(true);
    try {
      await api.deleteArtifact(pendingDelete.id);
      setItems((prev) => prev.filter((x) => x.id !== pendingDelete.id));
      if (previewItem?.id === pendingDelete.id) setPreviewItem(null);
      setPendingDelete(null);
    } catch {
      Alert.alert('Erro', 'Não foi possível remover o artefato.');
    } finally {
      setDeleting(false);
    }
  };

  return (
    <>
      <VitoSheet
        visible={visible}
        onClose={onClose}
        title="Meus Artefatos"
        subtitle={`${items.length} ${items.length === 1 ? 'item salvo' : 'itens salvos'} · acessíveis em qualquer dispositivo`}
      >
        <View style={styles.sheetBody}>
          {loading ? (
            <View style={styles.center}>
              <ActivityIndicator size="small" color={colors.ink} />
            </View>
          ) : items.length === 0 ? (
            <View style={styles.center}>
              <ProtoUiIcon name="auto-awesome" size={32} color={colors.muted} />
              <Text style={[styles.emptyTitle, { color: colors.ink }]}>Nenhum artefato salvo ainda</Text>
              <Text style={[styles.emptySub, { color: colors.muted }]}>
                Sites, dashboards, gráficos e diagramas criados no chat ficam salvos aqui para você abrir depois em qualquer dispositivo.
              </Text>
            </View>
          ) : (
            <ScrollView contentContainerStyle={styles.list}>
              {items.map((item) => (
                <View
                  key={item.id}
                  style={[styles.card, { backgroundColor: colors.bg, borderColor: colors.line }]}
                >
                  <View style={styles.cardTop}>
                    <View style={[styles.iconBox, { backgroundColor: colors.glassTintChip }]}>
                      <ProtoUiIcon
                        name={item.kind === 'svg' || item.kind === 'mermaid' ? 'insights' : 'public'}
                        size={18}
                        color={colors.ink}
                      />
                    </View>
                    <View style={styles.cardMeta}>
                      <Text style={[styles.cardTitle, { color: colors.ink }]} numberOfLines={1}>
                        {item.title}
                      </Text>
                      <Text style={[styles.cardSub, { color: colors.muted }]} numberOfLines={1}>
                        {(item.kind || 'html').toUpperCase()} · v{item.version || 1}
                        {item.updated_at ? ` · ${formatArtifactDate(item.updated_at)}` : ''}
                      </Text>
                    </View>
                  </View>

                  {!!item.description && (
                    <Text style={[styles.cardDesc, { color: colors.muted }]} numberOfLines={2}>
                      {item.description}
                    </Text>
                  )}

                  <View style={[styles.actions, { borderTopColor: colors.hairline }]}>
                    <TouchableOpacity
                      style={[styles.primaryBtn, { backgroundColor: colors.ink }]}
                      onPress={() => setPreviewItem(item)}
                    >
                      <ProtoUiIcon name="open-in-new" size={13} color={colors.bg} />
                      <Text style={[styles.primaryBtnText, { color: colors.bg }]}>Visualizar</Text>
                    </TouchableOpacity>
                    {!!item.public_url && (
                      <TouchableOpacity
                        style={styles.iconAction}
                        onPress={() => void Linking.openURL(item.public_url)}
                        accessibilityLabel="Abrir link público"
                      >
                        <ProtoUiIcon name="public" size={16} color={colors.ink} />
                      </TouchableOpacity>
                    )}
                    <TouchableOpacity
                      style={styles.iconAction}
                      onPress={() =>
                        void Share.share({
                          title: item.title,
                          message: item.public_url ? `${item.title}\n${item.public_url}` : item.code,
                        })
                      }
                      accessibilityLabel="Compartilhar artefato"
                    >
                      <ProtoUiIcon name="share" size={16} color={colors.ink} />
                    </TouchableOpacity>
                    <TouchableOpacity
                      style={styles.iconAction}
                      onPress={() => setPendingDelete(item)}
                      accessibilityLabel="Excluir artefato"
                    >
                      <ProtoUiIcon name="delete-outline" size={16} color={colors.red} />
                    </TouchableOpacity>
                  </View>
                </View>
              ))}
            </ScrollView>
          )}
        </View>
      </VitoSheet>

      <VitoSheet
        visible={!!previewItem}
        onClose={() => setPreviewItem(null)}
        title={previewItem?.title || 'Preview'}
      >
        <View style={styles.previewBody}>
          {previewItem ? (
            <ArtifactsViewerView
              item={previewItem}
              onShareLink={(art) =>
                void Share.share({
                  title: art.title,
                  message: art.public_url ? `${art.title}\n${art.public_url}` : art.code,
                })
              }
            />
          ) : null}
        </View>
      </VitoSheet>

      <VitoDialog
        visible={!!pendingDelete}
        title="Excluir artefato"
        message={pendingDelete ? `Deseja remover "${pendingDelete.title}" permanentemente?` : undefined}
        confirmLabel="Excluir"
        cancelLabel="Cancelar"
        destructive
        loading={deleting}
        onConfirm={() => void executeDelete()}
        onCancel={() => !deleting && setPendingDelete(null)}
      />
    </>
  );
};

const styles = StyleSheet.create({
  sheetBody: { maxHeight: 540, minHeight: 260 },
  previewBody: { height: 540 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-end',
    gap: 10,
    paddingHorizontal: 18,
    paddingBottom: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 32, paddingVertical: 36, gap: 10 },
  emptyTitle: { fontFamily: 'Inter_600SemiBold', fontSize: 16, textAlign: 'center' },
  emptySub: { fontFamily: 'Inter_400Regular', fontSize: 13.5, textAlign: 'center', lineHeight: 19 },
  list: { padding: 16, gap: 12 },
  card: { overflow: 'hidden', borderRadius: 20, borderWidth: StyleSheet.hairlineWidth },
  cardTop: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14 },
  iconBox: { width: 38, height: 38, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  cardMeta: { flex: 1, minWidth: 0 },
  cardTitle: { fontFamily: 'Inter_600SemiBold', fontSize: 15 },
  cardSub: { fontFamily: 'Inter_400Regular', fontSize: 12, marginTop: 2 },
  cardDesc: { fontFamily: 'Inter_400Regular', fontSize: 13, lineHeight: 18, paddingHorizontal: 14, paddingBottom: 12 },
  actions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  primaryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 13,
    paddingVertical: 7,
    borderRadius: 999,
    marginRight: 'auto',
  },
  primaryBtnText: { fontFamily: 'Inter_600SemiBold', fontSize: 12.5 },
  iconAction: { padding: 8, borderRadius: 999 },
  togglePill: { paddingHorizontal: 10, paddingVertical: 5, borderRadius: 999 },
  toggleText: { fontFamily: 'Inter_600SemiBold', fontSize: 12 },
  codeWrap: { flex: 1, padding: 14 },
  codeText: { fontFamily: 'monospace', fontSize: 12, lineHeight: 18 },
});
