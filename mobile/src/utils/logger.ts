/**
 * logger.ts — Logger estruturado leve com redator de tokens/PII (Plano 08 Onda 1).
 * Em produção (`!__DEV__`), `debug` e `info` são silenciosos.
 */

type LogLevel = 'debug' | 'info' | 'warn' | 'error';

const SENSITIVE_PATTERNS: ReadonlyArray<RegExp> = [
  /(Bearer\s+)[A-Za-z0-9._~+/=-]+/gi,
  /(sk-[A-Za-z0-9_-]{8,})/g,
  /(AIza[A-Za-z0-9_-]{16,})/g,
  /(gsk_[A-Za-z0-9_-]{16,})/g,
  /(token["']?\s*[:=]\s*["']?)[^"',\s}]+/gi,
  /(password["']?\s*[:=]\s*["']?)[^"',\s}]+/gi,
  /(api[_-]?key["']?\s*[:=]\s*["']?)[^"',\s}]+/gi,
];

function isDevEnv(): boolean {
  if (typeof __DEV__ !== 'undefined') return Boolean(__DEV__);
  return typeof process !== 'undefined' && process.env?.NODE_ENV !== 'production';
}

export function redactSensitiveText(input: string): string {
  let out = input;
  for (const re of SENSITIVE_PATTERNS) {
    out = out.replace(re, (_match, prefix?: string) =>
      prefix && prefix.length < _match.length ? `${prefix}[REDACTED]` : '[REDACTED]'
    );
  }
  return out;
}

function sanitizeArg(arg: unknown): unknown {
  if (typeof arg === 'string') return redactSensitiveText(arg);
  if (arg instanceof Error) {
    return `${arg.name}: ${redactSensitiveText(arg.message)}`;
  }
  return arg;
}

function emit(level: LogLevel, tag: string, args: unknown[]): void {
  if (!isDevEnv() && (level === 'debug' || level === 'info')) return;
  const cleaned = args.map(sanitizeArg);
  const prefix = `[Vito:${tag}]`;
  if (level === 'error') {
    console.error(prefix, ...cleaned);
  } else if (level === 'warn') {
    console.warn(prefix, ...cleaned);
  } else if (level === 'info') {
    console.info(prefix, ...cleaned);
  } else {
    console.debug(prefix, ...cleaned);
  }
}

export function createLogger(tag: string) {
  return {
    debug: (...args: unknown[]) => emit('debug', tag, args),
    info: (...args: unknown[]) => emit('info', tag, args),
    warn: (...args: unknown[]) => emit('warn', tag, args),
    error: (...args: unknown[]) => emit('error', tag, args),
  };
}

export const logger = createLogger('app');
