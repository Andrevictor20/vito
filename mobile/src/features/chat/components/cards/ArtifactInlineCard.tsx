import React, { useMemo, useState } from 'react';
import { Linking, Modal, Platform, SafeAreaView, ScrollView, Share, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { WebView } from 'react-native-webview';
import * as Clipboard from 'expo-clipboard';
import type { ChatCardPayload } from '../../../../types';
import { useTheme } from '../../../../context/ThemeContext';
import { VitoGlassSurface } from '../../../../components/glass';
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
  const [inlineTab, setInlineTab] = useState<'preview' | 'code'>('preview');
  const [tab, setTab] = useState<'preview' | 'code'>('preview');
  const [copied, setCopied] = useState(false);

  const data = (card.data || {}) as Record<string, unknown>;
  const title = String(data.title || card.title || 'Artefato');
  const kind = String(data.kind || 'html').toLowerCase();
  const code = String(data.code || '');
  const version = Number(data.version || 1);
  const publicUrl = typeof data.public_url === 'string' ? data.public_url.trim() : '';

  const htmlDoc = useMemo(() => buildArtifactHTML(kind, code, title), [kind, code, title]);

  const handleShare = () => {
    void Share.share({ title, message: publicUrl ? `${title}\n${publicUrl}` : code });
  };

  const handleOpenLink = () => {
    if (publicUrl) {
      void Linking.openURL(publicUrl);
    }
  };

  const renderPreviewFrame = (fullHeight: boolean) => {
    if (Platform.OS === 'web') {
      return React.createElement('iframe', {
        srcDoc: htmlDoc,
        title,
        sandbox: 'allow-scripts allow-forms allow-popups allow-same-origin',
        style: {
          width: '100%',
          height: '100%',
          border: 'none',
          backgroundColor: '#fff',
          display: 'block',
        },
      });
    }
    return (
      <WebView
        originWhitelist={['*']}
        source={{ html: htmlDoc }}
        javaScriptEnabled
        domStorageEnabled
        nestedScrollEnabled={!fullHeight}
        style={fullHeight ? { flex: 1 } : styles.webview}
      />
    );
  };

  const handleCopy = () => {
    void Clipboard.setStringAsync(code).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    }).catch(() => {});
  };

  return (
    <>
      <VitoGlassSurface variant="card" borderRadius={20} style={styles.card}>
        <View style={[styles.header, { borderBottomColor: colors.hairline }]}>
          <View style={styles.titleRow}>
            <View style={styles.titleLeft}>
              <Text style={[styles.title, { color: colors.ink }]} numberOfLines={1}>
                {title}
              </Text>
              <View style={[styles.badge, { backgroundColor: colors.glassTintChip }]}>
                <Text style={[styles.badgeText, { color: colors.muted }]}>
                  {kind.toUpperCase()} · v{version}
                </Text>
              </View>
            </View>
            <View style={[styles.segToggle, { backgroundColor: colors.glassTintChip }]}>
              <TouchableOpacity
                style={[styles.segBtn, inlineTab === 'preview' && { backgroundColor: colors.ink }]}
                onPress={() => setInlineTab('preview')}
              >
                <Text style={[styles.segText, { color: inlineTab === 'preview' ? colors.bg : colors.muted }]}>
                  Preview
                </Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.segBtn, inlineTab === 'code' && { backgroundColor: colors.ink }]}
                onPress={() => setInlineTab('code')}
              >
                <Text style={[styles.segText, { color: inlineTab === 'code' ? colors.bg : colors.muted }]}>
                  Código
                </Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>

        <View style={styles.previewWrap}>
          {inlineTab === 'preview' ? (
            renderPreviewFrame(false)
          ) : (
            <ScrollView style={[styles.inlineCodeScroll, { backgroundColor: colors.surf }]} nestedScrollEnabled>
              <Text style={[styles.codeText, { color: colors.ink }]} selectable>
                {code}
              </Text>
            </ScrollView>
          )}
        </View>

        <View style={[styles.actions, { borderTopColor: colors.hairline }]}>
          <TouchableOpacity
            style={[styles.primaryActionBtn, { backgroundColor: colors.ink }]}
            onPress={() => {
              setTab('preview');
              setModalOpen(true);
            }}
          >
            <ProtoUiIcon name="open-in-new" size={13} color={colors.bg} />
            <Text style={[styles.actionText, { color: colors.bg }]}>Tela cheia</Text>
          </TouchableOpacity>
          {Boolean(publicUrl) && (
            <TouchableOpacity style={styles.actionBtn} onPress={handleOpenLink}>
              <ProtoUiIcon name="public" size={14} color={colors.ink} />
              <Text style={[styles.actionText, { color: colors.ink }]}>Abrir link</Text>
            </TouchableOpacity>
          )}
          <TouchableOpacity style={styles.actionBtn} onPress={handleCopy}>
            <ProtoUiIcon name={copied ? 'check' : 'content-copy'} size={14} color={colors.ink} />
            <Text style={[styles.actionText, { color: colors.ink }]}>
              {copied ? 'Copiado' : 'Copiar'}
            </Text>
          </TouchableOpacity>
          <TouchableOpacity style={styles.actionBtn} onPress={handleShare}>
            <ProtoUiIcon name="share" size={14} color={colors.ink} />
            <Text style={[styles.actionText, { color: colors.ink }]}>Enviar</Text>
          </TouchableOpacity>
        </View>
      </VitoGlassSurface>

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
            <TouchableOpacity onPress={handleCopy} style={styles.closeBtn}>
              <ProtoUiIcon name={copied ? 'check' : 'content-copy'} size={18} color={colors.ink} />
            </TouchableOpacity>
            <TouchableOpacity onPress={() => setModalOpen(false)} style={styles.closeBtn}>
              <ProtoUiIcon name="close" size={20} color={colors.ink} />
            </TouchableOpacity>
          </View>
          {tab === 'preview' ? (
            <View style={{ flex: 1 }}>{renderPreviewFrame(true)}</View>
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
  card: { overflow: 'hidden', marginTop: 8 },
  header: { paddingHorizontal: 12, paddingVertical: 10, borderBottomWidth: StyleSheet.hairlineWidth },
  titleRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  titleLeft: { flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: 6 },
  title: { fontFamily: 'Geist_600SemiBold', fontSize: 13.5, flexShrink: 1 },
  badge: { paddingHorizontal: 7, paddingVertical: 2, borderRadius: 999 },
  badgeText: { fontSize: 10, fontWeight: '700' },
  segToggle: { flexDirection: 'row', borderRadius: 999, padding: 2, gap: 2 },
  segBtn: { paddingHorizontal: 8, paddingVertical: 4, borderRadius: 999 },
  segText: { fontSize: 10.5, fontWeight: '600' },
  previewWrap: { height: 280, backgroundColor: '#fff' },
  webview: { flex: 1, backgroundColor: '#fff' },
  inlineCodeScroll: { flex: 1, padding: 12 },
  actions: { flexDirection: 'row', borderTopWidth: StyleSheet.hairlineWidth, alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 10, paddingVertical: 8, gap: 6 },
  primaryActionBtn: { flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 12, paddingVertical: 7, borderRadius: 999 },
  actionBtn: { flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 8, paddingVertical: 6 },
  actionText: { fontSize: 12, fontWeight: '600' },
  modalSafe: { flex: 1 },
  modalHeader: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 12, borderBottomWidth: StyleSheet.hairlineWidth },
  closeBtn: { padding: 4 },
  codeScroll: { flex: 1, padding: 14 },
  codeText: { fontFamily: 'monospace', fontSize: 12, lineHeight: 18 },
});
