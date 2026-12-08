import type { SpecFieldDef } from '../../types';
import {
  detectStatusTone,
  formatVerificationCell,
  groupSpecFields,
  isSpecValueFilled,
  parseVerificationCell,
  stringifySpecValue,
  VERIFICATION_STATUS_OPTIONS,
  type CellStatusTone,
  type VerificationStatus,
} from '../../services/specMatrixUtils';

interface SpecTabProps {
  specFields: SpecFieldDef[];
  values: Record<string, string | string[]>;
  onChange: (values: Record<string, string | string[]>) => void;
}

const TONE_STYLE: Record<Exclude<CellStatusTone, null>, string> = {
  success: 'bg-success/15 text-success border-success/30',
  warning: 'bg-warning/15 text-warning border-warning/30',
  danger: 'bg-danger/15 text-danger border-danger/30',
  info: 'bg-info/15 text-info border-info/30',
  muted: 'bg-surface/80 text-ink-faint border-edge/70',
};

const INPUT_CLASS =
  'w-full bg-surface border border-edge/70 rounded-lg px-2.5 py-1.5 text-sm text-ink outline-none focus:border-accent transition-colors';

export default function SpecTab({ specFields, values, onChange }: SpecTabProps) {
  function setValue(fieldId: string, value: string) {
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
              const rawValue = values[f.id];

              if (f.type === '驗證狀態') {
                const { status, note } = parseVerificationCell(rawValue);
                const tone = status ? detectStatusTone(status) : null;
                return (
                  <div key={f.id} className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <label className="text-xs text-ink-muted">{displayLabel}</label>
                      {tone && status && (
                        <span className={`text-[11px] font-medium px-1.5 py-0.5 rounded border ${TONE_STYLE[tone]}`}>
                          {status}
                        </span>
                      )}
                    </div>
                    <select
                      aria-label={`${displayLabel} 狀態`}
                      className={INPUT_CLASS}
                      value={status}
                      onChange={(e) =>
                        setValue(f.id, formatVerificationCell(e.target.value as VerificationStatus | '', note))
                      }
                    >
                      <option value="" className="bg-panel text-ink">
                        — 未設定狀態
                      </option>
                      {VERIFICATION_STATUS_OPTIONS.map((opt) => (
                        <option key={opt} value={opt} className="bg-panel text-ink">
                          {opt}
                        </option>
                      ))}
                    </select>
                    <textarea
                      aria-label={`${displayLabel} 備註`}
                      placeholder="單號／備註（選填）"
                      className={`${INPUT_CLASS} min-h-[2.75rem] resize-y text-xs`}
                      rows={1}
                      value={note}
                      onChange={(e) => setValue(f.id, formatVerificationCell(status, e.target.value))}
                    />
                  </div>
                );
              }

              const strValue = stringifySpecValue(rawValue);
              return (
                <div key={f.id}>
                  <label className="text-xs text-ink-muted block mb-1.5">{displayLabel}</label>
                  <textarea
                    className={`${INPUT_CLASS} min-h-[3.75rem] resize-y`}
                    rows={2}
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
