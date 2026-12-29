import React, { useMemo } from 'react';
import { Linking, StyleSheet, Text, View } from 'react-native';
import { useTheme } from '../../context/ThemeContext';
import { ProtoUiIcon } from '../../icons/ProtoUiIcons';
import { PressableScale } from '../../theme/vitoMotion';
import { InteractiveRouteMapCanvas } from './InteractiveRouteMapCanvas';
import {
  buildGoogleMapsDirectionsUrl,
  buildRouteMapHtml,
  getGoogleMapsM3Palette,
  type RouteMapData,
} from './routeMapHtml';

export interface InteractiveRouteMapProps {
  data: RouteMapData;
  height?: number;
  borderRadius?: number;
  showFooterActions?: boolean;
}

export const InteractiveRouteMap: React.FC<InteractiveRouteMapProps> = ({
  data,
  height = 190,
  borderRadius = 18,
  showFooterActions = true,
}) => {
  const { isDark } = useTheme();
  const m3 = useMemo(() => getGoogleMapsM3Palette(isDark), [isDark]);
  const html = useMemo(() => buildRouteMapHtml(data, isDark), [data, isDark]);

  const handleOpenExternal = () => {
    const url = buildGoogleMapsDirectionsUrl(data.origin, data.destination);
    void Linking.openURL(url);
  };

  return (
    <View
      style={[
        styles.frame,
        {
          borderRadius,
          backgroundColor: m3.surfaceContainer,
          borderColor: m3.outline,
        },
      ]}
    >
      <View style={styles.mapWrap}>
        <InteractiveRouteMapCanvas html={html} height={height} />
        <View
          style={[
            styles.mapsBadge,
            { backgroundColor: m3.controlBg, borderColor: m3.controlBorder },
          ]}
        >
          <View style={[styles.mapsDot, { backgroundColor: m3.destination }]} />
          <Text style={[styles.mapsBadgeText, { color: m3.onSurface }]}>Maps</Text>
        </View>
      </View>

      {showFooterActions && (
        <View
          style={[
            styles.footerBar,
            { backgroundColor: m3.surface, borderTopColor: m3.outline },
          ]}
        >
          <View style={styles.etaBlock}>
            <Text style={[styles.etaText, { color: data.durationText ? m3.etaGood : m3.onSurface }]} numberOfLines={1}>
              {data.durationText || 'Trajeto pronto'}
            </Text>
            <Text style={[styles.distanceText, { color: m3.onSurfaceVariant }]} numberOfLines={1}>
              {data.distanceText || 'Rota interativa'}
            </Text>
          </View>
          <PressableScale
            onPress={handleOpenExternal}
            accessibilityRole="button"
            accessibilityLabel="Abrir rota no Maps"
          >
            <View style={[styles.ctaPill, { backgroundColor: m3.primary }]}>
              <ProtoUiIcon name="directions" size={16} color={m3.onPrimary} />
              <Text style={[styles.ctaText, { color: m3.onPrimary }]}>Rotas</Text>
            </View>
          </PressableScale>
        </View>
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  frame: {
    overflow: 'hidden',
    width: '100%',
    borderWidth: StyleSheet.hairlineWidth,
  },
  mapWrap: {
    position: 'relative',
  },
  mapsBadge: {
    position: 'absolute',
    top: 10,
    left: 10,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
    borderWidth: StyleSheet.hairlineWidth,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.16,
    shadowRadius: 4,
    elevation: 2,
  },
  mapsDot: {
    width: 7,
    height: 7,
    borderRadius: 4,
  },
  mapsBadgeText: {
    fontFamily: 'Inter_600SemiBold', fontSize: 11.5,
    fontWeight: '600',
    letterSpacing: 0.1,
  },
  footerBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  etaBlock: {
    flex: 1,
    minWidth: 0,
    gap: 1,
  },
  etaText: {
    fontFamily: 'Inter_700Bold', fontSize: 18,
    fontWeight: '700',
    letterSpacing: -0.3,
  },
  distanceText: {
    fontFamily: 'Inter_500Medium', fontSize: 12.5,
    fontWeight: '500',
  },
  ctaPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 16,
    paddingVertical: 9,
    borderRadius: 999,
  },
  ctaText: {
    fontFamily: 'Inter_600SemiBold', fontSize: 13.5,
    fontWeight: '600',
    letterSpacing: 0.1,
  },
});
