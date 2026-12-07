import { Plus, Trash2 } from 'lucide-react';
import type { SpecFieldDef } from '../../types';
import { groupSpecFields, isSpecValueFilled } from '../../services/specMatrixUtils';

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

const INPUT_CLASS =
  'w-full bg-surface border border-edge/70 rounded-lg px-2.5 py-1.5 text-sm text-ink outline-none focus:border-accent transition-colors';

export default function SpecTab({ specFields, values, onChange }: SpecTabProps) {
  function setValue(fieldId: string, value: string | string[]) {
    onChange({ ...values, [fieldId]: value });
  }

  if (specFields.length === 0) {
    return <p className="text-sm text-ink-faint">尚未定義規格欄位，請先到「專案總表 → 管理欄位」新增。</p>;
  }

  const filledCount = specFields.filter((f) => isSpecValueFilled(values[f.id])).length;
  const sections = groupSpecFields(specFields);

  return (
    <div className="max-w-5xl space-y-6">
      <div className="text-xs text-ink-faint">
        已填寫 <span className="font-mono text-ink-subtle">{filledCount}/{specFields.length}</span> 欄
      </div>

      {sections.map((section) => (
        <section key={section.id} className="space-y-3">
          {sections.length > 1 && (
            <div className="flex items-center gap-3">
              <span className="text-xs font-semibold text-accent">{section.title}</span>
              <span className="text-xs text-ink-faint">{section.items.length} 項</span>
              <div className="h-px flex-1 bg-surface" />
            </div>
          )}

          <div className="grid grid-cols-1 md:grid-cols-2 gap-x-6 gap-y-4">
            {section.items.map(({ field: f, displayLabel }) => {
              const value = values[f.id];

              if (f.type === '清單') {
                const list = Array.isArray(value) ? value : [];
                return (
                  <div key={f.id} className="md:col-span-2">
                    <label className="text-xs text-ink-muted block mb-1.5">{displayLabel}</label>
                    <div className="space-y-1.5">
                      {list.map((item, idx) => (
                        <div key={idx} className="flex items-center gap-1.5">
                          <input
                            className={`flex-1 ${INPUT_CLASS}`}
                            value={item}
                            onChange={(e) => {
                              const next = [...list];
                              next[idx] = e.target.value;
                              setValue(f.id, next);
                            }}
                          />
                          <button
                            type="button"
                            onClick={() => setValue(f.id, list.filter((_, i) => i !== idx))}
                            className="text-ink-faint hover:text-danger p-1 shrink-0"
                          >
                            <Trash2 size={14} />
                          </button>
                        </div>
                      ))}
                      <button
                        type="button"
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
                    <label className="text-xs text-ink-muted block mb-1.5">{displayLabel}</label>
                    <textarea
                      className={`${INPUT_CLASS} min-h-[4.25rem] resize-y`}
                      rows={2}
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
                    <label className="text-xs text-ink-muted block mb-1.5">{displayLabel}</label>
                    <input
                      className={INPUT_CLASS}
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
                    <label className="text-xs text-ink-muted block mb-1.5">{displayLabel}</label>
                    <div className="flex items-center gap-2">
                      <input
                        className={`flex-1 ${INPUT_CLASS}`}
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
                  <label className="text-xs text-ink-muted block mb-1.5">{displayLabel}</label>
                  <input
                    className={INPUT_CLASS}
                    value={strValue}
                    onChange={(e) => setValue(f.id, e.target.value)}
                  />
                </div>
              );
            })}
          </div>
        </section>
      ))}
    </div>
  );
}
