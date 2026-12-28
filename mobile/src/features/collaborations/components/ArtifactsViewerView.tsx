import React, { useMemo, useState } from 'react';
import {
  Platform,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { WebView } from 'react-native-webview';
import { useTheme } from '../../../context/ThemeContext';
import { ProtoUiIcon } from '../../../icons/ProtoUiIcons';
import { tokens, v5Radii } from '../../../theme/tokens';

export interface ArtifactsViewerItem {
  id: string;
  title: string;
  kind?: string;
  code: string;
  public_url?: string;
  description?: string;
}

interface ArtifactsViewerViewProps {
  item: ArtifactsViewerItem;
  onShareLink?: (item: ArtifactsViewerItem) => void;
  onAskVito?: (item: ArtifactsViewerItem, slideIndex: number) => void;
}

function splitSlides(code: string): string[] {
  const trimmed = (code || '').trim();
  if (!trimmed) return [''];
  const bySection = trimmed.split(/(?=<section[\s>])|(?=\n---\n)/i).map((s) => s.trim()).filter(Boolean);
  if (bySection.length > 1) return bySection;
  return [trimmed];
}

function buildSlideHtml(title: string, kind: string, content: string): string {
  const k = kind.toLowerCase();
  if (k === 'html') {
    if (/<html[\s>]/i.test(content) || /<!doctype html/i.test(content)) {
      return content;
    }
    return `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${title}</title><style>body{font-family:system-ui,sans-serif;margin:0;padding:16px;background:#fff;color:#0f172a}</style></head><body>${content}</body></html>`;
  }
  if (k === 'svg') {
    return `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${title}</title><style>html,body{margin:0;height:100%;display:flex;align-items:center;justify-content:center;background:#fff}svg{max-width:100%;max-height:100%}</style></head><body>${content}</body></html>`;
  }
  const escaped = content.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  return `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${title}</title><style>body{font-family:ui-monospace,monospace;margin:0;padding:16px;background:#f8fafc;color:#0f172a;white-space:pre-wrap;font-size:13px}</style></head><body>${escaped}</body></html>`;
}

export const ArtifactsViewerView: React.FC<ArtifactsViewerViewProps> = ({
  item,
  onShareLink,
  onAskVito,
}) => {
  const { colors } = useTheme();
  const slides = useMemo(() => splitSlides(item.code), [item.code]);
  const [slideIndex, setSlideIndex] = useState(0);
  const [viewMode, setViewMode] = useState<'preview' | 'code'>('preview');

  const safeIndex = Math.min(Math.max(slideIndex, 0), Math.max(slides.length - 1, 0));
  const currentSlide = slides[safeIndex] ?? '';
  const slideHtml = useMemo(
    () => buildSlideHtml(item.title, item.kind || 'html', currentSlide),
    [item.title, item.kind, currentSlide],
  );

  const handleShare = () => {
    if (onShareLink) {
      onShareLink(item);
      return;
    }
    void Share.share({
      title: item.title,
      message: item.public_url ? `${item.title}\n${item.public_url}` : item.code,
    });
  };

  return (
    <View style={styles.root}>
      <View style={[styles.toolbar, { borderBottomColor: colors.hairline }]}>
        <Text style={[styles.counter, { color: colors.muted }]}>
          Slide {safeIndex + 1} de {slides.length}
        </Text>
        <TouchableOpacity
          onPress={() => setViewMode((m) => (m === 'preview' ? 'code' : 'preview'))}
          style={[styles.togglePill, { backgroundColor: colors.glassTintChip }]}
        >
          <Text style={[styles.toggleText, { color: colors.ink }]}>
            {viewMode === 'preview' ? 'Ver Código' : 'Ver Preview'}
          </Text>
        </TouchableOpacity>
      </View>

      <View style={styles.canvas}>
        {viewMode === 'preview' ? (
          Platform.OS === 'web' ? (
            React.createElement('iframe', {
              srcDoc: slideHtml,
              title: `${item.title} — Slide ${safeIndex + 1}`,
              sandbox: 'allow-scripts allow-forms allow-popups allow-same-origin',
              style: { width: '100%', height: '100%', border: 'none', backgroundColor: '#fff', flex: 1 },
            })
          ) : (
            <WebView
              originWhitelist={['*']}
              source={{ html: slideHtml }}
              javaScriptEnabled
              domStorageEnabled
              style={styles.webview}
            />
          )
        ) : (
          <ScrollView style={[styles.codeWrap, { backgroundColor: colors.surf }]}>
            <Text style={[styles.codeText, { color: colors.ink }]} selectable>
              {currentSlide}
            </Text>
          </ScrollView>
        )}
      </View>

      <View style={[styles.navRow, { borderTopColor: colors.hairline }]}>
        <TouchableOpacity
          onPress={() => setSlideIndex((i) => Math.max(i - 1, 0))}
          disabled={safeIndex === 0}
          style={[styles.navBtn, { borderColor: colors.hairline, opacity: safeIndex === 0 ? 0.4 : 1 }]}
        >
          <ProtoUiIcon name="chevron-left" size={16} color={colors.ink} />
          <Text style={[styles.navBtnText, { color: colors.ink }]}>Anterior</Text>
        </TouchableOpacity>
        <TouchableOpacity
          onPress={() => setSlideIndex((i) => Math.min(i + 1, slides.length - 1))}
          disabled={safeIndex >= slides.length - 1}
          style={[
            styles.navBtn,
            { borderColor: colors.hairline, opacity: safeIndex >= slides.length - 1 ? 0.4 : 1 },
          ]}
        >
          <Text style={[styles.navBtnText, { color: colors.ink }]}>Próximo</Text>
          <ProtoUiIcon name="chevron-right" size={16} color={colors.ink} />
        </TouchableOpacity>
      </View>

      <View style={styles.actionsRow}>
        <TouchableOpacity
          onPress={handleShare}
          style={[styles.secondaryBtn, { borderColor: colors.hairline }]}
        >
          <ProtoUiIcon name="share" size={15} color={colors.ink} />
          <Text style={[styles.secondaryBtnText, { color: colors.ink }]}>Compartilhar link</Text>
        </TouchableOpacity>
        {onAskVito && (
          <TouchableOpacity
            onPress={() => onAskVito(item, safeIndex)}
            style={[styles.primaryBtn, { backgroundColor: colors.ink }]}
          >
            <ProtoUiIcon name="auto-awesome" size={15} color={colors.bg} />
            <Text style={[styles.primaryBtnText, { color: colors.bg }]}>Perguntar ao Vito</Text>
          </TouchableOpacity>
        )}
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  root: { flex: 1 },
  toolbar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingBottom: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  counter: { fontFamily: tokens.typography.family.medium, fontSize: 13 },
  togglePill: { paddingHorizontal: 10, paddingVertical: 5, borderRadius: 999 },
  toggleText: { fontFamily: tokens.typography.family.semibold, fontSize: 12 },
  canvas: { flex: 1, minHeight: 280 },
  webview: { flex: 1 },
  codeWrap: { flex: 1, padding: 14 },
  codeText: { fontFamily: 'monospace', fontSize: 12, lineHeight: 18 },
  navRow: {
    flexDirection: 'row',
    gap: 10,
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  navBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    minHeight: 40,
    borderRadius: v5Radii.md,
    borderWidth: StyleSheet.hairlineWidth,
  },
  navBtnText: { fontFamily: tokens.typography.family.semibold, fontSize: 13 },
  actionsRow: {
    flexDirection: 'row',
    gap: 10,
    paddingHorizontal: 16,
    paddingBottom: 12,
  },
  secondaryBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    minHeight: 42,
    borderRadius: 999,
    borderWidth: StyleSheet.hairlineWidth,
  },
  secondaryBtnText: { fontFamily: tokens.typography.family.medium, fontSize: 13 },
  primaryBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    minHeight: 42,
    borderRadius: 999,
  },
  primaryBtnText: { fontFamily: tokens.typography.family.semibold, fontSize: 13 },
});
