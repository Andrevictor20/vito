import React, { useMemo } from 'react';
import { Linking, StyleSheet, Text, View } from 'react-native';
import { useTheme } from '../../context/ThemeContext';
import { ProtoUiIcon } from '../../icons/ProtoUiIcons';
import { VitoGlassSurface } from '../glass';
import { PressableScale } from '../../theme/vitoMotion';
import { InteractiveRouteMapCanvas } from './InteractiveRouteMapCanvas';
import {
  buildGoogleMapsDirectionsUrl,
  buildRouteMapHtml,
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
  borderRadius = 16,
  showFooterActions = true,
}) => {
  const { colors, isDark } = useTheme();
  const html = useMemo(() => buildRouteMapHtml(data, isDark), [data, isDark]);
  const summaryLabel = [data.durationText, data.distanceText].filter(Boolean).join(' · ');

  const handleOpenExternal = () => {
    const url = buildGoogleMapsDirectionsUrl(data.origin, data.destination);
    void Linking.openURL(url);
  };

  return (
    <View style={[styles.frame, { borderRadius, backgroundColor: colors.surf }]}>
      <InteractiveRouteMapCanvas html={html} height={height} />
      {showFooterActions && (
        <View style={styles.footerBar}>
          <View style={styles.summaryRow}>
            <ProtoUiIcon name="directions" size={14} color={colors.acc} />
            <Text style={[styles.summaryText, { color: colors.ink }]} numberOfLines={1}>
              {summaryLabel || 'Trajeto interativo'}
            </Text>
          </View>
          <PressableScale onPress={handleOpenExternal} accessibilityRole="button" accessibilityLabel="Abrir rota no Maps">
            <VitoGlassSurface variant="chip" borderRadius={14} style={styles.openChip}>
              <Text style={[styles.openText, { color: colors.acc }]}>Abrir no Maps</Text>
              <ProtoUiIcon name="open-in-new" size={12} color={colors.acc} />
            </VitoGlassSurface>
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
  },
  footerBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  summaryRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flex: 1,
    minWidth: 0,
  },
  summaryText: {
    fontSize: 13,
    fontWeight: '600',
  },
  openChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  openText: {
    fontSize: 12,
    fontWeight: '600',
  },
});
