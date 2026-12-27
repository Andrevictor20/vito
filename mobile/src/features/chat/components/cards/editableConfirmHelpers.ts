export interface EditableConfirmEdits {
  text?: string;
  time?: string;
  title?: string;
}

const TEXT_KEYS = ['text', 'message', 'body', 'content', 'draft'] as const;
const TIME_KEYS = ['time', 'start_time', 'start', 'when', 'scheduled_at', 'date_time'] as const;
const TITLE_KEYS = ['title', 'subject', 'summary', 'name'] as const;

const ALL_EDITABLE_KEYS = new Set<string>([...TEXT_KEYS, ...TIME_KEYS, ...TITLE_KEYS]);

const EDITABLE_CARD_TYPE_TOKENS = [
  'whatsapp',
  'email',
  'gmail',
  'calendar',
  'event',
  'meeting',
  'message_preview',
] as const;

function applyFieldEdit(
  target: Record<string, unknown>,
  original: Record<string, unknown>,
  candidateKeys: readonly string[],
  canonicalKey: string,
  value?: string
): void {
  if (typeof value !== 'string') return;
  const trimmed = value.trim();
  if (!trimmed) return;

  const matchingKeys = candidateKeys.filter((key) => Object.prototype.hasOwnProperty.call(original, key));
  if (matchingKeys.length > 0) {
    for (const key of matchingKeys) {
      target[key] = trimmed;
    }
  } else {
    target[canonicalKey] = trimmed;
  }
}

export function buildEditedConfirmPayload(
  original: Record<string, unknown>,
  edits: EditableConfirmEdits
): Record<string, unknown> {
  const next: Record<string, unknown> = { ...original };
  applyFieldEdit(next, original, TEXT_KEYS, 'text', edits.text);
  applyFieldEdit(next, original, TIME_KEYS, 'time', edits.time);
  applyFieldEdit(next, original, TITLE_KEYS, 'title', edits.title);
  return next;
}

function getSchemaKeys(schema?: Record<string, unknown>): string[] {
  if (!schema || typeof schema !== 'object') return [];
  const props = schema.properties;
  if (props && typeof props === 'object' && !Array.isArray(props)) {
    return Object.keys(props as Record<string, unknown>);
  }
  return Object.keys(schema);
}

export function hasEditableConfirmFields(
  cardType?: string,
  schema?: Record<string, unknown>
): boolean {
  const normalizedType = (cardType || '').trim().toLowerCase();
  if (normalizedType && EDITABLE_CARD_TYPE_TOKENS.some((token) => normalizedType.includes(token))) {
    return true;
  }

  return getSchemaKeys(schema).some((key) => ALL_EDITABLE_KEYS.has(key.toLowerCase()));
}
