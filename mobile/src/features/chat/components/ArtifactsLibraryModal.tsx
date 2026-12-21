import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Linking,
  Modal,
  Platform,
  ScrollView,
  Share,
  StatusBar as RNStatusBar,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { WebView } from 'react-native-webview';
import { useTheme } from '../../../context/ThemeContext';
import { VitoGlassSurface } from '../../../components/glass';
import { ProtoUiIcon } from '../../../icons/ProtoUiIcons';
import { api } from '../../../services/api';
import type { SavedArtifactItem } from '../services/chatApi';

interface ArtifactsLibraryModalProps {
  visible: boolean;
  onClose: () => void;
}

function buildPreviewHTML(item: SavedArtifactItem): string {
  const trimmed = (item.code || '').trim();
  const kind = (item.kind || 'html').toLowerCase();
  if (kind === 'html') {
    if (/<html[\s>]/i.test(trimmed) || /<!doctype html/i.test(trimmed)) {
      return trimmed;
    }
    return `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${item.title}</title><style>body{font-family:system-ui,sans-serif;margin:0;padding:16px;background:#fff;color:#0f172a}</style></head><body>${trimmed}</body></html>`;
  }
  if (kind === 'svg') {
    return `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${item.title}</title><style>html,body{margin:0;height:100%;display:flex;align-items:center;justify-content:center;background:#fff}svg{max-width:100%;max-height:100%}</style></head><body>${trimmed}</body></html>`;
  }
  const escaped = trimmed.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  return `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${item.title}</title><style>body{font-family:ui-monospace,monospace;margin:0;padding:16px;background:#f8fafc;color:#0f172a;white-space:pre-wrap;font-size:13px}</style></head><body>${escaped}</body></html>`;
}

function formatArtifactDate(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleDateString('pt-BR', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' });
}

export const ArtifactsLibraryModal: React.FC<ArtifactsLibraryModalProps> = ({ visible, onClose }) => {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const topInset =
    Platform.OS === 'android'
      ? Math.max((RNStatusBar.currentHeight || 0) + 12, insets.top + 8, 36)
      : Math.max(insets.top + 8, 16);
  const bottomInset = Math.max(insets.bottom, 16);
  const [items, setItems] = useState<SavedArtifactItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [previewItem, setPreviewItem] = useState<SavedArtifactItem | null>(null);
  const [previewTab, setPreviewTab] = useState<'preview' | 'code'>('preview');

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

  const previewHtml = useMemo(
    () => (previewItem ? buildPreviewHTML(previewItem) : ''),
    [previewItem]
  );

  const confirmDelete = (item: SavedArtifactItem) => {
    Alert.alert(
      'Excluir artefato',
      `Deseja remover "${item.title}" permanentemente?`,
      [
        { text: 'Cancelar', style: 'cancel' },
        {
          text: 'Excluir',
          style: 'destructive',
          onPress: async () => {
            try {
              await api.deleteArtifact(item.id);
              setItems((prev) => prev.filter((x) => x.id !== item.id));
              if (previewItem?.id === item.id) setPreviewItem(null);
            } catch {
              Alert.alert('Erro', 'Não foi possível remover o artefato.');
            }
          },
        },
      ]
    );
  };

  return (
    <Modal visible={visible} animationType="slide" statusBarTranslucent onRequestClose={onClose}>
      <View
        style={[
          styles.safe,
          { backgroundColor: colors.bg, paddingTop: topInset, paddingBottom: bottomInset },
        ]}
      >
        <View style={[styles.header, { borderBottomColor: colors.hairline }]}>
          <View style={styles.headerText}>
            <Text style={[styles.title, { color: colors.ink }]}>Meus Artefatos</Text>
            <Text style={[styles.subtitle, { color: colors.muted }]}>
              {items.length} {items.length === 1 ? 'item salvo' : 'itens salvos'} · acessíveis em qualquer dispositivo
            </Text>
          </View>
          <TouchableOpacity onPress={onClose} style={styles.closeBtn} accessibilityLabel="Fechar artefatos">
            <ProtoUiIcon name="close" size={22} color={colors.ink} />
          </TouchableOpacity>
        </View>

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
              <VitoGlassSurface key={item.id} variant="card" borderRadius={20} style={styles.card}>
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
                    onPress={() => {
                      setPreviewTab('preview');
                      setPreviewItem(item);
                    }}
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
                    onPress={() => confirmDelete(item)}
                    accessibilityLabel="Excluir artefato"
                  >
                    <ProtoUiIcon name="delete-outline" size={16} color={colors.red} />
                  </TouchableOpacity>
                </View>
              </VitoGlassSurface>
            ))}
          </ScrollView>
        )}

        <Modal visible={!!previewItem} animationType="slide" statusBarTranslucent onRequestClose={() => setPreviewItem(null)}>
          <View
            style={[
              styles.safe,
              { backgroundColor: colors.bg, paddingTop: topInset, paddingBottom: bottomInset },
            ]}
          >
            <View style={[styles.header, { borderBottomColor: colors.hairline }]}>
              <Text style={[styles.cardTitle, { color: colors.ink, flex: 1 }]} numberOfLines={1}>
                {previewItem?.title || ''}
              </Text>
              <TouchableOpacity
                onPress={() => setPreviewTab((t) => (t === 'preview' ? 'code' : 'preview'))}
                style={[styles.togglePill, { backgroundColor: colors.glassTintChip }]}
              >
                <Text style={[styles.toggleText, { color: colors.ink }]}>
                  {previewTab === 'preview' ? 'Código' : 'Preview'}
                </Text>
              </TouchableOpacity>
              <TouchableOpacity onPress={() => setPreviewItem(null)} style={styles.closeBtn}>
                <ProtoUiIcon name="close" size={20} color={colors.ink} />
              </TouchableOpacity>
            </View>
            {previewItem && previewTab === 'preview' ? (
              Platform.OS === 'web' ? (
                React.createElement('iframe', {
                  srcDoc: previewHtml,
                  title: previewItem.title,
                  sandbox: 'allow-scripts allow-forms allow-popups allow-same-origin',
                  style: { width: '100%', height: '100%', border: 'none', backgroundColor: '#fff', flex: 1 },
                })
              ) : (
                <WebView
                  originWhitelist={['*']}
                  source={{ html: previewHtml }}
                  javaScriptEnabled
                  domStorageEnabled
                  style={{ flex: 1 }}
                />
              )
            ) : (
              <ScrollView style={[styles.codeWrap, { backgroundColor: colors.surf }]}>
                <Text style={[styles.codeText, { color: colors.ink }]} selectable>
                  {previewItem?.code || ''}
                </Text>
              </ScrollView>
            )}
          </View>
        </Modal>
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  safe: { flex: 1 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 18,
    paddingVertical: 14,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  headerText: { flex: 1 },
  title: { fontFamily: 'Geist', fontSize: 22, fontWeight: '600', letterSpacing: -0.3 },
  subtitle: { fontFamily: 'Geist', fontSize: 12.5, marginTop: 2 },
  closeBtn: { padding: 6 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 32, gap: 10 },
  emptyTitle: { fontFamily: 'Geist_600SemiBold', fontSize: 16, textAlign: 'center' },
  emptySub: { fontFamily: 'Geist', fontSize: 13.5, textAlign: 'center', lineHeight: 19 },
  list: { padding: 16, gap: 12 },
  card: { overflow: 'hidden' },
  cardTop: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14 },
  iconBox: { width: 38, height: 38, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  cardMeta: { flex: 1, minWidth: 0 },
  cardTitle: { fontFamily: 'Geist_600SemiBold', fontSize: 15 },
  cardSub: { fontFamily: 'Geist', fontSize: 12, marginTop: 2 },
  cardDesc: { fontFamily: 'Geist', fontSize: 13, lineHeight: 18, paddingHorizontal: 14, paddingBottom: 12 },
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
  primaryBtnText: { fontFamily: 'Geist_600SemiBold', fontSize: 12.5 },
  iconAction: { padding: 8, borderRadius: 999 },
  togglePill: { paddingHorizontal: 10, paddingVertical: 5, borderRadius: 999 },
  toggleText: { fontFamily: 'Geist_600SemiBold', fontSize: 12 },
  codeWrap: { flex: 1, padding: 14 },
  codeText: { fontFamily: 'monospace', fontSize: 12, lineHeight: 18 },
});
