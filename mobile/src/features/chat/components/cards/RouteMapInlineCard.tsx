import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { ChatCardPayload } from '../../../../types';
import { useTheme } from '../../../../context/ThemeContext';
import { ProtoUiIcon } from '../../../../icons/ProtoUiIcons';
import { VitoGlassSurface } from '../../../../components/glass';
import { InteractiveRouteMap } from '../../../../components/maps/InteractiveRouteMap';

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
  const { colors } = useTheme();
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
    <VitoGlassSurface variant="card" borderRadius={22} style={styles.card}>
      <View style={styles.header}>
        <View style={[styles.iconBox, { backgroundColor: colors.blueBg }]}>
          <ProtoUiIcon name="place" size={18} color={colors.blue} />
        </View>
        <View style={styles.headerText}>
          <Text style={[styles.eyebrow, { color: colors.blue }]}>ROTA E TRÂNSITO</Text>
          <Text style={[styles.title, { color: colors.ink }]} numberOfLines={2}>
            {card.title || (origin && destination ? `${origin} → ${destination}` : 'Trajeto calculado')}
          </Text>
        </View>
        {!!leaveAtFormatted && (
          <View style={[styles.leaveBadge, { backgroundColor: colors.blueBg }]}>
            <ProtoUiIcon name="schedule" size={12} color={colors.blue} />
            <Text style={[styles.leaveText, { color: colors.blue }]}>Saia às {leaveAtFormatted}</Text>
          </View>
        )}
      </View>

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
        height={190}
        borderRadius={16}
      />

      {(!!card.subtitle || !!durationText || !!distanceText) && (
        <View style={styles.chipsRow}>
          {!!durationText && (
            <VitoGlassSurface variant="chip" borderRadius={12} style={styles.metaChip}>
              <Text style={[styles.metaChipText, { color: colors.ink }]}>Tempo: {durationText}</Text>
            </VitoGlassSurface>
          )}
          {!!distanceText && (
            <VitoGlassSurface variant="chip" borderRadius={12} style={styles.metaChip}>
              <Text style={[styles.metaChipText, { color: colors.ink }]}>Distância: {distanceText}</Text>
            </VitoGlassSurface>
          )}
        </View>
      )}
    </VitoGlassSurface>
  );
};

const styles = StyleSheet.create({
  card: {
    marginTop: 8,
    padding: 14,
    gap: 12,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  iconBox: {
    width: 36,
    height: 36,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerText: {
    flex: 1,
    gap: 2,
  },
  eyebrow: {
    fontSize: 10.5,
    fontWeight: '700',
    letterSpacing: 0.6,
  },
  title: {
    fontSize: 15,
    fontWeight: '700',
  },
  leaveBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 9,
    paddingVertical: 5,
    borderRadius: 999,
  },
  leaveText: {
    fontSize: 11.5,
    fontWeight: '700',
  },
  chipsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  metaChip: {
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  metaChipText: {
    fontSize: 12,
    fontWeight: '600',
  },
});
