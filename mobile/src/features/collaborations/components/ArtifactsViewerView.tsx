import React, { useMemo, useState } from 'react';
import {
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import * as Clipboard from 'expo-clipboard';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { WebView } from 'react-native-webview';
import { VitoOrgControl } from '../../../components/ui/VitoOrgControl';
import { useTheme } from '../../../context/ThemeContext';
import { ProtoUiIcon } from '../../../icons/ProtoUiIcons';
import { tokens } from '../../../theme/tokens';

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
  if (/<!doctype\s+html/i.test(trimmed) || /<html[\s>]/i.test(trimmed)) {
    return [trimmed];
  }
  const bySection = trimmed
    .split(/(?=<section[\s>])|\n---\n/i)
    .map((s) => s.replace(/^---\s*$/gm, '').trim())
    .filter(Boolean);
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
  const insets = useSafeAreaInsets();
  const slides = useMemo(() => splitSlides(item.code), [item.code]);
  const [slideIndex, setSlideIndex] = useState(0);
  const [viewMode, setViewMode] = useState<'preview' | 'code'>('preview');
  const [copiedCode, setCopiedCode] = useState(false);

  const safeIndex = Math.min(Math.max(slideIndex, 0), Math.max(slides.length - 1, 0));
  const currentSlide = slides[safeIndex] ?? '';
  const slideHtml = useMemo(
    () => buildSlideHtml(item.title, item.kind || 'html', currentSlide),
    [item.title, item.kind, currentSlide],
  );

  const handleCopyCode = async () => {
    await Clipboard.setStringAsync(currentSlide);
    setCopiedCode(true);
    setTimeout(() => setCopiedCode(false), 1800);
  };

  return (
    <View style={styles.root}>
      <View style={styles.toolbar}>
        <VitoOrgControl<'preview' | 'code'>
          variant="segmented"
          value={viewMode}
          onChange={setViewMode}
          options={[
            { key: 'preview', label: 'Visualizar' },
            { key: 'code', label: 'Código' },
          ]}
        />
        {slides.length > 1 ? (
          <View style={[styles.counterPill, { backgroundColor: colors.surfaceContainerHigh }]}>
            <Text style={[styles.counter, { color: colors.ink }]}>
              {safeIndex + 1} / {slides.length}
            </Text>
          </View>
        ) : viewMode === 'code' ? (
          <TouchableOpacity
            onPress={() => void handleCopyCode()}
            style={[styles.copyChip, { backgroundColor: colors.surfaceContainerHigh }]}
          >
            <ProtoUiIcon name={copiedCode ? 'check' : 'content-copy'} size={14} color={colors.ink} />
            <Text style={[styles.copyChipText, { color: colors.ink }]}>
              {copiedCode ? 'Copiado' : 'Copiar'}
            </Text>
          </TouchableOpacity>
        ) : null}
      </View>

      <View style={[styles.canvas, { backgroundColor: colors.surfaceContainerLow }]}>
        {viewMode === 'preview' ? (
          Platform.OS === 'web' ? (
            React.createElement('iframe', {
              srcDoc: slideHtml,
              title: `${item.title} — ${safeIndex + 1}`,
              sandbox: 'allow-scripts allow-forms allow-popups allow-same-origin allow-modals',
              style: { width: '100%', height: '100%', border: 'none', backgroundColor: '#ffffff', flex: 1 },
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
          <ScrollView style={[styles.codeWrap, { backgroundColor: colors.surfaceContainer }]}>
            <Text style={[styles.codeText, { color: colors.ink }]} selectable>
              {currentSlide}
            </Text>
          </ScrollView>
        )}
      </View>

      <View style={[styles.bottomBar, { paddingBottom: Math.max(insets.bottom, 14), borderTopColor: colors.hairline }]}>
        {slides.length > 1 && (
          <View style={styles.navRow}>
            <TouchableOpacity
              onPress={() => setSlideIndex((i) => Math.max(i - 1, 0))}
              disabled={safeIndex === 0}
              style={[styles.navBtn, { backgroundColor: colors.surfaceContainerHigh, opacity: safeIndex === 0 ? 0.4 : 1 }]}
            >
              <ProtoUiIcon name="chevron-left" size={16} color={colors.ink} />
              <Text style={[styles.navBtnText, { color: colors.ink }]}>Anterior</Text>
            </TouchableOpacity>
            <TouchableOpacity
              onPress={() => setSlideIndex((i) => Math.min(i + 1, slides.length - 1))}
              disabled={safeIndex >= slides.length - 1}
              style={[styles.navBtn, { backgroundColor: colors.surfaceContainerHigh, opacity: safeIndex >= slides.length - 1 ? 0.4 : 1 }]}
            >
              <Text style={[styles.navBtnText, { color: colors.ink }]}>Próximo</Text>
              <ProtoUiIcon name="chevron-right" size={16} color={colors.ink} />
            </TouchableOpacity>
          </View>
        )}

        <View style={styles.actionsRow}>
          {onShareLink && (
            <TouchableOpacity
              onPress={() => onShareLink(item)}
              style={[styles.secondaryBtn, { backgroundColor: colors.surfaceContainerHigh }]}
            >
              <ProtoUiIcon name="link" size={16} color={colors.ink} />
              <Text style={[styles.secondaryBtnText, { color: colors.ink }]}>Copiar link</Text>
            </TouchableOpacity>
          )}
          {onAskVito && (
            <TouchableOpacity
              onPress={() => onAskVito(item, safeIndex)}
              style={[styles.primaryBtn, { backgroundColor: colors.primary }]}
            >
              <ProtoUiIcon name="auto-awesome" size={15} color={colors.onPrimary} />
              <Text style={[styles.primaryBtnText, { color: colors.onPrimary }]}>Ajustar com Vito</Text>
            </TouchableOpacity>
          )}
        </View>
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
    paddingVertical: 10,
    gap: 10,
  },
  counterPill: { paddingHorizontal: 10, paddingVertical: 5, borderRadius: 999 },
  counter: { fontFamily: tokens.typography.family.semibold, fontSize: 12.5, fontVariant: ['tabular-nums'] },
  copyChip: { flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 12, paddingVertical: 7, borderRadius: 999 },
  copyChipText: { fontFamily: tokens.typography.family.semibold, fontSize: 12.5 },
  canvas: { flex: 1, minHeight: 280, overflow: 'hidden' },
  webview: { flex: 1 },
  codeWrap: { flex: 1, padding: 14 },
  codeText: { fontFamily: 'monospace', fontSize: 12.5, lineHeight: 19 },
  bottomBar: { borderTopWidth: StyleSheet.hairlineWidth, paddingTop: 10, gap: 10 },
  navRow: { flexDirection: 'row', gap: 10, paddingHorizontal: 16 },
  navBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    minHeight: 42,
    borderRadius: 999,
  },
  navBtnText: { fontFamily: tokens.typography.family.semibold, fontSize: 13.5 },
  actionsRow: { flexDirection: 'row', gap: 10, paddingHorizontal: 16 },
  secondaryBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    minHeight: 44,
    borderRadius: 999,
  },
  secondaryBtnText: { fontFamily: tokens.typography.family.semibold, fontSize: 13.5 },
  primaryBtn: {
    flex: 1.2,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    minHeight: 44,
    borderRadius: 999,
  },
  primaryBtnText: { fontFamily: tokens.typography.family.semibold, fontSize: 13.5 },
});
