import React, { useMemo } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { ChatCardPayload } from '../../../../types';
import { useTheme } from '../../../../context/ThemeContext';
import { ProtoUiIcon } from '../../../../icons/ProtoUiIcons';
import { InteractiveRouteMap } from '../../../../components/maps/InteractiveRouteMap';
import { getGoogleMapsM3Palette } from '../../../../components/maps/routeMapHtml';

export interface RouteMapInlineCardProps {
  card: ChatCardPayload;
}

function asString(val: unknown): string {
  return typeof val === 'string' ? val.trim() : '';
}

function asNumber(val: unknown): number | undefined {
  return typeof val === 'number' && Number.isFinite(val) ? val : undefined;
}

function formatLeaveAtTime(raw: string): string {
  if (!raw) return '';
  const hhmm = raw.match(/\b(\d{1,2}:\d{2})\b/);
  const parsed = new Date(raw);
  if (!Number.isNaN(parsed.getTime()) && raw.includes('T')) {
    return parsed.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
  }
  return hhmm ? hhmm[1] : raw;
}

export const RouteMapInlineCard: React.FC<RouteMapInlineCardProps> = ({ card }) => {
  const { isDark } = useTheme();
  const m3 = useMemo(() => getGoogleMapsM3Palette(isDark), [isDark]);
  const data = card.data || {};
  const origin = asString(data.origin);
  const destination = asString(data.destination);
  const durationSec = asNumber(data.duration_sec);
  const distanceMeters = asNumber(data.distance_meters);
  const leaveAtFormatted = formatLeaveAtTime(asString(data.leave_at));

  const durationText =
    durationSec && durationSec > 0 ? `${Math.ceil(durationSec / 60)} min` : undefined;
  const distanceText =
    distanceMeters && distanceMeters > 0
      ? `${(distanceMeters / 1000).toFixed(1).replace('.', ',')} km`
      : undefined;

  return (
    <View
      style={[
        styles.card,
        {
          backgroundColor: m3.surface,
          borderColor: m3.outline,
        },
      ]}
    >
      <View style={styles.header}>
        <View style={[styles.iconBox, { backgroundColor: m3.primaryContainer }]}>
          <ProtoUiIcon name="directions" size={20} color={m3.onPrimaryContainer} />
        </View>
        <View style={styles.headerText}>
          <Text style={[styles.eyebrow, { color: m3.onPrimaryContainer }]}>Google Maps · Rota</Text>
          <Text style={[styles.title, { color: m3.onSurface }]} numberOfLines={2}>
            {card.title || destination || origin || 'Trajeto calculado'}
          </Text>
        </View>
        {!!leaveAtFormatted && (
          <View style={[styles.leaveBadge, { backgroundColor: m3.primaryContainer }]}>
            <ProtoUiIcon name="schedule" size={13} color={m3.onPrimaryContainer} />
            <Text style={[styles.leaveText, { color: m3.onPrimaryContainer }]}>
              Saia às {leaveAtFormatted}
            </Text>
          </View>
        )}
      </View>

      {(!!origin || !!destination) && (
        <View style={[styles.stopsBox, { backgroundColor: m3.surfaceContainer }]}>
          {!!origin && (
            <View style={styles.stopRow}>
              <View style={styles.rail}>
                <View style={[styles.originDot, { borderColor: m3.primary }]} />
                {!!destination && <View style={[styles.railLine, { borderColor: m3.outline }]} />}
              </View>
              <Text style={[styles.stopText, { color: m3.onSurfaceVariant }]} numberOfLines={1}>
                {origin}
              </Text>
            </View>
          )}
          {!!destination && (
            <View style={styles.stopRow}>
              <View style={styles.rail}>
                <ProtoUiIcon name="place" size={16} color={m3.destination} />
              </View>
              <Text style={[styles.stopText, styles.destText, { color: m3.onSurface }]} numberOfLines={1}>
                {destination}
              </Text>
            </View>
          )}
        </View>
      )}

      <InteractiveRouteMap
        data={{
          origin,
          destination,
          originLat: asNumber(data.origin_lat),
          originLng: asNumber(data.origin_lng),
          destLat: asNumber(data.dest_lat),
          destLng: asNumber(data.dest_lng),
          durationText,
          distanceText,
          leaveAt: leaveAtFormatted,
        }}
        height={196}
        borderRadius={18}
      />
    </View>
  );
};

const styles = StyleSheet.create({
  card: {
    marginTop: 8,
    padding: 14,
    gap: 12,
    borderRadius: 24,
    borderWidth: StyleSheet.hairlineWidth,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.08,
    shadowRadius: 8,
    elevation: 2,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  iconBox: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerText: {
    flex: 1,
    gap: 1,
  },
  eyebrow: {
    fontFamily: 'Inter_600SemiBold', fontSize: 11,
    fontWeight: '600',
    letterSpacing: 0.2,
  },
  title: {
    fontFamily: 'Inter_600SemiBold', fontSize: 15,
    fontWeight: '600',
    letterSpacing: -0.2,
  },
  leaveBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
  },
  leaveText: {
    fontFamily: 'Inter_600SemiBold', fontSize: 11.5,
    fontWeight: '600',
  },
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
    backgroundColor: '#FFFFFF',
  },
  railLine: {
    position: 'absolute',
    top: 13,
    height: 14,
    borderLeftWidth: 1.5,
    borderStyle: 'dotted',
  },
  stopText: {
    flex: 1,
    fontFamily: 'Inter_400Regular', fontSize: 13,
    fontWeight: '400',
  },
  destText: {
    fontWeight: '600',
  },
});
