import React, { useMemo, useState } from 'react';
import { Linking, StyleSheet, Text, View } from 'react-native';
import Svg, { Circle, Defs, LinearGradient, Path, Stop } from 'react-native-svg';
import { useTheme } from '../../../../context/ThemeContext';
import { ProtoUiIcon } from '../../../../icons/ProtoUiIcons';
import { PressableScale } from '../../../../theme/vitoMotion';
import type { BotPriceResult } from '../../types/routines';
import { formatBRL, isDirectOfferUrl } from '../../utils/routineResultExtractor';

export interface RoutinePriceWidgetProps {
  price: BotPriceResult;
  fallbackSummary?: string;
}

export const RoutinePriceWidget: React.FC<RoutinePriceWidgetProps> = ({
  price,
  fallbackSummary,
}) => {
  const { colors } = useTheme();
  const [chartWidth, setChartWidth] = useState(260);
  const chartHeight = 96;

  const series = useMemo(() => {
    const history = price.history || [];
    if (history.length >= 2) {
      return history.map((h) => ({ label: h.label, value: h.value }));
    }
    const offersWithPrice = (price.offers || []).filter((o) => (o.price ?? 0) > 0);
    if (offersWithPrice.length >= 2) {
      return offersWithPrice.map((o) => ({ label: o.store, value: o.price! }));
    }
    return [];
  }, [price]);

  const svgGeometry = useMemo(() => {
    if (series.length < 2 || chartWidth <= 20) return null;
    const padX = 14;
    const padY = 16;
    const w = chartWidth - padX * 2;
    const h = chartHeight - padY * 2;
    const values = series.map((s) => s.value);
    const min = Math.min(...values);
    const max = Math.max(...values);
    const span = max - min || min * 0.05 || 1;

    const coords = series.map((s, idx) => ({
      x: padX + (idx / (series.length - 1)) * w,
      y: padY + h - ((s.value - min) / span) * h,
      label: s.label,
      value: s.value,
    }));

    const line = coords
      .map((c, idx) => `${idx === 0 ? 'M' : 'L'} ${c.x.toFixed(1)} ${c.y.toFixed(1)}`)
      .join(' ');
    const last = coords[coords.length - 1];
    const first = coords[0];
    const area = `${line} L ${last.x.toFixed(1)} ${chartHeight} L ${first.x.toFixed(1)} ${chartHeight} Z`;

    return { coords, line, area };
  }, [series, chartWidth]);

  const bestDisplay = price.best_display || (price.best_price ? formatBRL(price.best_price) : '');
  const hasOffers = (price.offers?.length ?? 0) > 0;

  return (
    <View style={styles.wrap}>
      {bestDisplay ? (
        <View style={styles.heroRow}>
          <View style={styles.heroCol}>
            <Text style={[styles.caption, { color: colors.muted }]}>Menor preço atual</Text>
            <Text style={[styles.bestPrice, { color: colors.ink }]}>{bestDisplay}</Text>
          </View>
          <View style={styles.badgesCol}>
            {!!price.best_store && (
              <View style={[styles.storeBadge, { backgroundColor: colors.greenBg }]}>
                <Text style={[styles.storeBadgeText, { color: colors.acc }]}>{price.best_store}</Text>
              </View>
            )}
            {typeof price.delta_percent === 'number' && price.delta_percent !== 0 && (
              <View style={[styles.deltaBadge, { backgroundColor: colors.surf }]}>
                <Text style={[styles.deltaText, { color: price.delta_percent < 0 ? colors.acc : colors.muted }]}>
                  {price.delta_percent > 0 ? `+${price.delta_percent}% vs meta` : `${price.delta_percent}% da meta`}
                </Text>
              </View>
            )}
          </View>
        </View>
      ) : (
        !!fallbackSummary && (
          <Text style={[styles.fallbackText, { color: colors.ink }]}>{fallbackSummary}</Text>
        )
      )}

      {svgGeometry && (
        <View
          style={[styles.chartBox, { backgroundColor: colors.surf }]}
          onLayout={(e) => setChartWidth(e.nativeEvent.layout.width)}
        >
          <Svg width={chartWidth} height={chartHeight}>
            <Defs>
              <LinearGradient id="priceAreaGrad" x1="0" y1="0" x2="0" y2="1">
                <Stop offset="0%" stopColor={colors.acc} stopOpacity={0.28} />
                <Stop offset="100%" stopColor={colors.acc} stopOpacity={0.02} />
              </LinearGradient>
            </Defs>
            <Path d={svgGeometry.area} fill="url(#priceAreaGrad)" />
            <Path d={svgGeometry.line} stroke={colors.acc} strokeWidth={2.5} fill="none" />
            {svgGeometry.coords.map((pt, i) => (
              <Circle key={`${pt.label}-${i}`} cx={pt.x} cy={pt.y} r={3.5} fill={colors.acc} />
            ))}
          </Svg>
          <View style={styles.axisLabels}>
            {svgGeometry.coords.map((pt, i) => (
              <Text key={`${pt.label}-lbl-${i}`} style={[styles.axisText, { color: colors.muted }]} numberOfLines={1}>
                {pt.label}
              </Text>
            ))}
          </View>
        </View>
      )}

      {hasOffers && (
        <View style={styles.offersList}>
          {price.offers!.slice(0, 5).map((offer, idx) => {
            const directUrl = isDirectOfferUrl(offer.url) ? offer.url : undefined;
            return (
              <PressableScale
                key={`${offer.store}-${idx}`}
                disabled={!directUrl}
                onPress={() => {
                  if (directUrl) void Linking.openURL(directUrl);
                }}
                style={[
                  styles.offerRow,
                  idx > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.hairline },
                ]}
              >
                <View style={styles.offerLeft}>
                  <Text style={[styles.offerStore, { color: colors.ink }]}>{offer.store}</Text>
                  {!!offer.installment && (
                    <Text style={[styles.offerSub, { color: colors.muted }]}>{offer.installment}</Text>
                  )}
                </View>
                <View style={styles.offerRight}>
                  <Text style={[styles.offerPrice, { color: idx === 0 ? colors.acc : colors.ink }]}>
                    {offer.display}
                  </Text>
                  {!!directUrl && <ProtoUiIcon name="open-in-new" size={13} color={colors.muted} />}
                </View>
              </PressableScale>
            );
          })}
        </View>
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  wrap: { gap: 12 },
  heroRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-end', gap: 10 },
  heroCol: { gap: 2, flex: 1 },
  caption: { fontFamily: 'Inter_500Medium', fontSize: 12, fontWeight: '500' },
  bestPrice: { fontFamily: 'Inter_700Bold', fontSize: 26, fontWeight: '700', fontVariant: ['tabular-nums'] },
  badgesCol: { alignItems: 'flex-end', gap: 5 },
  storeBadge: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: 999 },
  storeBadgeText: { fontFamily: 'Inter_700Bold', fontSize: 12, fontWeight: '700' },
  deltaBadge: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: 999 },
  deltaText: { fontFamily: 'Inter_600SemiBold', fontSize: 11, fontWeight: '600' },
  fallbackText: { fontFamily: 'Inter_400Regular', fontSize: 14, lineHeight: 20 },
  chartBox: { borderRadius: 16, paddingTop: 4, paddingBottom: 8, overflow: 'hidden' },
  axisLabels: { flexDirection: 'row', justifyContent: 'space-between', paddingHorizontal: 12 },
  axisText: { fontFamily: 'Inter_500Medium', fontSize: 10.5, fontWeight: '500', maxWidth: 68 },
  offersList: { marginTop: 2 },
  offerRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 10, gap: 10 },
  offerLeft: { flex: 1, gap: 2 },
  offerStore: { fontFamily: 'Inter_600SemiBold', fontSize: 14, fontWeight: '600' },
  offerSub: { fontFamily: 'Inter_400Regular', fontSize: 12 },
  offerRight: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  offerPrice: { fontFamily: 'Inter_700Bold', fontSize: 14.5, fontWeight: '700', fontVariant: ['tabular-nums'] },
});
