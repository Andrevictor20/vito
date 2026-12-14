import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useTheme } from '../../../../context/ThemeContext';
import { ProtoUiIcon } from '../../../../icons/ProtoUiIcons';
import { InteractiveRouteMap } from '../../../../components/maps/InteractiveRouteMap';
import type { BotCommuteResult } from '../../types/bots';

export interface RoutineCommuteWidgetProps {
  commute: BotCommuteResult;
  fallbackSummary?: string;
}

export const RoutineCommuteWidget: React.FC<RoutineCommuteWidgetProps> = ({
  commute,
  fallbackSummary,
}) => {
  const { colors } = useTheme();
  const durationText =
    commute.duration_sec && commute.duration_sec > 0
      ? `${Math.ceil(commute.duration_sec / 60)} min`
      : undefined;
  const distanceText =
    commute.distance_meters && commute.distance_meters > 0
      ? `${(commute.distance_meters / 1000).toFixed(1).replace('.', ',')} km`
      : undefined;

  return (
    <View style={styles.wrap}>
      <View style={styles.topRow}>
        {!!commute.leave_at && (
          <View style={[styles.leaveBadge, { backgroundColor: colors.blueBg }]}>
            <ProtoUiIcon name="schedule" size={14} color={colors.blue} />
            <Text style={[styles.leaveText, { color: colors.blue }]}>
              Sair às {commute.leave_at}
            </Text>
          </View>
        )}
        {!!commute.traffic_status && (
          <View style={[styles.statusBadge, { backgroundColor: colors.surf }]}>
            <Text style={[styles.statusText, { color: colors.ink }]}>{commute.traffic_status}</Text>
          </View>
        )}
      </View>

      {(commute.origin || commute.destination) && (
        <View style={styles.routeLine}>
          <ProtoUiIcon name="place" size={15} color={colors.muted} />
          <Text style={[styles.routeText, { color: colors.ink }]} numberOfLines={2}>
            {commute.origin && commute.destination
              ? `${commute.origin} → ${commute.destination}`
              : commute.destination || commute.origin}
          </Text>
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
        height={190}
        borderRadius={16}
      />

      {!!(commute.summary || fallbackSummary) && (
        <Text style={[styles.summary, { color: colors.muted }]}>
          {commute.summary || fallbackSummary}
        </Text>
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  wrap: { gap: 10 },
  topRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8 },
  leaveBadge: { flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 10, paddingVertical: 5, borderRadius: 999 },
  leaveText: { fontSize: 12.5, fontWeight: '700' },
  statusBadge: { paddingHorizontal: 10, paddingVertical: 5, borderRadius: 999 },
  statusText: { fontSize: 12, fontWeight: '600' },
  routeLine: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  routeText: { flex: 1, fontSize: 13.5, fontWeight: '600' },
  summary: { fontSize: 13, lineHeight: 19 },
});
