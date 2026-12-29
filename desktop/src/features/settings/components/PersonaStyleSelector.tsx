import React from 'react';

export interface PersonaStyleOption {
  id: string;
  label: string;
  desc: string;
}

export const PERSONA_STYLES: PersonaStyleOption[] = [
  { id: 'balanced', label: 'Equilibrado', desc: 'Claro, cordial e objetivo (padrão)' },
  { id: 'direct', label: 'Direto', desc: 'Respostas concisas sem saudações' },
  { id: 'warm', label: 'Caloroso', desc: 'Empático, atencioso e acolhedor' },
  { id: 'professional', label: 'Profissional', desc: 'Formal, executivo e estruturado' },
  { id: 'relaxed', label: 'Descontraído', desc: 'Casual, bem-humorado e flexível' },
];

interface PersonaStyleSelectorProps {
  value: string;
  onChange: (styleId: string) => void;
}

export const PersonaStyleSelector: React.FC<PersonaStyleSelectorProps> = ({ value, onChange }) => {
  return (
    <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5 pt-1">
      {PERSONA_STYLES.map((style, index) => {
        const isOrphanLast = PERSONA_STYLES.length % 2 === 1 && index === PERSONA_STYLES.length - 1;
        return (
          <button
            key={style.id}
            type="button"
            onClick={() => onChange(style.id)}
            className={`p-3 rounded-xl text-left border transition-[color,background-color,border-color,opacity] ${
              isOrphanLast ? 'md:col-span-2' : ''
            } ${
              value === style.id
                ? 'border-[var(--ink)] bg-[var(--surf)] text-[var(--ink)]'
                : 'border-[var(--border-hairline)] bg-[var(--bg)] hover:border-[var(--line)]'
            }`}
          >
            <p className="text-xs font-bold text-[var(--ink)] mb-0.5">{style.label}</p>
            <p className="text-[11px] text-[var(--muted)]">{style.desc}</p>
          </button>
        );
      })}
    </div>
  );
};
