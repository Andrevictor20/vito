import React from 'react';

export type FutureIntegrationProvider =
  | 'google_maps'
  | 'trello'
  | 'outlook'
  | 'slack'
  | 'notion'
  | 'google_drive'
  | 'linear'
  | 'telegram'
  | 'github'
  | 'gmail'
  | 'fathom'
  | 'googleslides'
  | 'composio'
  | 'connected_app';

export interface IntegrationPreviewData {
  provider: FutureIntegrationProvider;
  title: string;
  subtitle: string;
  statusLabel?: string;
  metaPills?: string[];
  primaryLabel?: string;
  onPrimaryAction?: () => void;
}

const PROVIDER_LABELS: Record<FutureIntegrationProvider, string> = {
  google_maps: 'GOOGLE MAPS',
  trello: 'TRELLO',
  outlook: 'OUTLOOK',
  slack: 'SLACK',
  notion: 'NOTION',
  google_drive: 'GOOGLE DRIVE',
  linear: 'LINEAR',
  telegram: 'TELEGRAM',
  github: 'GITHUB',
  gmail: 'GMAIL',
  fathom: 'FATHOM',
  googleslides: 'GOOGLE SLIDES',
  composio: 'INTEGRAÇÃO',
  connected_app: 'INTEGRAÇÃO',
};

/**
 * Contrato unificado Desktop para cards inline de futuras integrações (paridade FigCraft Página 04).
 */
export const IntegrationPreviewCard: React.FC<{ data: IntegrationPreviewData }> = ({ data }) => {
  const eyebrow = data.statusLabel
    ? `${PROVIDER_LABELS[data.provider]} · ${data.statusLabel}`
    : PROVIDER_LABELS[data.provider];

  return (
    <div
      style={{
        marginTop: 8,
        padding: 14,
        borderRadius: 16,
        border: '1px solid var(--hairline)',
        background: 'var(--surf)',
      }}
    >
      <div
        style={{
          fontSize: 10.5,
          fontWeight: 600,
          letterSpacing: '0.06em',
          color: 'var(--mut)',
          marginBottom: 4,
        }}
      >
        {eyebrow}
      </div>
      <div style={{ fontSize: 14.5, fontWeight: 500, color: 'var(--ink)' }}>{data.title}</div>
      {data.subtitle && (
        <div style={{ fontSize: 12.5, color: 'var(--mut)', marginTop: 2 }}>{data.subtitle}</div>
      )}
      {data.metaPills && data.metaPills.length > 0 && (
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 8 }}>
          {data.metaPills.map((pill, i) => (
            <span
              key={`${pill}-${i}`}
              style={{
                fontSize: 11,
                padding: '2px 8px',
                borderRadius: 8,
                border: '1px solid var(--hairline)',
                color: 'var(--mut)',
              }}
            >
              {pill}
            </span>
          ))}
        </div>
      )}
      {data.primaryLabel && data.onPrimaryAction && (
        <div style={{ marginTop: 10, paddingTop: 10, borderTop: '1px solid var(--hairline)' }}>
          <button
            type="button"
            onClick={data.onPrimaryAction}
            style={{
              height: 32,
              padding: '0 14px',
              borderRadius: 9999,
              border: 'none',
              background: 'var(--ink)',
              color: 'var(--bg)',
              fontSize: 12.5,
              fontWeight: 500,
              cursor: 'pointer',
            }}
          >
            {data.primaryLabel}
          </button>
        </div>
      )}
    </div>
  );
};
