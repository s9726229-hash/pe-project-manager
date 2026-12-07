import { useEffect, useState } from 'react';
import { ArrowDown, ArrowUp, CheckSquare, ChevronDown, ChevronRight, Plus, Trash2, X } from 'lucide-react';
import type { TemplateStep } from '../../types';
import { newId } from '../../services/storage';

interface StepEditorProps {
  steps: TemplateStep[];
  collapseSignal?: { collapsed: boolean; seq: number };
  onChange: (steps: TemplateStep[]) => void;
  depth?: number;
}

function updateStepAt(steps: TemplateStep[], id: string, patch: Partial<TemplateStep>): TemplateStep[] {
  return steps.map((s) => (s.id === id ? { ...s, ...patch } : s));
}

function removeStepAt(steps: TemplateStep[], id: string): TemplateStep[] {
  return steps.filter((s) => s.id !== id);
}

const PARALLEL_COLORS = [
  'rgb(var(--theme-ink-faint))',
  'rgb(var(--theme-success))',
  'rgb(var(--theme-info))',
  'rgb(var(--theme-warning))',
  'rgb(var(--theme-accent))',
  'rgb(var(--theme-danger))',
];
function parallelColor(groupOrder: number): string {
  return PARALLEL_COLORS[groupOrder % PARALLEL_COLORS.length] ?? 'rgb(var(--theme-ink-faint))';
}

const TOOL_BUTTON_BASE =
  'flex h-7 w-7 items-center justify-center rounded-md border border-edge/70 bg-transparent text-ink-faint transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent';

interface Segment {
  order: number;
  items: Array<{ step: TemplateStep; idx: number }>;
}

function buildSegments(steps: TemplateStep[]): Segment[] {
  return [...new Set(steps.map((step) => step.groupOrder))]
    .sort((a, b) => a - b)
    .map((order) => ({
      order,
      items: steps.flatMap((step, idx) => (step.groupOrder === order ? [{ step, idx }] : [])),
    }));
}

function moveGroup(steps: TemplateStep[], groupOrder: number, direction: -1 | 1): TemplateStep[] {
  const groupOrders = [...new Set(steps.map((step) => step.groupOrder))].sort((a, b) => a - b);
  const targetOrder = groupOrders[groupOrders.indexOf(groupOrder) + direction];
  if (targetOrder === undefined) return steps;
  return steps.map((step) => {
    if (step.groupOrder === groupOrder) return { ...step, groupOrder: targetOrder };
    if (step.groupOrder === targetOrder) return { ...step, groupOrder };
    return step;
  });
}

function stepDuration(step: TemplateStep): number {
  const subSteps = step.subSteps ?? [];
  if (subSteps.length === 0) return step.durationDays ?? 0;

  return buildSegments(subSteps).reduce((total, segment) => total + groupDuration(segment.items), 0);
}

function groupDuration(items: Segment['items']): number {
  return Math.max(0, ...items.map(({ step }) => stepDuration(step)));
}

export function computeTemplateSummary(steps: TemplateStep[]): {
  stageCount: number;
  leafCount: number;
  totalDays: number;
} {
  let stageCount = 0;
  let leafCount = 0;
  for (const s of steps) {
    if (s.subSteps && s.subSteps.length > 0) {
      stageCount += 1;
      leafCount += s.subSteps.length;
    } else {
      leafCount += 1;
    }
  }
  const totalDays = buildSegments(steps).reduce((sum, seg) => sum + groupDuration(seg.items), 0);
  return { stageCount, leafCount, totalDays };
}

export default function StepEditor({ steps, collapseSignal, onChange, depth = 0 }: StepEditorProps) {
  const [collapsed, setCollapsed] = useState<Set<string>>(() => new Set());
  const [openChecklists, setOpenChecklists] = useState<Set<string>>(() => new Set());

  useEffect(() => {
    if (!collapseSignal) return;
    if (collapseSignal.collapsed) {
      const groupIds = steps.filter((s) => s.subSteps && s.subSteps.length > 0).map((s) => s.id);
      setCollapsed(new Set(groupIds));
    } else {
      setCollapsed(new Set());
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [collapseSignal]);

  function toggleCollapsed(id: string) {
    setCollapsed((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function toggleChecklist(step: TemplateStep, siblings: TemplateStep[], onSibChange: (next: TemplateStep[]) => void) {
    const isOpen = openChecklists.has(step.id);
    if (!isOpen && (step.checklistItems ?? []).length === 0) {
      onSibChange(updateStepAt(siblings, step.id, { checklistItems: [''] }));
    }
    setOpenChecklists((prev) => {
      const next = new Set(prev);
      if (next.has(step.id)) next.delete(step.id);
      else next.add(step.id);
      return next;
    });
  }

  function addGroupStep() {
    onChange([
      ...steps,
      {
        id: newId(),
        name: '新群組',
        groupOrder: (steps[steps.length - 1]?.groupOrder ?? 0) + 1,
        subSteps: [{ id: newId(), name: '新子步驟', groupOrder: 1 }],
      },
    ]);
  }

  function addTopLeaf() {
    onChange([...steps, { id: newId(), name: '新步驟', groupOrder: (steps[steps.length - 1]?.groupOrder ?? 0) + 1 }]);
  }

  function addSubStep(parent: TemplateStep) {
    const existing = parent.subSteps ?? [];
    const nextOrder = existing.length ? Math.max(...existing.map((s) => s.groupOrder)) + 1 : 1;
    const subSteps = [...existing, { id: newId(), name: '新子步驟', groupOrder: nextOrder }];
    onChange(updateStepAt(steps, parent.id, { subSteps, checklistItems: undefined, durationDays: undefined }));
    setCollapsed((prev) => {
      const next = new Set(prev);
      next.delete(parent.id);
      return next;
    });
  }

  function moveToAdjacentGroup(
    s: TemplateStep,
    direction: -1 | 1,
    siblings: TemplateStep[],
    onSibChange: (next: TemplateStep[]) => void,
  ) {
    const groupOrders = [...new Set(siblings.map((step) => step.groupOrder))].sort((a, b) => a - b);
    const currentIndex = groupOrders.indexOf(s.groupOrder);
    const target = groupOrders[currentIndex + direction];
    if (target !== undefined) onSibChange(updateStepAt(siblings, s.id, { groupOrder: target }));
  }

  function addParallelStep(s: TemplateStep, siblings: TemplateStep[], onSibChange: (next: TemplateStep[]) => void) {
    onSibChange([...siblings, { id: newId(), name: '新子步驟', groupOrder: s.groupOrder }]);
  }

  function renderGroupHeader(seg: Segment, segmentIndex: number, compact = false) {
    const isParallel = seg.items.length > 1;
    const color = parallelColor(seg.order);

    return (
      <div className={`flex items-center gap-2 px-3 ${compact ? 'py-1 bg-surface/25' : 'py-1 bg-surface/35'}`}>
        <div className="flex-1 h-px" style={{ background: color, opacity: isParallel ? 0.45 : 0.2 }} />
        <span className="text-[11px] whitespace-nowrap text-ink-muted">第 {segmentIndex + 1} 組</span>
        <span
          className={`text-[11px] whitespace-nowrap ${isParallel ? 'font-medium' : ''}`}
          style={{ color, opacity: isParallel ? 0.95 : 0.75 }}
        >
          {isParallel ? '並行啟動' : '依序啟動'}
        </span>
        <span className="text-[11px] whitespace-nowrap text-ink-faint font-mono">
          群組工期 {groupDuration(seg.items)} 天
        </span>
        <div className="flex-1 h-px" style={{ background: color, opacity: isParallel ? 0.45 : 0.2 }} />
      </div>
    );
  }

  // ─── Leaf row ───
  function renderLeaf(
    s: TemplateStep,
    siblings: TemplateStep[],
    onSibChange: (next: TemplateStep[]) => void,
    standalone = false,
  ) {
    const checklist = s.checklistItems ?? [];
    const checklistOpen = openChecklists.has(s.id);
    const sibSegs = buildSegments(siblings);
    const canMoveUp = sibSegs.some((segment) => segment.order < s.groupOrder);
    const canMoveDown = sibSegs.some((segment) => segment.order > s.groupOrder);

    return (
      <div key={s.id} className={standalone ? 'rounded-lg border border-edge bg-panel/70' : ''}>
        <div className="flex items-center gap-2 px-3 py-2 group/row hover:bg-surface/30 transition-colors">
          {/* 移組與並行操作 */}
          <div className="flex shrink-0 items-center gap-0.5 text-ink-faint">
            <button
              type="button"
              aria-label={`${s.name}移到上一組`}
              title="移到上一組"
              onClick={() => moveToAdjacentGroup(s, -1, siblings, onSibChange)}
              disabled={!canMoveUp}
              className="p-1 rounded hover:bg-surface hover:text-ink disabled:opacity-20 transition-colors"
            >
              <ArrowUp size={12} />
            </button>
            <button
              type="button"
              aria-label={`${s.name}移到下一組`}
              title="移到下一組"
              onClick={() => moveToAdjacentGroup(s, 1, siblings, onSibChange)}
              disabled={!canMoveDown}
              className="p-1 rounded hover:bg-surface hover:text-ink disabled:opacity-20 transition-colors"
            >
              <ArrowDown size={12} />
            </button>
            <button
              type="button"
              aria-label={`${s.name}加入同組並行任務`}
              title="加入同組並行任務"
              onClick={() => addParallelStep(s, siblings, onSibChange)}
              className="p-1 rounded hover:bg-surface hover:text-accent transition-colors"
            >
              <Plus size={12} />
            </button>
          </div>

          {/* 步驟名稱 */}
          <input
            className="flex-1 min-w-0 bg-transparent outline-none text-[13px] text-ink placeholder:text-ink-faint"
            value={s.name}
            onChange={(e) => onSibChange(updateStepAt(siblings, s.id, { name: e.target.value }))}
            placeholder="步驟名稱"
          />

          {/* 工期 + 檢核清單鈕 + 刪除 */}
          <div className="flex items-center gap-1.5 shrink-0 text-xs text-ink-faint font-mono">
            <span className="flex items-center gap-1 whitespace-nowrap">
              工期
              <input
                type="number"
                aria-label={`${s.name}工期（天）`}
                min="0"
                className="w-20 h-7 rounded-md border border-edge bg-surface px-2 py-0.5 text-sm text-ink outline-none focus:border-accent [appearance:textfield]"
                value={s.durationDays ?? ''}
                placeholder="0"
                onChange={(e) =>
                  onSibChange(
                    updateStepAt(siblings, s.id, {
                      durationDays: e.target.value === '' ? undefined : Number(e.target.value),
                    }),
                  )
                }
              />
              天
            </span>

            <button
              type="button"
              onClick={() => toggleChecklist(s, siblings, onSibChange)}
              title={checklist.length > 0 ? `檢核清單 (${checklist.length} 項)` : '新增檢核清單'}
              aria-label={`檢核清單 ${s.name}`}
              className={`flex h-7 items-center justify-center gap-1 rounded-md border px-1.5 text-[11px] font-sans transition-colors ${
                checklistOpen || checklist.length > 0
                  ? 'border-accent/40 bg-accent/10 text-accent'
                  : 'border-edge/70 bg-transparent text-ink-faint hover:border-accent/40 hover:text-ink-muted'
              }`}
            >
              <CheckSquare size={12} />
              {checklist.length > 0 && <span className="tabular-nums">{checklist.length}</span>}
            </button>

            <button
              type="button"
              aria-label={`刪除步驟 ${s.name}`}
              title="刪除步驟"
              onClick={() => onSibChange(removeStepAt(siblings, s.id))}
              className={`${TOOL_BUTTON_BASE} hover:border-danger/40 hover:text-danger`}
            >
              <Trash2 size={13} />
            </button>
          </div>
        </div>

        {/* 折疊式 Checklist（點檢核鈕才展開，不再每列常駐佔高） */}
        {checklistOpen && (
          <div className="border-t border-edge/50 bg-surface/35 pl-12 pr-3 py-2 space-y-1.5">
            {checklist.map((item, i) => (
              <div key={i} className="flex items-center gap-2 text-xs text-ink-muted">
                <span className="text-ink-faint">☐</span>
                <input
                  className="flex-1 bg-surface/60 rounded px-2 py-1 outline-none"
                  value={item}
                  onChange={(e) => {
                    const items = [...checklist];
                    items[i] = e.target.value;
                    onSibChange(updateStepAt(siblings, s.id, { checklistItems: items }));
                  }}
                  placeholder="檢核項目..."
                />
                <button
                  type="button"
                  aria-label="移除檢核項目"
                  onClick={() => {
                    const items = checklist.filter((_, j) => j !== i);
                    onSibChange(updateStepAt(siblings, s.id, { checklistItems: items }));
                  }}
                  className="text-ink-faint hover:text-danger"
                >
                  <X size={12} />
                </button>
              </div>
            ))}
            <button
              type="button"
              onClick={() => onSibChange(updateStepAt(siblings, s.id, { checklistItems: [...checklist, ''] }))}
              className="text-xs text-ink-faint hover:text-accent/80 flex items-center gap-1 pt-0.5"
            >
              <Plus size={11} /> 新增檢核項目
            </button>
          </div>
        )}
      </div>
    );
  }

  // ─── Stage Group container (對齊 MilestoneRow 卡片語彙) ───
  function renderGroup(s: TemplateStep) {
    const isCollapsed = collapsed.has(s.id);
    const subSteps = s.subSteps ?? [];
    const subSegs = buildSegments(subSteps);
    const accentColor = parallelColor(s.groupOrder);
    const stageDays = stepDuration(s);
    const topSegs = buildSegments(steps);
    const canMoveUp = topSegs.some((segment) => segment.order < s.groupOrder);
    const canMoveDown = topSegs.some((segment) => segment.order > s.groupOrder);

    function onSubChange(next: TemplateStep[]) {
      onChange(updateStepAt(steps, s.id, { subSteps: next }));
    }

    return (
      <div
        key={s.id}
        className="rounded-lg overflow-hidden border border-raised/90 border-l-[3px] shadow-sm"
        style={{ borderLeftColor: accentColor }}
      >
        {/* Header */}
        <div
          className="flex items-center gap-2 px-3 py-2 bg-surface cursor-pointer select-none group/hdr"
          onClick={() => toggleCollapsed(s.id)}
        >
          <button
            type="button"
            aria-label={isCollapsed ? `展開 ${s.name}` : `收合 ${s.name}`}
            className="text-ink-muted hover:text-ink shrink-0"
            onClick={(e) => {
              e.stopPropagation();
              toggleCollapsed(s.id);
            }}
          >
            {isCollapsed ? <ChevronRight size={14} /> : <ChevronDown size={14} />}
          </button>
          <input
            className="flex-1 min-w-0 font-semibold bg-transparent outline-none text-ink cursor-text text-sm"
            value={s.name}
            onClick={(e) => e.stopPropagation()}
            onChange={(e) => onChange(updateStepAt(steps, s.id, { name: e.target.value }))}
            placeholder="群組名稱"
          />

          <div className="flex items-center gap-1.5 shrink-0" onClick={(e) => e.stopPropagation()}>
            <span className="text-xs font-mono text-ink-faint mr-1">
              {subSteps.length} 項 · {stageDays} 天
            </span>
            <button
              type="button"
              aria-label={`${s.name}移到上一組`}
              title="移到上一組"
              onClick={() => onChange(moveGroup(steps, s.groupOrder, -1))}
              disabled={!canMoveUp}
              className={`${TOOL_BUTTON_BASE} border-raised bg-panel/40 text-ink-muted hover:text-ink disabled:opacity-25`}
            >
              <ArrowUp size={12} />
            </button>
            <button
              type="button"
              aria-label={`${s.name}移到下一組`}
              title="移到下一組"
              onClick={() => onChange(moveGroup(steps, s.groupOrder, 1))}
              disabled={!canMoveDown}
              className={`${TOOL_BUTTON_BASE} border-raised bg-panel/40 text-ink-muted hover:text-ink disabled:opacity-25`}
            >
              <ArrowDown size={12} />
            </button>
            <button
              type="button"
              aria-label={`在 ${s.name} 新增步驟`}
              title="在此階段新增步驟"
              onClick={() => addSubStep(s)}
              className={`${TOOL_BUTTON_BASE} border-raised bg-panel/40 text-ink-muted hover:border-accent/40 hover:text-accent`}
            >
              <Plus size={13} />
            </button>
            <button
              type="button"
              aria-label={`刪除群組 ${s.name}`}
              title="刪除階段群組"
              onClick={() => onChange(removeStepAt(steps, s.id))}
              className={`${TOOL_BUTTON_BASE} border-raised bg-panel/40 text-ink-muted hover:border-danger/40 hover:text-danger`}
            >
              <Trash2 size={13} />
            </button>
          </div>
        </div>

        {/* Body */}
        {!isCollapsed && (
          <div className="bg-panel/45 border-t border-edge/60 divide-y divide-edge/50">
            {subSegs.map((seg, segmentIndex) => (
              <div key={`pg-${seg.order}`} className="divide-y divide-edge/40">
                {renderGroupHeader(seg, segmentIndex, true)}
                {seg.items.map(({ step: sub }) => renderLeaf(sub, subSteps, onSubChange))}
              </div>
            ))}
          </div>
        )}
      </div>
    );
  }

  // ─── Top-level render ───
  const topSegs = buildSegments(steps);

  return (
    <div className="space-y-3">
      {topSegs.map((seg, segmentIndex) => (
        <div key={`tpg-${seg.order}`} className="space-y-2">
          {renderGroupHeader(seg, segmentIndex)}
          <div className="space-y-2">
            {seg.items.map(({ step: s }) =>
              s.subSteps && s.subSteps.length > 0 ? renderGroup(s) : renderLeaf(s, steps, onChange, true)
            )}
          </div>
        </div>
      ))}

      <div className="flex items-center gap-4 pt-1">
        {depth === 0 && (
          <button
            type="button"
            onClick={addGroupStep}
            className="text-sm text-accent hover:text-accent/80 flex items-center gap-1"
          >
            <Plus size={14} /> 新增階段群組
          </button>
        )}
        <button
          type="button"
          onClick={addTopLeaf}
          className="text-sm text-accent hover:text-accent/80 flex items-center gap-1"
        >
          <Plus size={14} /> 新增單一步驟
        </button>
      </div>
    </div>
  );
}
