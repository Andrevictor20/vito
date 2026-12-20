import React, { useMemo, useState } from 'react';
import { Modal, SafeAreaView, ScrollView, Share, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { WebView } from 'react-native-webview';
import type { ChatCardPayload } from '../../../../types';
import { useTheme } from '../../../../context/ThemeContext';
import { ProtoUiIcon } from '../../../../icons/ProtoUiIcons';

interface ArtifactInlineCardProps {
  card: ChatCardPayload;
}

function buildArtifactHTML(kind: string, code: string, title: string): string {
  const trimmed = code.trim();
  if (kind === 'html') {
    if (/<html[\s>]/i.test(trimmed) || /<!doctype html/i.test(trimmed)) {
      return trimmed;
    }
    return `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${title}</title><style>body{font-family:system-ui,sans-serif;margin:0;padding:14px;background:#fff;color:#0f172a}</style></head><body>${trimmed}</body></html>`;
  }
  if (kind === 'svg') {
    return `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${title}</title><style>html,body{margin:0;height:100%;display:flex;align-items:center;justify-content:center;background:#fff}svg{max-width:100%;max-height:100%}</style></head><body>${trimmed}</body></html>`;
  }
  const escaped = trimmed.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  return `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${title}</title><style>body{font-family:ui-monospace,monospace;margin:0;padding:14px;background:#f8fafc;color:#0f172a;white-space:pre-wrap;font-size:13px}</style></head><body>${escaped}</body></html>`;
}

export const ArtifactInlineCard: React.FC<ArtifactInlineCardProps> = ({ card }) => {
  const { colors } = useTheme();
  const [modalOpen, setModalOpen] = useState(false);
  const [tab, setTab] = useState<'preview' | 'code'>('preview');

  const data = (card.data || {}) as Record<string, unknown>;
  const title = String(data.title || card.title || 'Artefato');
  const kind = String(data.kind || 'html').toLowerCase();
  const code = String(data.code || '');
  const version = Number(data.version || 1);

  const htmlDoc = useMemo(() => buildArtifactHTML(kind, code, title), [kind, code, title]);

  const handleShare = () => {
    void Share.share({ title, message: code });
  };

  return (
    <>
      <View style={[styles.card, { borderColor: colors.line, backgroundColor: colors.bg }]}>
        <View style={[styles.header, { borderBottomColor: colors.line }]}>
          <View style={styles.titleRow}>
            <Text style={[styles.title, { color: colors.ink }]} numberOfLines={1}>
              {title}
            </Text>
            <View style={[styles.badge, { backgroundColor: colors.surf }]}>
              <Text style={[styles.badgeText, { color: colors.muted }]}>
                {kind.toUpperCase()} · v{version}
              </Text>
            </View>
          </View>
        </View>

        <View style={styles.previewWrap}>
          <WebView
            originWhitelist={['about:*', 'data:*']}
            source={{ html: htmlDoc }}
            javaScriptEnabled
            domStorageEnabled={false}
            style={styles.webview}
          />
        </View>

        <View style={[styles.actions, { borderTopColor: colors.line }]}>
          <TouchableOpacity
            style={styles.actionBtn}
            onPress={() => {
              setTab('preview');
              setModalOpen(true);
            }}
          >
            <ProtoUiIcon name="open-in-new" size={14} color={colors.ink} />
            <Text style={[styles.actionText, { color: colors.ink }]}>Tela cheia</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={styles.actionBtn}
            onPress={() => {
              setTab('code');
              setModalOpen(true);
            }}
          >
            <Text style={[styles.actionText, { color: colors.ink }]}>{'</>'} Código</Text>
          </TouchableOpacity>
          <TouchableOpacity style={styles.actionBtn} onPress={handleShare}>
            <ProtoUiIcon name="share" size={14} color={colors.ink} />
            <Text style={[styles.actionText, { color: colors.ink }]}>Compartilhar</Text>
          </TouchableOpacity>
        </View>
      </View>

      <Modal visible={modalOpen} animationType="slide" onRequestClose={() => setModalOpen(false)}>
        <SafeAreaView style={[styles.modalSafe, { backgroundColor: colors.bg }]}>
          <View style={[styles.modalHeader, { borderBottomColor: colors.line }]}>
            <Text style={[styles.title, { color: colors.ink, flex: 1 }]} numberOfLines={1}>
              {title}
            </Text>
            <TouchableOpacity
              onPress={() => setTab(tab === 'preview' ? 'code' : 'preview')}
              style={[styles.badge, { backgroundColor: colors.surf }]}
            >
              <Text style={[styles.actionText, { color: colors.ink }]}>
                {tab === 'preview' ? 'Ver Código' : 'Ver Preview'}
              </Text>
            </TouchableOpacity>
            <TouchableOpacity onPress={() => setModalOpen(false)} style={styles.closeBtn}>
              <ProtoUiIcon name="close" size={20} color={colors.ink} />
            </TouchableOpacity>
          </View>
          {tab === 'preview' ? (
            <WebView
              originWhitelist={['about:*', 'data:*']}
              source={{ html: htmlDoc }}
              javaScriptEnabled
              domStorageEnabled={false}
              style={{ flex: 1 }}
            />
          ) : (
            <ScrollView style={[styles.codeScroll, { backgroundColor: colors.surf }]}>
              <Text style={[styles.codeText, { color: colors.ink }]} selectable>
                {code}
              </Text>
            </ScrollView>
          )}
        </SafeAreaView>
      </Modal>
    </>
  );
};

const styles = StyleSheet.create({
  card: { borderRadius: 16, borderWidth: 1, overflow: 'hidden', marginTop: 8 },
  header: { paddingHorizontal: 12, paddingVertical: 10, borderBottomWidth: StyleSheet.hairlineWidth },
  titleRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  title: { fontSize: 14, fontWeight: '700', flexShrink: 1 },
  badge: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: 999 },
  badgeText: { fontSize: 10, fontWeight: '700' },
  previewWrap: { height: 260, backgroundColor: '#fff' },
  webview: { flex: 1, backgroundColor: '#fff' },
  actions: { flexDirection: 'row', borderTopWidth: StyleSheet.hairlineWidth, justifyContent: 'space-around', paddingVertical: 8 },
  actionBtn: { flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 8, paddingVertical: 4 },
  actionText: { fontSize: 12, fontWeight: '600' },
  modalSafe: { flex: 1 },
  modalHeader: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 12, borderBottomWidth: StyleSheet.hairlineWidth },
  closeBtn: { padding: 4 },
  codeScroll: { flex: 1, padding: 14 },
  codeText: { fontFamily: 'monospace', fontSize: 12, lineHeight: 18 },
});
