import { useEffect, useState } from 'react';
import { ArrowDown, ArrowUp, CheckSquare, ChevronDown, ChevronRight, FolderPlus, Plus, Trash2, X } from 'lucide-react';
import type { TemplateStep } from '../../types';
import { newId } from '../../services/storage';

interface StepEditorProps {
  steps: TemplateStep[];
  collapseSignal?: { collapsed: boolean; seq: number };
  defaultCollapsed?: boolean;
  onChange: (steps: TemplateStep[]) => void;
  depth?: number;
}

interface ParallelRailInfo {
  batchNumber: number;
  isParallel: boolean;
  isFirst: boolean;
  isLast: boolean;
  batchSize: number;
  batchDays: number;
}

// 統一固定欄寬網格（對齊排程頁 MilestoneRow）：序 | 移組/並行 | 步驟名稱 | 工期 | 檢核 | 刪除
const STEP_GRID =
  'grid grid-cols-[2.5rem_4.5rem_minmax(10rem,1fr)_7.75rem_4.25rem_2rem] items-center gap-2.5';

function updateStepAt(steps: TemplateStep[], id: string, patch: Partial<TemplateStep>): TemplateStep[] {
  return steps.map((s) => (s.id === id ? { ...s, ...patch } : s));
}

function removeStepAt(steps: TemplateStep[], id: string): TemplateStep[] {
  return steps.filter((s) => s.id !== id);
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

export default function StepEditor({
  steps,
  collapseSignal,
  defaultCollapsed = false,
  onChange,
  depth = 0,
}: StepEditorProps) {
  const [collapsed, setCollapsed] = useState<Set<string>>(() =>
    defaultCollapsed
      ? new Set(steps.filter((s) => s.subSteps && s.subSteps.length > 0).map((s) => s.id))
      : new Set()
  );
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

  function renderStepTableHeader() {
    return (
      <div
        className={`${STEP_GRID} bg-surface/40 border-b border-edge/70 px-4 py-1.5 text-[11px] font-medium text-ink-faint select-none`}
      >
        <span className="text-center">序</span>
        <span className="text-center">排序</span>
        <span>步驟名稱</span>
        <span className="text-center">工期</span>
        <span className="text-center">檢核</span>
        <span aria-hidden="true" />
      </div>
    );
  }

  // ─── Leaf row（固定欄寬＋左側並行括號軌，對齊 MilestoneRow） ───
  function renderLeaf(
    s: TemplateStep,
    siblings: TemplateStep[],
    onSibChange: (next: TemplateStep[]) => void,
    rail: ParallelRailInfo,
  ) {
    const checklist = s.checklistItems ?? [];
    const checklistOpen = openChecklists.has(s.id);
    const sibSegs = buildSegments(siblings);
    const canMoveUp = sibSegs.some((segment) => segment.order < s.groupOrder);
    const canMoveDown = sibSegs.some((segment) => segment.order > s.groupOrder);

    return (
      <div key={s.id}>
        <div className={`${STEP_GRID} px-4 py-2 hover:bg-surface/40 transition-colors`}>
          {/* Col 0: 步驟序號＋左側並行括號軌 */}
          <div
            className="relative self-stretch -my-2 flex items-center justify-center select-none"
            title={
              rail.isParallel
                ? `第 ${rail.batchNumber} 批並行（共 ${rail.batchSize} 項，批次工期 ${rail.batchDays} 天）`
                : `第 ${rail.batchNumber} 步（工期 ${rail.batchDays} 天）`
            }
          >
            {rail.isParallel ? (
              <>
                <span
                  aria-hidden="true"
                  className={`absolute left-1 w-[2px] bg-accent/65 ${
                    rail.isFirst
                      ? 'top-2 bottom-0'
                      : rail.isLast
                        ? 'top-0 bottom-2'
                        : 'inset-y-0'
                  }`}
                />
                {rail.isFirst && (
                  <span aria-hidden="true" className="absolute left-1 top-2 h-[2px] w-1.5 bg-accent/65" />
                )}
                {rail.isLast && (
                  <span aria-hidden="true" className="absolute left-1 bottom-2 h-[2px] w-1.5 bg-accent/65" />
                )}
                {rail.isFirst ? (
                  <span className="ml-2 rounded bg-accent/15 px-1.5 py-0.5 font-mono text-[10px] font-semibold leading-none text-accent tabular-nums">
                    {rail.batchNumber}
                  </span>
                ) : (
                  <span className="ml-2 h-1 w-1 rounded-full bg-accent/45" aria-hidden="true" />
                )}
              </>
            ) : (
              <span className="font-mono text-[11px] text-ink-faint tabular-nums">
                {rail.batchNumber}
              </span>
            )}
          </div>

          {/* Col 1: 移組與並行操作 */}
          <div className="flex items-center justify-center gap-0.5 text-ink-faint">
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

          {/* Col 2: 步驟名稱 */}
          <input
            className="w-full min-w-0 bg-transparent outline-none text-[13px] text-ink placeholder:text-ink-faint"
            value={s.name}
            onChange={(e) => onSibChange(updateStepAt(siblings, s.id, { name: e.target.value }))}
            placeholder="步驟名稱"
          />

          {/* Col 3: 工期（天） */}
          <div className="flex items-center justify-center gap-1 text-xs text-ink-faint font-mono">
            <input
              type="number"
              aria-label={`${s.name}工期（天）`}
              min="0"
              className="w-20 h-7 rounded-md border border-edge bg-surface px-2 py-0.5 text-sm text-ink text-right outline-none focus:border-accent [appearance:textfield]"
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
            <span>天</span>
          </div>

          {/* Col 4: 檢核清單 */}
          <div className="flex justify-center">
            <button
              type="button"
              onClick={() => toggleChecklist(s, siblings, onSibChange)}
              title={checklist.length > 0 ? `檢核清單 (${checklist.length} 項)` : '新增檢核清單'}
              aria-label={`檢核清單 ${s.name}`}
              className={`flex h-7 w-full items-center justify-center gap-1 rounded-md border px-1.5 text-[11px] font-sans transition-colors ${
                checklistOpen || checklist.length > 0
                  ? 'border-accent/40 bg-accent/10 text-accent'
                  : 'border-edge/70 bg-transparent text-ink-faint hover:border-accent/40 hover:text-ink-muted'
              }`}
            >
              <CheckSquare size={12} />
              {checklist.length > 0 && <span className="tabular-nums">{checklist.length}</span>}
            </button>
          </div>

          {/* Col 5: 刪除 */}
          <div className="flex justify-end">
            <button
              type="button"
              aria-label={`刪除步驟 ${s.name}`}
              title="刪除步驟"
              onClick={() => onSibChange(removeStepAt(siblings, s.id))}
              className={`${TOOL_BUTTON_BASE} hover:border-danger/45 hover:text-danger`}
            >
              <Trash2 size={13} />
            </button>
          </div>
        </div>

        {/* 折疊式 Checklist */}
        {checklistOpen && (
          <div className="border-t border-edge/50 bg-surface/35 pl-14 pr-4 py-2 space-y-1.5">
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

  function renderSegmentedLeaves(
    segs: Segment[],
    siblings: TemplateStep[],
    onSibChange: (next: TemplateStep[]) => void,
  ) {
    return (
      <div className="overflow-x-auto">
        <div className="min-w-[38rem]">
          {renderStepTableHeader()}
          <div className="bg-panel/35 divide-y divide-edge/75">
            {segs.map((seg, segIdx) => {
              const isParallel = seg.items.length > 1;
              const batchDays = groupDuration(seg.items);
              return (
                <div
                  key={`pg-${seg.order}-${segIdx}`}
                  className={`divide-y divide-edge/35 ${isParallel ? 'bg-surface/15' : ''}`}
                >
                  {seg.items.map(({ step: sub }, itemIdx) =>
                    renderLeaf(sub, siblings, onSibChange, {
                      batchNumber: segIdx + 1,
                      isParallel,
                      isFirst: itemIdx === 0,
                      isLast: itemIdx === seg.items.length - 1,
                      batchSize: seg.items.length,
                      batchDays,
                    })
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </div>
    );
  }

  // ─── Stage Group container（與 MilestoneRow 卡片語彙 100% 同步） ───
  function renderGroup(s: TemplateStep) {
    const isCollapsed = collapsed.has(s.id);
    const subSteps = s.subSteps ?? [];
    const subSegs = buildSegments(subSteps);
    const stageDays = stepDuration(s);
    const topSegs = buildSegments(steps);
    const canMoveUp = topSegs.some((segment) => segment.order < s.groupOrder);
    const canMoveDown = topSegs.some((segment) => segment.order > s.groupOrder);

    function onSubChange(next: TemplateStep[]) {
      onChange(updateStepAt(steps, s.id, { subSteps: next }));
    }

    return (
      <section
        key={s.id}
        className="rounded-xl overflow-hidden border border-edge border-l-[3px] border-l-accent/75 bg-panel/50"
      >
        {/* Header */}
        <div
          className="flex items-center gap-2.5 px-4 py-2.5 bg-surface/55 hover:bg-surface/80 transition-colors cursor-pointer select-none"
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
            {isCollapsed ? <ChevronRight size={15} /> : <ChevronDown size={15} />}
          </button>
          <input
            className="flex-1 min-w-0 font-semibold bg-transparent outline-none text-ink cursor-text text-sm"
            value={s.name}
            onClick={(e) => e.stopPropagation()}
            onChange={(e) => onChange(updateStepAt(steps, s.id, { name: e.target.value }))}
            placeholder="群組名稱"
          />

          <div className="flex items-center gap-1.5 shrink-0" onClick={(e) => e.stopPropagation()}>
            <span className="rounded-full bg-panel/80 border border-edge/60 px-2 py-0.5 text-[11px] font-mono text-ink-muted tabular-nums mr-1">
              {subSteps.length} 項 · {stageDays} 天
            </span>
            <button
              type="button"
              aria-label={`${s.name}移到上一組`}
              title="移到上一組"
              onClick={() => onChange(moveGroup(steps, s.groupOrder, -1))}
              disabled={!canMoveUp}
              className={`${TOOL_BUTTON_BASE} bg-panel/50 text-ink-muted hover:text-ink disabled:opacity-25`}
            >
              <ArrowUp size={12} />
            </button>
            <button
              type="button"
              aria-label={`${s.name}移到下一組`}
              title="移到下一組"
              onClick={() => onChange(moveGroup(steps, s.groupOrder, 1))}
              disabled={!canMoveDown}
              className={`${TOOL_BUTTON_BASE} bg-panel/50 text-ink-muted hover:text-ink disabled:opacity-25`}
            >
              <ArrowDown size={12} />
            </button>
            <button
              type="button"
              aria-label={`在 ${s.name} 新增步驟`}
              title="在此階段新增步驟"
              onClick={() => addSubStep(s)}
              className={`${TOOL_BUTTON_BASE} bg-panel/50 text-ink-muted hover:border-accent/45 hover:text-accent`}
            >
              <Plus size={13} />
            </button>
            <button
              type="button"
              aria-label={`刪除群組 ${s.name}`}
              title="刪除階段群組"
              onClick={() => onChange(removeStepAt(steps, s.id))}
              className={`${TOOL_BUTTON_BASE} bg-panel/50 text-ink-muted hover:border-danger/45 hover:text-danger`}
            >
              <Trash2 size={13} />
            </button>
          </div>
        </div>

        {/* Body */}
        {!isCollapsed && (
          <div className="border-t border-edge/60">
            {renderSegmentedLeaves(subSegs, subSteps, onSubChange)}
          </div>
        )}
      </section>
    );
  }

  // ─── Top-level render ───
  const topSegs = buildSegments(steps);
  const allTopAreLeaves = steps.length > 0 && steps.every((s) => !s.subSteps || s.subSteps.length === 0);

  return (
    <div className="space-y-3">
      {/* 頂部統一新增工具列 */}
      <div className="flex items-center gap-2 flex-wrap">
        {depth === 0 && (
          <button
            type="button"
            onClick={addGroupStep}
            className="inline-flex items-center gap-1 rounded-lg border border-edge bg-surface/70 px-2.5 py-1.5 text-xs font-medium text-ink-subtle hover:border-accent/50 hover:text-accent transition-colors"
          >
            <FolderPlus size={13} aria-hidden="true" /> 新增階段群組
          </button>
        )}
        <button
          type="button"
          onClick={addTopLeaf}
          className="inline-flex items-center gap-1 rounded-lg border border-edge bg-surface/70 px-2.5 py-1.5 text-xs font-medium text-ink-subtle hover:border-accent/50 hover:text-accent transition-colors"
        >
          <Plus size={13} aria-hidden="true" /> 新增單一步驟
        </button>
      </div>

      {steps.length === 0 ? (
        <div className="rounded-xl border border-edge/70 bg-panel/40 px-4 py-8 text-center text-sm text-ink-faint">
          此範本尚未建立步驟，可點擊上方按鈕新增階段群組或單一步驟。
        </div>
      ) : allTopAreLeaves ? (
        <section className="rounded-xl border border-edge bg-panel/50 overflow-hidden">
          {renderSegmentedLeaves(topSegs, steps, onChange)}
        </section>
      ) : (
        <div className="space-y-3">
          {topSegs.map((seg, segIdx) => {
            const isParallel = seg.items.length > 1;
            const batchDays = groupDuration(seg.items);
            const itemsHasGroup = seg.items.some(({ step }) => step.subSteps && step.subSteps.length > 0);

            if (!itemsHasGroup) {
              return (
                <section key={`tpg-${seg.order}-${segIdx}`} className="rounded-xl border border-edge bg-panel/50 overflow-hidden">
                  {renderSegmentedLeaves([seg], steps, onChange)}
                </section>
              );
            }

            if (isParallel) {
              return (
                <div
                  key={`tpg-${seg.order}-${segIdx}`}
                  className="pl-3 border-l-2 border-accent/65 space-y-2.5"
                >
                  <div className="flex items-center gap-2 text-[11px] text-ink-muted">
                    <span className="rounded bg-accent/15 px-1.5 py-0.5 font-mono font-semibold text-accent">
                      並行階段 · {seg.items.length} 組
                    </span>
                    <span className="font-mono text-ink-faint">批次工期 {batchDays} 天</span>
                  </div>
                  <div className="space-y-2.5">
                    {seg.items.map(({ step: s }) =>
                      s.subSteps && s.subSteps.length > 0
                        ? renderGroup(s)
                        : (
                            <section key={s.id} className="rounded-xl border border-edge bg-panel/50 overflow-hidden">
                              {renderSegmentedLeaves(
                                [{ order: s.groupOrder, items: [{ step: s, idx: 0 }] }],
                                steps,
                                onChange,
                              )}
                            </section>
                          )
                    )}
                  </div>
                </div>
              );
            }

            const onlyStep = seg.items[0].step;
            return renderGroup(onlyStep);
          })}
        </div>
      )}
    </div>
  );
}
