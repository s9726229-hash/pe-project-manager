import { useState } from 'react';
import { Ban, CheckCircle2, ChevronDown, ChevronRight, CircleDot, Clock, Filter, XCircle } from 'lucide-react';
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
  'w-full bg-surface border border-edge/70 rounded-lg px-2.5 py-1.5 text-xs text-ink outline-none focus:border-accent transition-colors';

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
  const [onlyFilled, setOnlyFilled] = useState(false);
  // 若已有部分分組填寫資料，預設將全空白分組收合，減少大量捲動
  const [collapsedSections, setCollapsedSections] = useState<Set<string>>(() => {
    const initialSections = groupSpecFields(specFields);
    if (initialSections.length <= 1) return new Set();
    const anyFilled = initialSections.some((sec) =>
      sec.items.some(({ field: f }) => isSpecValueFilled(values[f.id]))
    );
    if (!anyFilled) return new Set();
    return new Set(
      initialSections
        .filter((sec) => sec.items.every(({ field: f }) => !isSpecValueFilled(values[f.id])))
        .map((sec) => sec.id)
    );
  });

  function setValue(fieldId: string, value: string) {
    onChange({ ...values, [fieldId]: value });
  }

  function toggleSection(sectionId: string) {
    setCollapsedSections((prev) => {
      const next = new Set(prev);
      if (next.has(sectionId)) next.delete(sectionId);
      else next.add(sectionId);
      return next;
    });
  }

  if (specFields.length === 0) {
    return (
      <div className="rounded-xl border border-edge/70 bg-panel/40 px-4 py-8 text-center text-sm text-ink-faint">
        尚未定義規格欄位，請先到「專案總表 → 管理欄位」新增。
      </div>
    );
  }

  const fallbackSheetId = sheets?.[0]?.id;
  const activeSheetId =
    sheets && selectedSheetId !== 'ALL' && sheets.some((s) => s.id === selectedSheetId)
      ? selectedSheetId
      : 'ALL';

  const sheetFields =
    sheets && activeSheetId !== 'ALL'
      ? specFields.filter((f) => (f.sheetId ?? fallbackSheetId) === activeSheetId)
      : specFields;

  const filledCount = sheetFields.filter((f) => isSpecValueFilled(values[f.id])).length;
  const visibleFields = onlyFilled
    ? sheetFields.filter((f) => isSpecValueFilled(values[f.id]))
    : sheetFields;
  const sections = groupSpecFields(visibleFields);

  return (
    <div className="space-y-4">
      {/* 頂部統一工具列 */}
      <div className="flex items-center justify-between gap-3 flex-wrap">
        {sheets && sheets.length > 1 ? (
          <div className="inline-flex items-center gap-1 flex-wrap rounded-lg border border-edge bg-panel/60 p-0.5" role="tablist" aria-label="總表分頁切換">
            <button
              type="button"
              role="tab"
              aria-selected={activeSheetId === 'ALL'}
              onClick={() => setSelectedSheetId('ALL')}
              className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${
                activeSheetId === 'ALL'
                  ? 'bg-accent/20 text-accent'
                  : 'text-ink-muted hover:text-ink'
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
                      : 'text-ink-muted hover:text-ink'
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

        <div className="flex items-center gap-2.5">
          <button
            type="button"
            aria-pressed={onlyFilled}
            onClick={() => setOnlyFilled((v) => !v)}
            className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-xs transition-colors ${
              onlyFilled
                ? 'border-accent/45 bg-accent/15 text-accent font-medium'
                : 'border-edge bg-surface/60 text-ink-muted hover:text-ink'
            }`}
          >
            <Filter size={12} aria-hidden="true" /> 僅看已填
          </button>
          <span className="text-xs text-ink-faint">
            已填寫 <span className="font-mono text-ink-subtle tabular-nums">{filledCount}/{sheetFields.length}</span> 欄
          </span>
        </div>
      </div>

      {visibleFields.length === 0 ? (
        <div className="rounded-xl border border-edge/70 bg-panel/40 px-4 py-8 text-center text-sm text-ink-faint">
          {onlyFilled
            ? '目前此分頁尚無已填寫的欄位。'
            : '此分頁尚未新增欄位，可到「專案總表 → 管理欄位」建立。'}
        </div>
      ) : (
        sections.map((section) => {
          const collapsed = collapsedSections.has(section.id);
          const sectionFilled = section.items.filter(({ field: f }) => isSpecValueFilled(values[f.id])).length;
          const showHeader = sections.length > 1 || section.title !== '規格追蹤';

          return (
            <section key={section.id} className="rounded-xl border border-edge bg-panel/50 overflow-hidden">
              {showHeader && (
                <button
                  type="button"
                  aria-expanded={!collapsed}
                  onClick={() => toggleSection(section.id)}
                  className="w-full flex items-center gap-2 px-4 py-2.5 text-left bg-surface/55 hover:bg-surface/80 transition-colors"
                >
                  {collapsed ? (
                    <ChevronRight size={14} className="text-ink-muted shrink-0" />
                  ) : (
                    <ChevronDown size={14} className="text-ink-muted shrink-0" />
                  )}
                  <span className="text-xs font-semibold text-ink">{section.title}</span>
                  <span className="rounded-full bg-panel/80 border border-edge/60 px-2 py-0.5 text-[11px] font-mono text-ink-muted tabular-nums">
                    {sectionFilled}/{section.items.length}
                  </span>
                </button>
              )}

              {!collapsed && (
                <div className={`grid grid-cols-1 lg:grid-cols-2 gap-3 p-4 ${showHeader ? 'border-t border-edge/60' : ''}`}>
                  {section.items.map(({ field: f, displayLabel }) => {
                    const rawValue = values[f.id];

                    if (f.type === '驗證狀態') {
                      const { status, note } = parseVerificationCell(rawValue);
                      return (
                        <div key={f.id} className="rounded-lg border border-edge/60 bg-surface/35 p-2.5 space-y-2">
                          <div className="flex items-center justify-between gap-2 flex-wrap">
                            <label className="text-xs font-medium text-ink-subtle">{displayLabel}</label>
                            <div className="flex flex-wrap gap-1">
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
                                    className={`inline-flex items-center gap-1 rounded-md border px-1.5 py-0.5 text-[11px] font-medium transition-colors ${
                                      selected
                                        ? TONE_STYLE[tone]
                                        : 'border-edge/70 bg-panel/60 text-ink-muted hover:text-ink hover:border-edge'
                                    }`}
                                  >
                                    {renderToneIcon(tone)}
                                    {opt}
                                  </button>
                                );
                              })}
                            </div>
                          </div>
                          <textarea
                            aria-label={`${displayLabel} 備註`}
                            placeholder="單號／備註（選填）"
                            className={`${INPUT_CLASS} min-h-[2rem] resize-y`}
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
                      <div key={f.id} className="rounded-lg border border-edge/60 bg-surface/35 p-2.5 space-y-1.5">
                        <div className="flex items-center justify-between gap-2">
                          <label className="text-xs font-medium text-ink-subtle">{displayLabel}</label>
                          <button
                            type="button"
                            aria-pressed={isNa}
                            onClick={() => setValue(f.id, isNa ? '' : 'N/A')}
                            className={`inline-flex items-center gap-1 rounded border px-1.5 py-0.5 text-[10px] font-medium transition-colors ${
                              isNa
                                ? TONE_STYLE.muted
                                : 'border-edge/70 bg-panel/60 text-ink-faint hover:text-ink'
                            }`}
                          >
                            <Ban size={10} aria-hidden="true" />
                            N/A
                          </button>
                        </div>
                        <textarea
                          className={`${INPUT_CLASS} min-h-[2.25rem] resize-y`}
                          rows={1}
                          value={strValue}
                          onChange={(e) => setValue(f.id, e.target.value)}
                        />
                      </div>
                    );
                  })}
                </div>
              )}
            </section>
          );
        })
      )}
    </div>
  );
}
