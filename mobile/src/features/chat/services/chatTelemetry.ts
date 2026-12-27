export interface TurnMetricInput {
  ttftMs?: number;
  totalMs?: number;
  wasRetry?: boolean;
  wasCorrection?: boolean;
  authError?: boolean;
}

export interface FrictionSummary {
  avgTtftMs: number;
  reworkRate: number;
  authErrorCount: number;
  totalTurns: number;
}

const MAX_RECORDED_TURNS = 200;

interface RecordedTurn {
  ttftMs?: number;
  totalMs?: number;
  wasRetry: boolean;
  wasCorrection: boolean;
  authError: boolean;
}

const turns: RecordedTurn[] = [];

export function recordTurnMetric(metric: TurnMetricInput): void {
  const entry: RecordedTurn = {
    ttftMs:
      typeof metric.ttftMs === 'number' && Number.isFinite(metric.ttftMs) && metric.ttftMs >= 0
        ? metric.ttftMs
        : undefined,
    totalMs:
      typeof metric.totalMs === 'number' && Number.isFinite(metric.totalMs) && metric.totalMs >= 0
        ? metric.totalMs
        : undefined,
    wasRetry: Boolean(metric.wasRetry),
    wasCorrection: Boolean(metric.wasCorrection),
    authError: Boolean(metric.authError),
  };

  turns.push(entry);
  if (turns.length > MAX_RECORDED_TURNS) {
    turns.shift();
  }
}

export function getFrictionSummary(): FrictionSummary {
  const totalTurns = turns.length;
  if (totalTurns === 0) {
    return {
      avgTtftMs: 0,
      reworkRate: 0,
      authErrorCount: 0,
      totalTurns: 0,
    };
  }

  let ttftSum = 0;
  let ttftCount = 0;
  let reworkCount = 0;
  let authErrorCount = 0;

  for (const turn of turns) {
    if (turn.ttftMs !== undefined) {
      ttftSum += turn.ttftMs;
      ttftCount += 1;
    }
    if (turn.wasRetry || turn.wasCorrection) {
      reworkCount += 1;
    }
    if (turn.authError) {
      authErrorCount += 1;
    }
  }

  return {
    avgTtftMs: ttftCount > 0 ? Math.round(ttftSum / ttftCount) : 0,
    reworkRate: Number((reworkCount / totalTurns).toFixed(4)),
    authErrorCount,
    totalTurns,
  };
}

export function resetChatTelemetry(): void {
  turns.length = 0;
}
