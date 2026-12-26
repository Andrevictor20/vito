import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Svg, { Circle, Line, Polyline } from 'react-native-svg';
import { useTheme } from '../../../context/ThemeContext';
import { tokens, v5Radii } from '../../../theme/tokens';

export interface FeedMediaWidgetProps {
  media?: Record<string, unknown>;
}

/**
 * Renderiza mini-widgets ricos para `item.media` no Feed:
 * - Gráfico de preço com linha tracejada de meta (`points: number[]`, `target?: number`)
 * - Mini-resumo de fatura/gasto (`amount`, `previous_amount`, `label`)
 * - Prévia de votação (`options: Array<{label, votes}>`)
 */
export function FeedMediaWidget({ media }: FeedMediaWidgetProps) {
  const { colors } = useTheme();
  if (!media || Object.keys(media).length === 0) return null;

  const pointsRaw = media.points ?? media.price_history;
  if (Array.isArray(pointsRaw) && pointsRaw.length >= 2) {
    const points = pointsRaw.map((p) => Number(p)).filter((n) => Number.isFinite(n));
    if (points.length >= 2) {
      const target = typeof media.target === 'number' ? media.target : undefined;
      const min = Math.min(...points, ...(target !== undefined ? [target] : []));
      const max = Math.max(...points, ...(target !== undefined ? [target] : []));
      const span = max - min || 1;
      const w = 260;
      const h = 68;
      const padY = 10;
      const coords = points.map((v, idx) => {
        const x = (idx / (points.length - 1)) * (w - 16) + 8;
        const y = h - padY - ((v - min) / span) * (h - padY * 2);
        return { x, y };
      });
      const polyPoints = coords.map((c) => `${c.x.toFixed(1)},${c.y.toFixed(1)}`).join(' ');
      const targetY =
        target !== undefined ? h - padY - ((target - min) / span) * (h - padY * 2) : null;
      const targetLabel = typeof media.target_label === 'string' ? media.target_label : undefined;

      return (
        <View style={[styles.box, { backgroundColor: colors.surf, borderColor: colors.line }]}>
          <Svg width="100%" height={h} viewBox={`0 0 ${w} ${h}`}>
            {targetY !== null && (
              <Line
                x1={6}
                y1={targetY}
                x2={w - 6}
                y2={targetY}
                stroke={colors.muted}
                strokeWidth={1}
                strokeDasharray="4,4"
                opacity={0.6}
              />
            )}
            <Polyline
              points={polyPoints}
              fill="none"
              stroke={colors.acc}
              strokeWidth={2}
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            {coords.map((c, idx) => (
              <Circle
                key={idx}
                cx={c.x}
                cy={c.y}
                r={idx === coords.length - 1 ? 3.5 : 2.2}
                fill={colors.acc}
              />
            ))}
          </Svg>
          {targetLabel ? (
            <Text style={[styles.caption, { color: colors.muted }]}>{targetLabel}</Text>
          ) : null}
        </View>
      );
    }
  }

  const amount = typeof media.amount === 'string' ? media.amount : undefined;
  const previous = typeof media.previous_amount === 'string' ? media.previous_amount : undefined;
  if (amount) {
    return (
      <View style={[styles.summaryBox, { backgroundColor: colors.surf, borderColor: colors.line }]}>
        <View style={styles.summaryRow}>
          <Text style={[styles.summaryLabel, { color: colors.muted }]}>
            {typeof media.label === 'string' ? media.label : 'Valor atual'}
          </Text>
          <Text style={[styles.summaryValue, { color: colors.ink }]}>{amount}</Text>
        </View>
        {previous ? (
          <Text style={[styles.caption, { color: colors.muted }]}>Anterior: {previous}</Text>
        ) : null}
      </View>
    );
  }

  const options = Array.isArray(media.options) ? media.options : null;
  if (options && options.length > 0) {
    const total = options.reduce((acc, o) => acc + Number((o as Record<string, unknown>)?.votes || 0), 0);
    return (
      <View style={[styles.summaryBox, { backgroundColor: colors.surf, borderColor: colors.line }]}>
        {options.slice(0, 3).map((opt, idx) => {
          const rec = opt as Record<string, unknown>;
          const lbl = String(rec.label || `Opção ${idx + 1}`);
          const votes = Number(rec.votes || 0);
          const pct = total > 0 ? Math.round((votes / total) * 100) : 0;
          return (
            <View key={`${lbl}-${idx}`} style={styles.pollRow}>
              <View style={styles.pollHead}>
                <Text style={[styles.pollLabel, { color: colors.ink }]} numberOfLines={1}>
                  {lbl}
                </Text>
                <Text style={[styles.pollVotes, { color: colors.muted }]}>{votes}</Text>
              </View>
              <View style={[styles.pollTrack, { backgroundColor: colors.line }]}>
                <View style={[styles.pollFill, { width: `${pct}%`, backgroundColor: colors.ink }]} />
              </View>
            </View>
          );
        })}
      </View>
    );
  }

  return null;
}

const styles = StyleSheet.create({
  box: {
    borderRadius: v5Radii.md,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 10,
    paddingVertical: 8,
    marginBottom: 12,
  },
  summaryBox: {
    borderRadius: v5Radii.md,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 12,
    paddingVertical: 10,
    marginBottom: 12,
    gap: 6,
  },
  summaryRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  summaryLabel: { fontFamily: tokens.typography.family.medium, fontSize: 12 },
  summaryValue: { fontFamily: tokens.typography.family.bold, fontSize: 15 },
  caption: { fontFamily: tokens.typography.family.regular, fontSize: 11, marginTop: 2 },
  pollRow: { gap: 4 },
  pollHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  pollLabel: { fontFamily: tokens.typography.family.medium, fontSize: 12, flex: 1, marginRight: 8 },
  pollVotes: { fontFamily: tokens.typography.family.regular, fontSize: 11 },
  pollTrack: { height: 5, borderRadius: 999, overflow: 'hidden' },
  pollFill: { height: 5, borderRadius: 999 },
});
