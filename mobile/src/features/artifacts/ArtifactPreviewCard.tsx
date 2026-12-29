import React, { useMemo } from 'react';
import { Platform, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { WebView } from 'react-native-webview';
import { useTheme } from '../../context/ThemeContext';
import { ProtoUiIcon, type ProtoUiIconName } from '../../icons/ProtoUiIcons';
import { hapticFeedback } from '../../theme/motion';
import { buildArtifactPreviewDoc, type ArtifactEntry } from './artifactPreviewUtils';

interface ArtifactPreviewCardProps {
  entry: ArtifactEntry;
  onOpen: (entry: ArtifactEntry) => void;
  onShare: (entry: ArtifactEntry) => void;
  onMore: (entry: ArtifactEntry) => void;
}

function categoryVisual(
  entry: ArtifactEntry,
  colors: ReturnType<typeof useTheme>['colors']
): { icon: ProtoUiIconName; color: string; bg: string } {
  if (entry.category === 'presentation') {
    return { icon: 'view-kanban', color: colors.purple, bg: colors.purpleBg };
  }
  if (entry.category === 'guide') {
    return { icon: 'summarize', color: colors.acc, bg: colors.greenBg };
  }
  if (entry.category === 'code') {
    return { icon: 'code', color: colors.orange, bg: colors.orangeBg };
  }
  return { icon: 'artifacts', color: colors.blue, bg: colors.blueBg };
}

export const ArtifactPreviewCard: React.FC<ArtifactPreviewCardProps> = ({
  entry,
  onOpen,
  onShare,
  onMore,
}) => {
  const { colors } = useTheme();
  const vis = categoryVisual(entry, colors);
  const previewDoc = useMemo(
    () =>
      buildArtifactPreviewDoc(entry, {
        bg: colors.bg,
        ink: colors.ink,
        muted: colors.muted,
        accent: vis.color,
      }),
    [entry, colors.bg, colors.ink, colors.muted, vis.color]
  );

  return (
    <TouchableOpacity
      activeOpacity={0.85}
      onPress={() => {
        hapticFeedback.selection();
        onOpen(entry);
      }}
      style={[
        styles.frame,
        { backgroundColor: colors.surfaceContainer },
      ]}
      accessibilityRole="button"
      accessibilityLabel={`Abrir artefato ${entry.title}`}
    >
      {/* Prévia visual ao vivo em miniatura antes de abrir */}
      <View style={[styles.previewViewport, { backgroundColor: colors.bg }]} pointerEvents="none">
        {entry.isHtmlRenderable ? (
          Platform.OS === 'web' ? (
            React.createElement('iframe', {
              srcDoc: previewDoc,
              title: `Prévia de ${entry.title}`,
              sandbox: 'allow-scripts allow-same-origin',
              loading: 'lazy',
              style: {
                position: 'absolute',
                top: 0,
                left: 0,
                width: '250%',
                height: '450px',
                maxWidth: 'none',
                maxHeight: 'none',
                border: 'none',
                transform: 'scale(0.4)',
                transformOrigin: 'top left',
                pointerEvents: 'none',
                display: 'block',
                backgroundColor: colors.bg,
              },
            })
          ) : (
            <WebView
              originWhitelist={['*']}
              source={{ html: previewDoc }}
              javaScriptEnabled
              scrollEnabled={false}
              pointerEvents="none"
              style={styles.nativePreviewWebView}
            />
          )
        ) : (
          <View style={styles.slidePreviewBox}>
            <View style={[styles.tagPill, { backgroundColor: vis.bg }]}>
              <Text style={[styles.slideTag, { color: vis.color }]}>{entry.previewTag}</Text>
            </View>
            <Text style={[styles.slideHeadline, { color: colors.ink }]} numberOfLines={2}>
              {entry.previewHeadline}
            </Text>
            <Text style={[styles.slideExcerpt, { color: colors.muted }]} numberOfLines={2}>
              {entry.previewExcerpt}
            </Text>
          </View>
        )}

        <View style={[styles.kindBadge, { backgroundColor: colors.surfaceContainerHigh }]}>
          <View style={[styles.kindDot, { backgroundColor: vis.color }]} />
          <Text style={[styles.kindBadgeText, { color: colors.ink }]}>
            {entry.slides.length > 1 ? `${entry.slides.length} slides` : entry.categoryLabel}
          </Text>
        </View>
      </View>

      {/* Rodapé limpo estilo Claude Mobile + Vito DS v6 */}
      <View style={styles.footer}>
        <View style={[styles.tile, { backgroundColor: vis.bg }]}>
          <ProtoUiIcon name={vis.icon} size={18} color={vis.color} />
        </View>
        <View style={styles.info}>
          <Text style={[styles.title, { color: colors.ink }]} numberOfLines={1}>
            {entry.title}
          </Text>
          <Text style={[styles.sub, { color: colors.muted }]} numberOfLines={1}>
            {entry.metaLabel}
          </Text>
        </View>
        <TouchableOpacity
          onPress={() => {
            hapticFeedback.selection();
            onShare(entry);
          }}
          style={styles.miniAct}
          hitSlop={6}
          accessibilityLabel={`Compartilhar ${entry.title}`}
        >
          <ProtoUiIcon name="share" size={18} color={colors.muted} />
        </TouchableOpacity>
        <TouchableOpacity
          onPress={() => {
            hapticFeedback.selection();
            onMore(entry);
          }}
          style={styles.miniAct}
          hitSlop={6}
          accessibilityLabel={`Mais ações de ${entry.title}`}
        >
          <ProtoUiIcon name="more-horiz" size={18} color={colors.muted} />
        </TouchableOpacity>
      </View>
    </TouchableOpacity>
  );
};

const styles = StyleSheet.create({
  frame: {
    borderRadius: 22,
    padding: 8,
    paddingBottom: 4,
    marginBottom: 14,
  },
  previewViewport: {
    width: '100%',
    height: 180,
    borderRadius: 16,
    overflow: 'hidden',
    position: 'relative',
  },
  nativePreviewWebView: { flex: 1, backgroundColor: 'transparent' },
  slidePreviewBox: { flex: 1, paddingHorizontal: 20, paddingVertical: 16, alignItems: 'center', justifyContent: 'center', gap: 6 },
  tagPill: { paddingHorizontal: 10, paddingVertical: 3, borderRadius: 999, marginBottom: 2 },
  slideTag: { fontFamily: 'Inter_600SemiBold', fontSize: 11.5 },
  slideHeadline: { fontFamily: 'Inter_600SemiBold', fontSize: 16.5, lineHeight: 22, textAlign: 'center' },
  slideExcerpt: { fontFamily: 'Inter_400Regular', fontSize: 12.5, lineHeight: 18, textAlign: 'center', maxWidth: 280 },
  kindBadge: {
    position: 'absolute',
    bottom: 10,
    right: 10,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 999,
  },
  kindDot: { width: 6, height: 6, borderRadius: 3 },
  kindBadgeText: { fontFamily: 'Inter_600SemiBold', fontSize: 11 },
  footer: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 6, paddingVertical: 10 },
  tile: { width: 38, height: 38, borderRadius: 11, alignItems: 'center', justifyContent: 'center', flexShrink: 0 },
  info: { flex: 1, minWidth: 0 },
  title: { fontFamily: 'Inter_600SemiBold', fontSize: 15, lineHeight: 20 },
  sub: { fontFamily: 'Inter_400Regular', fontSize: 12.5, marginTop: 1 },
  miniAct: { width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center', flexShrink: 0 },
});
