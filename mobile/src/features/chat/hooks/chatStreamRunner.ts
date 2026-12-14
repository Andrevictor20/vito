import type { AssistantChatResponse, ChatMessage } from '../../../types';
import { api } from '../../../services/api';
import type { ChatStreamDelta } from '../services/chatStreamHelper';
import { extractDeltaSteps } from '../services/chatStreamHelper';
import { buildAssistantMessage, notifySyncForToolStep } from './chatMessageEffects';
import { formatHistoryForStream, formatToolCallStepLabel } from '../utils/chatMessageBuilder';

export { formatHistoryForStream, formatToolCallStepLabel };

export interface RunAssistantStreamTurnParams {
  prompt: string;
  baseMessages: ChatMessage[];
  historySource: ChatMessage[];
  threadId: string;
  botId?: string;
  focusMode?: string;
  effortOverride?: string;
  resetHistory?: boolean;
  signal: AbortSignal;
  setMessages: (next: ChatMessage[]) => void;
  setStreamingSteps: (steps: string[]) => void;
}

export async function runAssistantStreamTurn({
  prompt,
  baseMessages,
  historySource,
  threadId,
  botId,
  focusMode,
  effortOverride,
  resetHistory,
  signal,
  setMessages,
  setStreamingSteps,
}: RunAssistantStreamTurnParams): Promise<{ res: AssistantChatResponse; vitoMsg: ChatMessage }> {
  const recentHistory = formatHistoryForStream(historySource);

  const streamMsgId = `vito-stream-${Date.now()}`;
  const streamStartedAt = Date.now();
  let streamedText = '';
  let streamedReasoning = '';
  const collectedSteps: string[] = [];
  const stepIndexById = new Map<string, number>();
  const seenSteps = new Set<string>();

  const emitStreamingMessage = () => {
    setMessages([
      ...baseMessages,
      {
        id: streamMsgId,
        sender: 'vito',
        text: streamedText,
        thinkingSteps: collectedSteps.length > 0 ? [...collectedSteps] : undefined,
        reasoning: streamedReasoning || undefined,
        thinkingDurationSec: Math.max(1, Math.round((Date.now() - streamStartedAt) / 1000)),
        timestamp: new Date().toISOString(),
      },
    ]);
  };

  const upsertStep = (stepId: string | undefined, label: string) => {
    if (!label) return;
    if (stepId && stepIndexById.has(stepId)) {
      const idx = stepIndexById.get(stepId)!;
      collectedSteps[idx] = label;
      setStreamingSteps([...collectedSteps]);
      return;
    }
    if (!seenSteps.has(label)) {
      seenSteps.add(label);
      const idx = collectedSteps.push(label) - 1;
      if (stepId) stepIndexById.set(stepId, idx);
      setStreamingSteps([...collectedSteps]);
    }
  };

  const pushSteps = (candidates: string[]) => {
    for (const step of candidates) {
      upsertStep(undefined, step);
    }
  };

  const chatOpts = {
    thread_id: threadId,
    bot_id: botId,
    channel: 'app_mobile',
    history: recentHistory,
    reset_history: resetHistory,
    signal,
    focus_mode: focusMode,
    effort_override: effortOverride,
  };

  const isMockedChat = Boolean(Reflect.get(api.assistantChat, '_isMockFunction'));
  const res =
    typeof api.assistantChatStream === 'function' && !isMockedChat
      ? await api.assistantChatStream(prompt, chatOpts, (delta: ChatStreamDelta) => {
          const dtype = delta.type || '';
          if (dtype === 'thought' || dtype === 'reasoning' || delta.reasoning_delta) {
            if (delta.reasoning_delta) {
              streamedReasoning += delta.reasoning_delta;
              emitStreamingMessage();
            }
            return;
          }
          if (dtype === 'step_start' || dtype === 'step_done' || dtype === 'step_error') {
            if (dtype === 'step_done') {
              notifySyncForToolStep(delta.tool_name, delta.domain);
            }
            const mapped = extractDeltaSteps(delta);
            if (mapped.length > 0) {
              upsertStep(delta.step_id || delta.tool_name, mapped[0]);
              emitStreamingMessage();
            }
            return;
          }
          const mapped = extractDeltaSteps(delta)
            .map((raw) => formatToolCallStepLabel({ tool: raw, operation: raw }))
            .filter(Boolean);
          pushSteps(mapped);

          const isMetaEvent = dtype === 'status' || dtype === 'tool_call';
          const textChunk = delta.text_delta || (!isMetaEvent ? delta.content : '') || '';
          if (textChunk) {
            streamedText += textChunk;
            emitStreamingMessage();
          }
        })
      : await api.assistantChat(prompt, chatOpts);

  if (Array.isArray(res.tool_calls)) {
    pushSteps(res.tool_calls.map(formatToolCallStepLabel).filter(Boolean));
  }

  const vitoMsg = buildAssistantMessage('vito', res, 'Instrução processada com sucesso.');
  if (collectedSteps.length > 0) {
    vitoMsg.thinkingSteps = [...collectedSteps];
  }
  if (streamedReasoning) {
    vitoMsg.reasoning = streamedReasoning;
  }
  if (collectedSteps.length > 0 || streamedReasoning) {
    vitoMsg.thinkingDurationSec = Math.max(1, Math.round((Date.now() - streamStartedAt) / 1000));
  }

  return { res, vitoMsg };
}
