import { create } from 'zustand';

export type InspectorKind =
  | 'none'
  | 'transaction'
  | 'event'
  | 'task'
  | 'routine'
  | 'custom';

export interface OpenInspectorInput {
  kind: Exclude<InspectorKind, 'none'>;
  title: string;
  subtitle?: string;
  payload?: Record<string, unknown> | null;
}

export interface InspectorState {
  open: boolean;
  kind: InspectorKind;
  title: string;
  subtitle?: string;
  payload: Record<string, unknown> | null;
  openInspector: (input: OpenInspectorInput) => void;
  closeInspector: () => void;
}

export const useInspectorStore = create<InspectorState>((set) => ({
  open: false,
  kind: 'none',
  title: '',
  subtitle: undefined,
  payload: null,

  openInspector: ({ kind, title, subtitle, payload = null }) =>
    set({
      open: true,
      kind,
      title,
      subtitle,
      payload,
    }),

  closeInspector: () =>
    set({
      open: false,
      kind: 'none',
      title: '',
      subtitle: undefined,
      payload: null,
    }),
}));
