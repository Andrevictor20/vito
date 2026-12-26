export interface TurnStreamState {
  activeTurnId: string | null;
  lastEventId: number;
}

export interface ParsedSseEvent {
  seq: number;
  event: string;
  data: string;
}

export class ResumableTurnClient {
  private state: TurnStreamState = { activeTurnId: null, lastEventId: 0 };

  startTurn(turnId: string): void {
    this.state = { activeTurnId: turnId, lastEventId: 0 };
  }

  getState(): TurnStreamState {
    return { ...this.state };
  }

  recordEvent(seq: number): boolean {
    if (seq <= this.state.lastEventId) {
      return false;
    }
    this.state.lastEventId = seq;
    return true;
  }

  buildResumeUrl(baseUrl: string, turnId?: string): string {
    const id = turnId ?? this.state.activeTurnId;
    if (!id) throw new Error('activeTurnId não definido para retomada SSE');
    const cleanBase = baseUrl.replace(/\/+$/, '');
    return `${cleanBase}/api/v1/chat/turns/${encodeURIComponent(id)}/stream?last_event_id=${this.state.lastEventId}`;
  }

  buildResumeHeaders(): Record<string, string> {
    return {
      Accept: 'text/event-stream',
      'Last-Event-ID': String(this.state.lastEventId),
    };
  }

  clear(): void {
    this.state = { activeTurnId: null, lastEventId: 0 };
  }
}

export function parseSseChunk(chunk: string): ParsedSseEvent[] {
  const blocks = chunk.split(/\r?\n\r?\n/);
  const events: ParsedSseEvent[] = [];
  for (const block of blocks) {
    const lines = block.split(/\r?\n/);
    let seq = 0;
    let event = 'message';
    const dataLines: string[] = [];
    for (const line of lines) {
      if (line.startsWith('id:')) {
        const parsed = Number(line.slice(3).trim());
        if (Number.isFinite(parsed)) seq = parsed;
      } else if (line.startsWith('event:')) {
        event = line.slice(6).trim() || 'message';
      } else if (line.startsWith('data:')) {
        dataLines.push(line.slice(5).trimStart());
      }
    }
    if (dataLines.length > 0 || seq > 0) {
      events.push({ seq, event, data: dataLines.join('\n') });
    }
  }
  return events;
}
