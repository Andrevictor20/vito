import type { ShareIntakePayload } from '../features/chat/utils/shareIntakeClassifier';

export interface UndoToastEvent {
  actionId: string;
  message: string;
  durationMs?: number;
}

type UndoListener = (event: UndoToastEvent | null) => void;
type ShareListener = (payload: ShareIntakePayload | null) => void;

class UndoToastBus {
  private listeners = new Set<UndoListener>();
  private latest: UndoToastEvent | null = null;

  subscribe(cb: UndoListener): () => void {
    this.listeners.add(cb);
    if (this.latest) cb(this.latest);
    return () => {
      this.listeners.delete(cb);
    };
  }

  show(actionId: string, message: string, durationMs = 10000): void {
    const evt: UndoToastEvent = { actionId, message, durationMs };
    this.latest = evt;
    for (const cb of this.listeners) cb(evt);
  }

  dismiss(): void {
    this.latest = null;
    for (const cb of this.listeners) cb(null);
  }
}

class ShareIntakeBus {
  private listeners = new Set<ShareListener>();
  private pending: ShareIntakePayload | null = null;

  subscribe(cb: ShareListener): () => void {
    this.listeners.add(cb);
    if (this.pending) {
      const p = this.pending;
      this.pending = null;
      cb(p);
    }
    return () => {
      this.listeners.delete(cb);
    };
  }

  open(payload: ShareIntakePayload): void {
    if (this.listeners.size === 0) {
      this.pending = payload;
      return;
    }
    for (const cb of this.listeners) cb(payload);
  }
}

export const undoToastBus = new UndoToastBus();
export const shareIntakeBus = new ShareIntakeBus();
