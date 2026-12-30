import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Svg, { Circle, Path } from 'react-native-svg';
import { useTheme } from '../../../../context/ThemeContext';
import type { Bot, BotPricePoint } from '../../types/routines';

const DROP_PATH =
  'M7 1.5C7 1.5 2.2 6.9 2.2 10.2C2.2 12.85 4.35 15 7 15C9.65 15 11.8 12.85 11.8 10.2C11.8 6.9 7 1.5 7 1.5Z';

function buildSparklinePath(values: number[], width: number, height: number): {
  d: string;
  lastX: number;
  lastY: number;
} {
  const padX = 3;
  const padY = 4;
  const innerW = width - padX * 2;
  const innerH = height - padY * 2;
  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = max - min || 1;
  const pts = values.map((v, idx) => {
    const x = padX + (idx / Math.max(1, values.length - 1)) * innerW;
    const y = padY + innerH - ((v - min) / span) * innerH;
    return { x, y };
  });

  if (pts.length === 1) {
    return { d: `M${pts[0].x},${pts[0].y}`, lastX: pts[0].x, lastY: pts[0].y };
  }

  let d = `M${pts[0].x.toFixed(1)},${pts[0].y.toFixed(1)}`;
  for (let i = 1; i < pts.length; i += 1) {
    const prev = pts[i - 1];
    const curr = pts[i];
    const midX = (prev.x + curr.x) / 2;
    d += ` Q${prev.x.toFixed(1)},${prev.y.toFixed(1)} ${midX.toFixed(1)},${((prev.y + curr.y) / 2).toFixed(1)}`;
  }
  const last = pts[pts.length - 1];
  d += ` T${last.x.toFixed(1)},${last.y.toFixed(1)}`;
  return { d, lastX: last.x, lastY: last.y };
}

function extractHydration(bot: Bot): { done: number; total: number; label: string } {
  const source = `${bot.last_line ?? ''} ${bot.goal ?? ''}`;
  const match = source.match(/(\d+)\s*(?:de|\/)\s*(\d+)\s*(?:copo|copos|l|ml|vezes)?/i);
  if (match) {
    const done = Math.max(0, Number.parseInt(match[1], 10));
    const total = Math.max(1, Math.min(12, Number.parseInt(match[2], 10)));
    return { done: Math.min(done, total), total, label: `${done} de ${total} copos` };
  }
  return { done: 0, total: 8, label: '0 de 8 copos' };
}

function extractCurrency(text: string | undefined): string | null {
  if (!text) return null;
  const match = text.match(/R\$\s*\d{1,3}(?:\.\d{3})*(?:,\d{2})?/i);
  return match ? match[0] : null;
}

function getSparklineValues(history: BotPricePoint[] | undefined): number[] {
  const vals = (history ?? []).map((p) => p.value).filter((v) => Number.isFinite(v));
  if (vals.length >= 2) return vals;
  return [100, 98, 96, 97, 93, 90, 88];
}

export interface RoutineMiniVisualProps {
  bot: Bot;
}

export const RoutineMiniVisual: React.FC<RoutineMiniVisualProps> = ({ bot }) => {
  const { colors } = useTheme();
  const hay = `${bot.title} ${bot.category} ${bot.last_line ?? ''}`.toLowerCase();
  const structured = bot.last_structured;

  // 1. Hidratação / água
  if (/(hidrata|água|agua|copos)/.test(hay)) {
    const { done, total, label } = extractHydration(bot);
    const maxIcons = Math.min(total, 10);
    const filledIcons = total > maxIcons ? Math.round((done / total) * maxIcons) : done;
    return (
      <View style={styles.container}>
        <Text style={[styles.bigValue, { color: colors.ink }]} numberOfLines={1}>
          {label}
        </Text>
        <View style={styles.dropsRow}>
          {Array.from({ length: maxIcons }, (_, idx) => {
            const filled = idx < filledIcons;
            return (
              <Svg key={idx} width={15} height={17} viewBox="0 0 14 16" fill="none">
                <Path
                  d={DROP_PATH}
                  fill={filled ? colors.blue : colors.line}
                  fillOpacity={filled ? 1 : 0.65}
                />
              </Svg>
            );
          })}
        </View>
      </View>
    );
  }

  // 2. Monitor de preço / compras
  const priceDisplay =
    structured?.price?.best_display || extractCurrency(bot.last_line) || extractCurrency(bot.goal);
  if (/(preço|preco|monitor|poco|compras)/.test(hay) && priceDisplay) {
    const sub = structured?.price?.best_store
      ? `Menor preço · ${structured.price.best_store}`
      : 'Menor preço acompanhado';
    const sparkValues = getSparklineValues(structured?.price?.history);
    const sparkW = 86;
    const sparkH = 28;
    const { d, lastX, lastY } = buildSparklinePath(sparkValues, sparkW, sparkH);
    const sparkColor =
      typeof structured?.price?.delta_percent === 'number' && structured.price.delta_percent > 0
        ? colors.fin
        : colors.acc;
    return (
      <View style={styles.rowBetween}>
        <View style={styles.textCol}>
          <Text style={[styles.bigValue, { color: colors.ink }]} numberOfLines={1}>
            {priceDisplay}
          </Text>
          <Text style={[styles.subText, { color: colors.muted }]} numberOfLines={1}>
            {sub}
          </Text>
        </View>
        <Svg width={sparkW} height={sparkH} viewBox={`0 0 ${sparkW} ${sparkH}`} fill="none">
          <Path
            d={d}
            stroke={sparkColor}
            strokeWidth={2}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <Circle cx={lastX} cy={lastY} r={3.2} fill={sparkColor} />
        </Svg>
      </View>
    );
  }

  // 3. Controle de gastos / finanças
  if (/(gasto|finan|orçament|orcament)/.test(hay)) {
    const finValue =
      structured?.finance?.headline_value ||
      extractCurrency(bot.last_line) ||
      extractCurrency(bot.goal);
    if (finValue) {
      const ratio = Math.max(
        0.08,
        Math.min(1, structured?.finance?.progress_ratio ?? 0.58),
      );
      const label = structured?.finance?.headline_label || structured?.finance?.limit_label;
      return (
        <View style={styles.container}>
          <View style={styles.rowBaseline}>
            <Text style={[styles.bigValue, { color: colors.ink }]} numberOfLines={1}>
              {finValue}
            </Text>
            {label ? (
              <Text style={[styles.subText, { color: colors.muted }]} numberOfLines={1}>
                {label}
              </Text>
            ) : null}
          </View>
          <View style={[styles.barTrack, { backgroundColor: colors.line }]}>
            <View
              style={[
                styles.barFill,
                { width: `${Math.round(ratio * 100)}%`, backgroundColor: colors.acc },
              ]}
            />
          </View>
        </View>
      );
    }
  }

  // 4. Trajeto / rota / mapa
  if (/(trajeto|rota|sair|trânsito|transito)/.test(hay) || structured?.commute?.leave_at) {
    const leaveAt = structured?.commute?.leave_at;
    const origin = structured?.commute?.origin || 'Origem';
    const dest = structured?.commute?.destination || 'Destino';
    const routeLabel =
      structured?.commute?.origin || structured?.commute?.destination
        ? `${origin} → ${dest}`
        : structured?.commute?.summary || 'Trajeto acompanhado';
    return (
      <View style={styles.container}>
        {leaveAt ? (
          <Text style={[styles.bigValue, { color: colors.ink }]} numberOfLines={1}>
            {leaveAt}
          </Text>
        ) : null}
        <View style={[styles.routePill, { backgroundColor: colors.surfaceContainer }]}>
          <View style={[styles.routeDot, { backgroundColor: colors.teal }]} />
          <Text style={[styles.routeText, { color: colors.ink }]} numberOfLines={1}>
            {routeLabel}
          </Text>
        </View>
      </View>
    );
  }

  return null;
};

const styles = StyleSheet.create({
  container: {
    marginTop: 10,
    gap: 8,
  },
  rowBetween: {
    marginTop: 10,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  rowBaseline: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: 8,
  },
  textCol: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  bigValue: {
    fontFamily: 'Inter_600SemiBold',
    fontSize: 22,
    fontWeight: '700',
    letterSpacing: -0.4,
    fontVariant: ['tabular-nums'],
  },
  subText: {
    fontFamily: 'Inter_400Regular',
    fontSize: 12.5,
    flexShrink: 1,
  },
  dropsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 5,
  },
  barTrack: {
    height: 4,
    borderRadius: 999,
    overflow: 'hidden',
    width: '100%',
  },
  barFill: {
    height: '100%',
    borderRadius: 999,
  },
  routePill: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
    maxWidth: '100%',
  },
  routeDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  routeText: {
    fontFamily: 'Inter_500Medium',
    fontSize: 12,
    fontWeight: '500',
    flexShrink: 1,
  },
});
