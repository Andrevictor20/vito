import React, { useEffect, useState } from 'react';
import { ChevronDown, ChevronUp, Check } from 'lucide-react';

export interface ThinkingProcessPanelProps {
  steps?: string[];
  reasoning?: string;
  durationSec?: number;
  isStreaming?: boolean;
}

/**
 * Painel editorial expansível de pensamento e etapas de execução (paridade Plano 15 — F1).
 */
export const ThinkingProcessPanel: React.FC<ThinkingProcessPanelProps> = ({
  steps = [],
  reasoning,
  durationSec,
  isStreaming = false,
}) => {
  const [expanded, setExpanded] = useState(false);
  const [userToggled, setUserToggled] = useState(false);
  const hasReasoning = Boolean(reasoning && reasoning.trim().length > 0);

  useEffect(() => {
    if (!isStreaming && !userToggled) {
      setExpanded(false);
    }
  }, [isStreaming, userToggled]);

  if (steps.length === 0 && !hasReasoning) {
    return null;
  }

  const currentStep = steps.length > 0 ? steps[steps.length - 1] : 'Pensando...';
  const summaryParts: string[] = [];
  if (durationSec && durationSec > 0) {
    summaryParts.push(`Pensou por ${durationSec}s`);
  } else if (hasReasoning) {
    summaryParts.push('Raciocínio');
  }
  if (steps.length > 0) {
    summaryParts.push(`${steps.length} ${steps.length === 1 ? 'ação executada' : 'ações executadas'}`);
  }
  const summaryLabel = summaryParts.join(' · ') || 'Etapas concluídas';

  return (
    <div style={{ marginBottom: 8 }}>
      <button
        type="button"
        onClick={() => {
          setUserToggled(true);
          setExpanded((prev) => !prev);
        }}
        style={{
          display: 'inline-flex',
          alignItems: 'center',
          gap: 8,
          padding: '6px 12px',
          borderRadius: 9999,
          border: '1px solid var(--hairline)',
          background: 'var(--surf)',
          color: 'var(--ink)',
          fontSize: 12,
          fontWeight: 600,
          cursor: 'pointer',
        }}
      >
        <span
          style={{
            width: 7,
            height: 7,
            borderRadius: 9999,
            background: 'var(--acc)',
            flexShrink: 0,
          }}
        />
        <span>{isStreaming ? currentStep : summaryLabel}</span>
        {expanded ? <ChevronUp size={14} color="var(--mut)" /> : <ChevronDown size={14} color="var(--mut)" />}
      </button>

      {expanded && (
        <div
          style={{
            marginTop: 6,
            padding: '10px 14px',
            borderRadius: 12,
            border: '1px solid var(--hairline)',
            background: 'var(--surf)',
            display: 'flex',
            flexDirection: 'column',
            gap: 8,
          }}
        >
          {hasReasoning && (
            <div
              style={{
                borderLeft: '2px solid var(--hairline)',
                paddingLeft: 10,
                fontSize: 12.5,
                lineHeight: 1.5,
                color: 'var(--mut)',
                whiteSpace: 'pre-wrap',
              }}
            >
              {reasoning!.trim()}
            </div>
          )}
          {steps.map((step, idx) => (
            <div
              key={`${step}-${idx}`}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 8,
                fontSize: 12.5,
                color: 'var(--mut)',
              }}
            >
              <Check size={13} color="var(--acc)" />
              <span>{step}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
