import React, { useMemo } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useTheme } from '../../../../context/ThemeContext';
import { ProtoUiIcon } from '../../../../icons/ProtoUiIcons';
import { InteractiveRouteMap } from '../../../../components/maps/InteractiveRouteMap';
import { getGoogleMapsM3Palette } from '../../../../components/maps/routeMapHtml';
import type { BotCommuteResult } from '../../types/routines';

export interface RoutineCommuteWidgetProps {
  commute: BotCommuteResult;
  fallbackSummary?: string;
}

export const RoutineCommuteWidget: React.FC<RoutineCommuteWidgetProps> = ({
  commute,
  fallbackSummary,
}) => {
  const { isDark } = useTheme();
  const m3 = useMemo(() => getGoogleMapsM3Palette(isDark), [isDark]);
  const durationText =
    commute.duration_sec && commute.duration_sec > 0
      ? `${Math.ceil(commute.duration_sec / 60)} min`
      : undefined;
  const distanceText =
    commute.distance_meters && commute.distance_meters > 0
      ? `${(commute.distance_meters / 1000).toFixed(1).replace('.', ',')} km`
      : undefined;

  return (
    <View
      style={[
        styles.wrap,
        {
          backgroundColor: m3.surface,
          borderColor: m3.outline,
        },
      ]}
    >
      {(!!commute.leave_at || !!commute.traffic_status) && (
        <View style={styles.topRow}>
          {!!commute.leave_at && (
            <View style={[styles.leaveBadge, { backgroundColor: m3.primaryContainer }]}>
              <ProtoUiIcon name="schedule" size={14} color={m3.onPrimaryContainer} />
              <Text style={[styles.leaveText, { color: m3.onPrimaryContainer }]}>
                Sair às {commute.leave_at}
              </Text>
            </View>
          )}
          {!!commute.traffic_status && (
            <View style={[styles.statusBadge, { backgroundColor: m3.surfaceContainer }]}>
              <Text style={[styles.statusText, { color: m3.onSurfaceVariant }]}>
                {commute.traffic_status}
              </Text>
            </View>
          )}
        </View>
      )}

      {(commute.origin || commute.destination) && (
        <View style={[styles.stopsBox, { backgroundColor: m3.surfaceContainer }]}>
          {!!commute.origin && (
            <View style={styles.stopRow}>
              <View style={styles.rail}>
                <View style={[styles.originDot, { borderColor: m3.primary, backgroundColor: m3.surface }]} />
                {!!commute.destination && (
                  <View style={[styles.railLine, { borderColor: m3.outline }]} />
                )}
              </View>
              <Text style={[styles.stopText, { color: m3.onSurfaceVariant }]} numberOfLines={1}>
                {commute.origin}
              </Text>
            </View>
          )}
          {!!commute.destination && (
            <View style={styles.stopRow}>
              <View style={styles.rail}>
                <ProtoUiIcon name="place" size={16} color={m3.destination} />
              </View>
              <Text
                style={[styles.stopText, styles.destText, { color: m3.onSurface }]}
                numberOfLines={1}
              >
                {commute.destination}
              </Text>
            </View>
          )}
        </View>
      )}

      <InteractiveRouteMap
        data={{
          origin: commute.origin,
          destination: commute.destination,
          originLat: commute.origin_lat,
          originLng: commute.origin_lng,
          destLat: commute.dest_lat,
          destLng: commute.dest_lng,
          durationText,
          distanceText,
          leaveAt: commute.leave_at,
          trafficStatus: commute.traffic_status,
        }}
        height={196}
        borderRadius={18}
      />

      {!!(commute.summary || fallbackSummary) && (
        <Text style={[styles.summary, { color: m3.onSurfaceVariant }]}>
          {commute.summary || fallbackSummary}
        </Text>
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  wrap: {
    gap: 10,
    padding: 12,
    borderRadius: 24,
    borderWidth: StyleSheet.hairlineWidth,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.08,
    shadowRadius: 8,
    elevation: 2,
  },
  topRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8 },
  leaveBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
  },
  leaveText: { fontFamily: 'Inter_600SemiBold', fontSize: 12.5, fontWeight: '600' },
  statusBadge: { paddingHorizontal: 10, paddingVertical: 5, borderRadius: 999 },
  statusText: { fontFamily: 'Inter_500Medium', fontSize: 12, fontWeight: '500' },
  stopsBox: {
    borderRadius: 16,
    paddingHorizontal: 12,
    paddingVertical: 9,
    gap: 2,
  },
  stopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    minHeight: 22,
  },
  rail: {
    width: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  originDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
    borderWidth: 2.5,
  },
  railLine: {
    position: 'absolute',
    top: 13,
    height: 14,
    borderLeftWidth: 1.5,
    borderStyle: 'dotted',
  },
  stopText: { flex: 1, fontFamily: 'Inter_400Regular', fontSize: 13, fontWeight: '400' },
  destText: { fontWeight: '600' },
  summary: { fontFamily: 'Inter_400Regular', fontSize: 13, lineHeight: 19, paddingHorizontal: 2 },
});
