import { Plus, Trash2 } from 'lucide-react';
import type { SpecFieldDef } from '../../types';

interface SpecTabProps {
  specFields: SpecFieldDef[];
  values: Record<string, string | string[]>;
  onChange: (values: Record<string, string | string[]>) => void;
}

function verificationBadge(value: string) {
  const upper = value.toUpperCase();
  if (upper.includes('PASS')) return <span className="text-xs px-1.5 py-0.5 rounded bg-success/15 text-success shrink-0">PASS</span>;
  if (upper.includes('FAIL') || upper.includes('NG')) return <span className="text-xs px-1.5 py-0.5 rounded bg-danger/15 text-danger shrink-0">FAIL</span>;
  return null;
}

export default function SpecTab({ specFields, values, onChange }: SpecTabProps) {
  function setValue(fieldId: string, value: string | string[]) {
    onChange({ ...values, [fieldId]: value });
  }

  if (specFields.length === 0) {
    return <p className="text-sm text-ink-faint">尚未定義規格欄位，請先到「規格欄位」頁面新增。</p>;
  }

  return (
    <div className="space-y-4 max-w-2xl">
      {specFields.map((f) => {
        const value = values[f.id];

        if (f.type === '清單') {
          const list = Array.isArray(value) ? value : [];
          return (
            <div key={f.id}>
              <label className="text-xs text-ink-muted block mb-1">{f.label}</label>
              <div className="space-y-1.5">
                {list.map((item, idx) => (
                  <div key={idx} className="flex items-center gap-1.5">
                    <input
                      className="flex-1 bg-surface rounded px-2 py-1.5 text-sm"
                      value={item}
                      onChange={(e) => {
                        const next = [...list];
                        next[idx] = e.target.value;
                        setValue(f.id, next);
                      }}
                    />
                    <button
                      onClick={() => setValue(f.id, list.filter((_, i) => i !== idx))}
                      className="text-ink-faint hover:text-danger p-1 shrink-0"
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                ))}
                <button
                  onClick={() => setValue(f.id, [...list, ''])}
                  className="flex items-center gap-1 text-xs text-accent hover:text-accent/80"
                >
                  <Plus size={13} /> 新增一筆
                </button>
              </div>
            </div>
          );
        }

        const strValue = typeof value === 'string' ? value : '';

        if (f.type === '長文字') {
          return (
            <div key={f.id}>
              <label className="text-xs text-ink-muted block mb-1">{f.label}</label>
              <textarea
                className="w-full bg-surface rounded px-2 py-1.5 text-sm min-h-20"
                value={strValue}
                onChange={(e) => setValue(f.id, e.target.value)}
              />
            </div>
          );
        }

        if (f.type === '選項') {
          const datalistId = `spec-options-${f.id}`;
          return (
            <div key={f.id}>
              <label className="text-xs text-ink-muted block mb-1">{f.label}</label>
              <input
                className="w-full bg-surface rounded px-2 py-1.5 text-sm"
                list={datalistId}
                value={strValue}
                onChange={(e) => setValue(f.id, e.target.value)}
              />
              <datalist id={datalistId}>
                {(f.options ?? []).map((o) => (
                  <option key={o} value={o} />
                ))}
              </datalist>
            </div>
          );
        }

        if (f.type === '驗證狀態') {
          return (
            <div key={f.id}>
              <label className="text-xs text-ink-muted block mb-1">{f.label}</label>
              <div className="flex items-center gap-2">
                <input
                  className="flex-1 bg-surface rounded px-2 py-1.5 text-sm"
                  value={strValue}
                  onChange={(e) => setValue(f.id, e.target.value)}
                />
                {strValue && verificationBadge(strValue)}
              </div>
            </div>
          );
        }

        // 文字 / 人員
        return (
          <div key={f.id}>
            <label className="text-xs text-ink-muted block mb-1">{f.label}</label>
            <input
              className="w-full bg-surface rounded px-2 py-1.5 text-sm"
              value={strValue}
              onChange={(e) => setValue(f.id, e.target.value)}
            />
          </div>
        );
      })}
    </div>
  );
}
