import { useState } from 'react';
import { Ban, CheckCircle2, CircleDot, Clock, XCircle } from 'lucide-react';
import type { SpecFieldDef, SpecSheet } from '../../types';
import {
  detectStatusTone,
  formatVerificationCell,
  groupSpecFields,
  isSpecValueFilled,
  matchCanonicalStatus,
  parseVerificationCell,
  stringifySpecValue,
  VERIFICATION_STATUS_OPTIONS,
  type CellStatusTone,
  type VerificationStatus,
} from '../../services/specMatrixUtils';

interface SpecTabProps {
  specFields: SpecFieldDef[];
  specSheets?: SpecSheet[];
  values: Record<string, string | string[]>;
  onChange: (values: Record<string, string | string[]>) => void;
}

const TONE_STYLE: Record<Exclude<CellStatusTone, null>, string> = {
  success: 'bg-success/15 text-success border-success/40',
  warning: 'bg-warning/15 text-warning border-warning/40',
  danger: 'bg-danger/15 text-danger border-danger/40',
  info: 'bg-info/15 text-info border-info/40',
  muted: 'bg-surface/80 text-ink-faint border-edge/70',
};

const INPUT_CLASS =
  'w-full bg-surface border border-edge/70 rounded-lg px-2.5 py-1.5 text-sm text-ink outline-none focus:border-accent transition-colors';

function renderToneIcon(tone: Exclude<CellStatusTone, null>) {
  switch (tone) {
    case 'success':
      return <CheckCircle2 size={11} className="shrink-0" aria-hidden="true" />;
    case 'warning':
      return <Clock size={11} className="shrink-0" aria-hidden="true" />;
    case 'danger':
      return <XCircle size={11} className="shrink-0" aria-hidden="true" />;
    case 'info':
      return <CircleDot size={11} className="shrink-0" aria-hidden="true" />;
    case 'muted':
      return <Ban size={11} className="shrink-0" aria-hidden="true" />;
  }
}

export default function SpecTab({ specFields, specSheets, values, onChange }: SpecTabProps) {
  const sheets = specSheets && specSheets.length > 0 ? specSheets : undefined;
  const [selectedSheetId, setSelectedSheetId] = useState<string>('ALL');

  function setValue(fieldId: string, value: string) {
    onChange({ ...values, [fieldId]: value });
  }

  if (specFields.length === 0) {
    return <p className="text-sm text-ink-faint">尚未定義規格欄位，請先到「專案總表 → 管理欄位」新增。</p>;
  }

  const fallbackSheetId = sheets?.[0]?.id;
  const activeSheetId =
    sheets && selectedSheetId !== 'ALL' && sheets.some((s) => s.id === selectedSheetId)
      ? selectedSheetId
      : 'ALL';

  const visibleFields =
    sheets && activeSheetId !== 'ALL'
      ? specFields.filter((f) => (f.sheetId ?? fallbackSheetId) === activeSheetId)
      : specFields;

  const filledCount = visibleFields.filter((f) => isSpecValueFilled(values[f.id])).length;
  const sections = groupSpecFields(visibleFields);

  return (
    <div className="max-w-5xl space-y-6">
      <div className="flex items-center justify-between gap-3 flex-wrap">
        {sheets && sheets.length > 1 ? (
          <div className="flex items-center gap-1.5 flex-wrap" role="tablist" aria-label="總表分頁切換">
            <button
              type="button"
              role="tab"
              aria-selected={activeSheetId === 'ALL'}
              onClick={() => setSelectedSheetId('ALL')}
              className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${
                activeSheetId === 'ALL'
                  ? 'bg-accent/20 text-accent'
                  : 'bg-surface/60 text-ink-muted hover:text-ink'
              }`}
            >
              全部 ({specFields.length})
            </button>
            {sheets.map((sheet) => {
              const count = specFields.filter((f) => (f.sheetId ?? fallbackSheetId) === sheet.id).length;
              const active = activeSheetId === sheet.id;
              return (
                <button
                  key={sheet.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setSelectedSheetId(sheet.id)}
                  className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${
                    active
                      ? 'bg-accent/20 text-accent'
                      : 'bg-surface/60 text-ink-muted hover:text-ink'
                  }`}
                >
                  {sheet.name}
                  <span className="ml-1 text-[11px] opacity-75">({count})</span>
                </button>
              );
            })}
          </div>
        ) : (
          <div />
        )}
        <div className="text-xs text-ink-faint">
          已填寫 <span className="font-mono text-ink-subtle">{filledCount}/{visibleFields.length}</span> 欄
        </div>
      </div>

      {visibleFields.length === 0 ? (
        <p className="text-sm text-ink-faint">此分頁尚未新增欄位，可到「專案總表 → 管理欄位」建立。</p>
      ) : (
        sections.map((section) => (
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
                  return (
                    <div key={f.id} className="space-y-1.5">
                      <label className="text-xs text-ink-muted block">{displayLabel}</label>
                      <div className="flex flex-wrap gap-1.5">
                        {VERIFICATION_STATUS_OPTIONS.map((opt) => {
                          const selected = status === opt;
                          const tone = detectStatusTone(opt) ?? 'muted';
                          return (
                            <button
                              key={opt}
                              type="button"
                              aria-pressed={selected}
                              onClick={() =>
                                setValue(f.id, formatVerificationCell(selected ? '' : (opt as VerificationStatus), note))
                              }
                              className={`inline-flex items-center gap-1 rounded-md border px-2 py-1 text-xs font-medium transition-colors ${
                                selected
                                  ? TONE_STYLE[tone]
                                  : 'border-edge/70 bg-surface/60 text-ink-muted hover:text-ink hover:border-edge'
                              }`}
                            >
                              {renderToneIcon(tone)}
                              {opt}
                            </button>
                          );
                        })}
                      </div>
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
                const isNa = matchCanonicalStatus(strValue) === 'N/A';
                return (
                  <div key={f.id}>
                    <div className="mb-1.5 flex items-center justify-between gap-2">
                      <label className="text-xs text-ink-muted">{displayLabel}</label>
                      <button
                        type="button"
                        aria-pressed={isNa}
                        onClick={() => setValue(f.id, isNa ? '' : 'N/A')}
                        className={`inline-flex items-center gap-1 rounded border px-1.5 py-0.5 text-[10px] font-medium transition-colors ${
                          isNa
                            ? TONE_STYLE.muted
                            : 'border-edge/70 bg-surface/60 text-ink-faint hover:text-ink'
                        }`}
                      >
                        <Ban size={10} aria-hidden="true" />
                        N/A
                      </button>
                    </div>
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
        ))
      )}
    </div>
  );
}
