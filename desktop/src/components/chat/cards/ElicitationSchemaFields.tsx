import React from 'react';
import type { ChatCardInputSchema } from '../../../types';

export interface ElicitationSchemaFieldsProps {
  schema?: ChatCardInputSchema;
  values: Record<string, string>;
  onChange: (key: string, value: string) => void;
}

export const ElicitationSchemaFields: React.FC<ElicitationSchemaFieldsProps> = ({
  schema,
  values,
  onChange,
}) => {
  const entries = Object.entries(schema?.properties || {});
  const requiredKeys = schema?.required || [];
  if (entries.length === 0) return null;

  return (
    <div className="space-y-2 pt-1">
      {entries.map(([key, prop]) => (
        <div key={key} className="space-y-1">
          <label className="block text-[11px] font-medium text-[var(--ink)]">
            {prop.title || key} {requiredKeys.includes(key) && <span className="text-red-500">*</span>}
          </label>
          {prop.enum && prop.enum.length > 0 ? (
            <select
              value={values[key] || ''}
              onChange={(e) => onChange(key, e.target.value)}
              className="w-full h-9 px-2.5 rounded-xl bg-[var(--bg)] border border-[var(--line)] text-xs text-[var(--ink)]"
            >
              <option value="">Selecione...</option>
              {prop.enum.map((opt) => (
                <option key={opt} value={opt}>
                  {opt}
                </option>
              ))}
            </select>
          ) : (
            <input
              type="text"
              value={values[key] || ''}
              onChange={(e) => onChange(key, e.target.value)}
              placeholder={prop.description || prop.title || key}
              className="w-full h-9 px-2.5 rounded-xl bg-[var(--bg)] border border-[var(--line)] text-xs text-[var(--ink)]"
            />
          )}
        </div>
      ))}
    </div>
  );
};
