import { useEffect, useState } from 'react';
import { CheckSquare, ChevronDown, ChevronRight, CornerDownRight, Plus, Trash2, X } from 'lucide-react';
import type { Milestone } from '../../types';
import {
  computeProgressPercent,
  flattenLeaves,
  getMilestoneDateRange,
  getMilestoneTodayStatus,
  isGroupMilestone,
  isMilestoneDone,
} from '../../services/milestoneUtils';
import { localTodayIso } from '../../services/dateUtils';
import { newId } from '../../services/storage';

interface ParallelRailInfo {
  batchNumber: number;
  isParallel: boolean;
  isFirst: boolean;
  isLast: boolean;
  batchSize: number;
}

interface TreeChildInfo {
  isLastChild: boolean;
  parentParallelRail?: ParallelRailInfo;
}

interface MilestoneRowProps {
  milestone: Milestone;
  collapseSignal?: { collapsed: boolean; seq: number };
  parallelRail?: ParallelRailInfo;
  treeChildInfo?: TreeChildInfo;
  onChange: (milestone: Milestone) => void;
  onStartDateChange: (leafId: string, newValue: string) => void;
  onEndDateChange: (leafId: string, newValue: string) => void;
  onAddSubItem: (parentId: string) => void;
  onDelete: (id: string) => void;
  depth?: number;
}

// 統一固定欄寬網格（對齊新版待辦子項目與範本編輯器）：序 | 展開槽 | 狀態 | 項目名稱 | 預計期間 | 檢核 | 操作
const MILESTONE_GRID =
  'grid grid-cols-[2.25rem_1.25rem_5.5rem_minmax(10rem,1fr)_17.5rem_4.25rem_4.25rem] items-center gap-2';
const MILESTONE_STANDALONE_GRID =
  'grid grid-cols-[5.5rem_minmax(10rem,1fr)_17.5rem_4.25rem_4.25rem] items-center gap-2.5';

const TODAY_STYLE: Record<string, string> = {
  overdue: 'text-danger bg-danger/10 border-danger/35',
  current: 'text-warning bg-warning/10 border-warning/35',
  upcoming: 'text-ink-muted bg-panel/80 border-edge',
  done: 'text-success bg-success/10 border-success/35',
  na: 'text-ink-faint bg-surface/60 border-edge/60 line-through',
};
const TODAY_LABEL: Record<string, string> = {
  overdue: '逾期',
  current: '進行中',
  upcoming: '未開始',
  done: '已完成',
  na: '不適用',
};

const LEAF_STATUS_STYLE: Record<string, string> = {
  待辦: 'text-ink-muted bg-surface/80 border-edge',
  進行中: 'text-warning bg-warning/15 border-warning/40',
  已完成: 'text-success bg-success/15 border-success/40',
  不適用: 'text-ink-faint bg-surface/50 border-edge/60',
};

const TOOL_BUTTON_BASE =
  'flex h-7 w-7 items-center justify-center rounded-md border border-edge/70 bg-transparent text-ink-faint transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent';

interface Seg { order: number; items: Milestone[] }
function buildSegments(subs: Milestone[]): Seg[] {
  const segs: Seg[] = [];
  let i = 0;
  while (i < subs.length) {
    const group = [subs[i]];
    while (i + 1 < subs.length && subs[i + 1].groupOrder === subs[i].groupOrder) {
      i++;
      group.push(subs[i]);
    }
    segs.push({ order: subs[i - group.length + 1]?.groupOrder ?? subs[i].groupOrder, items: group });
    i++;
  }
  return segs;
}

export function markAllDone(m: Milestone, today: string): Milestone {
  if (isGroupMilestone(m)) {
    return { ...m, subMilestones: m.subMilestones!.map((sub) => markAllDone(sub, today)) };
  }
  if (m.status === '不適用') return m;
  return { ...m, status: '已完成', actualDate: m.actualDate ?? today };
}

export default function MilestoneRow({
  milestone,
  collapseSignal,
  parallelRail,
  treeChildInfo,
  onChange,
  onStartDateChange,
  onEndDateChange,
  onAddSubItem,
  onDelete,
  depth = 0,
}: MilestoneRowProps) {
  const isGroup = isGroupMilestone(milestone);
  // 一進專案就把已經全數完成的群組先收起來，減少要往下滑的雜訊；使用者仍可手動展開。
  const [collapsed, setCollapsed] = useState(() => isGroup && isMilestoneDone(milestone));
  const [showDoneSubs, setShowDoneSubs] = useState(false);
  const [checklistOpen, setChecklistOpen] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);

  useEffect(() => {
    if (isGroup && depth === 0 && collapseSignal) {
      setCollapsed(collapseSignal.collapsed);
    }
  }, [isGroup, depth, collapseSignal]);

  const range = getMilestoneDateRange(milestone);
  const todayStatus = getMilestoneTodayStatus(milestone);
  const subList = milestone.subMilestones ?? [];
  const progressPct = isGroup ? computeProgressPercent([milestone]) : 0;

  function updateField(patch: Partial<Milestone>) {
    onChange({ ...milestone, ...patch });
  }

  function handleSubChange(updated: Milestone) {
    onChange({ ...milestone, subMilestones: subList.map((s) => (s.id === updated.id ? updated : s)) });
  }

  // ── Group container (depth 0, isGroup) — 對齊 ProjectList 主控群組卡片 ──
  if (isGroup && depth === 0) {
    const groupDone = isMilestoneDone(milestone);
    const activeSubs = subList.filter((s) => !isMilestoneDone(s));
    const doneSubs = subList.filter((s) => isMilestoneDone(s));
    const hideDoneByDefault = !groupDone && activeSubs.length > 0 && doneSubs.length > 0;
    const displaySubs = hideDoneByDefault && !showDoneSubs ? activeSubs : subList;
    const allSegs = buildSegments(subList);
    const batchNumberByOrder = new Map<number, number>();
    allSegs.forEach((seg, idx) => {
      if (!batchNumberByOrder.has(seg.order)) {
        batchNumberByOrder.set(seg.order, idx + 1);
      }
    });
    const segs = buildSegments(displaySubs);

    const groupAccentBar =
      todayStatus === 'done'
        ? 'border-l-success/65'
        : todayStatus === 'na'
          ? 'border-l-edge'
          : todayStatus === 'overdue'
            ? 'border-l-danger/75'
            : todayStatus === 'current'
              ? 'border-l-warning/80'
              : 'border-l-accent/75';

    return (
      <section className={`rounded-xl overflow-hidden border border-edge border-l-[3px] ${groupAccentBar} bg-panel/50`}>
        {/* Header */}
        <div
          className="flex items-center gap-2.5 px-4 py-2.5 bg-surface/55 hover:bg-surface/80 transition-colors cursor-pointer select-none"
          onClick={() => setCollapsed((v) => !v)}
        >
          <button
            type="button"
            aria-label={collapsed ? `展開 ${milestone.name}` : `收合 ${milestone.name}`}
            className="text-ink-muted hover:text-ink shrink-0"
            onClick={(e) => {
              e.stopPropagation();
              setCollapsed((v) => !v);
            }}
          >
            {collapsed ? <ChevronRight size={15} /> : <ChevronDown size={15} />}
          </button>
          <span className={`text-[11px] px-2 py-0.5 rounded-full border shrink-0 w-14 text-center font-medium ${TODAY_STYLE[todayStatus]}`}>
            {TODAY_LABEL[todayStatus]}
          </span>
          <input
            className={`flex-1 min-w-0 font-semibold bg-transparent outline-none text-sm cursor-text ${
              groupDone ? 'text-ink-muted' : 'text-ink'
            }`}
            value={milestone.name}
            onClick={(e) => e.stopPropagation()}
            onChange={(e) => updateField({ name: e.target.value })}
          />
          <div className="flex items-center gap-2.5 shrink-0" onClick={(e) => e.stopPropagation()}>
            <span className="hidden sm:inline text-xs font-mono text-ink-faint tabular-nums">
              {range.start ?? '—'} ~ {range.end ?? '—'}
            </span>
            {subList.length > 0 && (
              <div className="flex items-center gap-1.5">
                <div className="w-16 h-1.5 bg-panel rounded-full overflow-hidden">
                  <div
                    className={`h-full rounded-full transition-all ${groupDone ? 'bg-success' : todayStatus === 'overdue' ? 'bg-warning' : 'bg-info'}`}
                    style={{ width: `${progressPct}%` }}
                  />
                </div>
                <span className="text-xs font-mono text-ink-muted tabular-nums w-8 text-right">{progressPct}%</span>
              </div>
            )}
            {!groupDone && (
              <button
                type="button"
                onClick={() => onChange(markAllDone(milestone, localTodayIso()))}
                className="h-7 px-2.5 rounded-md border border-success/40 bg-success/10 text-xs font-medium text-success hover:bg-success/20 whitespace-nowrap transition-colors"
              >
                全數完成
              </button>
            )}
            <button
              type="button"
              title="新增子項目"
              aria-label={`新增子項目到 ${milestone.name}`}
              onClick={() => {
                setCollapsed(false);
                onAddSubItem(milestone.id);
              }}
              className={`${TOOL_BUTTON_BASE} bg-panel/50 text-ink-muted hover:border-accent/45 hover:text-accent`}
            >
              <Plus size={13} />
            </button>
            <button
              type="button"
              aria-label={`刪除群組 ${milestone.name}`}
              onClick={() => setConfirmDelete((v) => !v)}
              className={`${TOOL_BUTTON_BASE} bg-panel/50 text-ink-muted hover:border-danger/45 hover:text-danger`}
            >
              <Trash2 size={13} />
            </button>
          </div>
        </div>

        {confirmDelete && (
          <div className="flex items-center justify-between gap-2 bg-danger/10 border-t border-danger/30 px-4 py-1.5 text-xs">
            <span className="text-danger">確認刪除此階段群組與底下 {subList.length} 個子項目？（後續排程將自動重算）</span>
            <div className="flex items-center gap-2 shrink-0">
              <button type="button" onClick={() => onDelete(milestone.id)} className="text-danger font-medium hover:underline">
                確認刪除
              </button>
              <button type="button" onClick={() => setConfirmDelete(false)} className="text-ink-faint hover:text-ink-subtle">
                取消
              </button>
            </div>
          </div>
        )}

        {/* Body：固定欄寬對齊表 */}
        {!collapsed && (
          <div className="overflow-x-auto border-t border-edge/60">
            <div className="min-w-[50rem]">
              {/* 精簡表頭 */}
              <div
                className={`${MILESTONE_GRID} bg-surface/40 border-b border-edge/70 px-4 py-1.5 text-[11px] font-medium text-ink-faint select-none`}
              >
                <span className="text-center">序</span>
                <span aria-hidden="true" />
                <span className="text-center">狀態</span>
                <span>項目名稱</span>
                <span className="text-center">預計期間</span>
                <span className="text-center">檢核</span>
                <span className="text-right">操作</span>
              </div>

              <div className="bg-panel/35 divide-y divide-edge/75">
                {segs.map((seg, segIdx) => {
                  const isParallel = seg.items.length > 1;
                  const batchNumber = batchNumberByOrder.get(seg.order) ?? segIdx + 1;
                  return (
                    <div
                      key={`pg-${seg.order}-${segIdx}`}
                      className={`divide-y divide-edge/35 ${isParallel ? 'bg-surface/15' : ''}`}
                    >
                      {seg.items.map((sub, itemIdx) => (
                        <MilestoneRow
                          key={sub.id}
                          milestone={sub}
                          depth={1}
                          parallelRail={{
                            batchNumber,
                            isParallel,
                            isFirst: itemIdx === 0,
                            isLast: itemIdx === seg.items.length - 1,
                            batchSize: seg.items.length,
                          }}
                          onChange={handleSubChange}
                          onStartDateChange={onStartDateChange}
                          onEndDateChange={onEndDateChange}
                          onAddSubItem={onAddSubItem}
                          onDelete={onDelete}
                        />
                      ))}
                    </div>
                  );
                })}

                {hideDoneByDefault && (
                  <button
                    type="button"
                    onClick={() => setShowDoneSubs((v) => !v)}
                    className="w-full flex items-center gap-1.5 px-4 py-2 text-xs text-ink-muted hover:text-ink hover:bg-surface/35 transition-colors"
                  >
                    {showDoneSubs ? <ChevronDown size={13} aria-hidden="true" /> : <ChevronRight size={13} aria-hidden="true" />}
                    {showDoneSubs ? `隱藏 ${doneSubs.length} 項已完成項目` : `顯示 ${doneSubs.length} 項已完成項目`}
                  </button>
                )}
              </div>
            </div>
          </div>
        )}
      </section>
    );
  }

  // ── Sub-group parent row (depth >= 1, isGroup) — 比照待辦子項目的 [v] ＋ 子項 x/y ＋ └ 樹狀展開 ──
  if (isGroup && depth >= 1) {
    const parentDone = isMilestoneDone(milestone);
    const allChildLeaves = flattenLeaves(subList);
    const doneChildLeaves = allChildLeaves.filter(isMilestoneDone).length;
    const totalChildLeaves = allChildLeaves.length;

    return (
      <div>
        <div className={`${MILESTONE_GRID} px-4 py-2 bg-surface/65 hover:bg-surface/85 transition-colors`}>
          {/* Col 0: 步驟序號＋左側並行括號軌 */}
          <div
            className="relative self-stretch -my-2 flex items-center justify-center select-none"
            title={
              parallelRail?.isParallel
                ? `第 ${parallelRail.batchNumber} 批並行（共 ${parallelRail.batchSize} 項同時啟動）`
                : parallelRail
                  ? `第 ${parallelRail.batchNumber} 步`
                  : undefined
            }
          >
            {parallelRail?.isParallel ? (
              <>
                <span
                  aria-hidden="true"
                  className={`absolute left-1 w-[2px] bg-accent/65 ${
                    parallelRail.isFirst
                      ? 'top-2 bottom-0'
                      : parallelRail.isLast && collapsed
                        ? 'top-0 bottom-2'
                        : 'inset-y-0'
                  }`}
                />
                {parallelRail.isFirst && (
                  <span aria-hidden="true" className="absolute left-1 top-2 h-[2px] w-1.5 bg-accent/65" />
                )}
                {parallelRail.isLast && collapsed && (
                  <span aria-hidden="true" className="absolute left-1 bottom-2 h-[2px] w-1.5 bg-accent/65" />
                )}
                {parallelRail.isFirst ? (
                  <span className="ml-2 rounded bg-accent/15 px-1.5 py-0.5 font-mono text-[10px] font-semibold leading-none text-accent tabular-nums">
                    {parallelRail.batchNumber}
                  </span>
                ) : (
                  <span className="ml-2 h-1 w-1 rounded-full bg-accent/45" aria-hidden="true" />
                )}
              </>
            ) : (
              <span className="font-mono text-[11px] text-ink-faint tabular-nums">
                {parallelRail?.batchNumber ?? ''}
              </span>
            )}
          </div>

          {/* Col 1: 展開箭頭槽（比照 CompactTaskRow） */}
          <div className="flex items-center justify-center">
            <button
              type="button"
              aria-label={collapsed ? `展開子項目 ${milestone.name}` : `收合子項目 ${milestone.name}`}
              title={collapsed ? '展開子項目' : '收合子項目'}
              onClick={() => setCollapsed((v) => !v)}
              className="flex h-5 w-5 items-center justify-center rounded border border-accent/60 bg-accent/15 text-accent hover:bg-accent/25 transition-colors"
            >
              {collapsed ? <ChevronRight size={13} /> : <ChevronDown size={13} />}
            </button>
          </div>

          {/* Col 2: 自動彙整狀態燈 */}
          <div>
            <span
              className={`flex h-6 w-full items-center justify-center rounded-md border text-xs font-medium ${TODAY_STYLE[todayStatus]}`}
            >
              {TODAY_LABEL[todayStatus]}
            </span>
          </div>

          {/* Col 3: 父步驟名稱 ＋ 「子項 x/y」膠囊 */}
          <div className="min-w-0 flex items-center gap-1.5">
            <input
              className={`flex-1 min-w-0 bg-transparent outline-none text-[13px] font-semibold ${
                parentDone ? 'line-through text-ink-muted/75' : 'text-ink'
              }`}
              value={milestone.name}
              title={milestone.name}
              onChange={(e) => updateField({ name: e.target.value })}
            />
            <span
              className="shrink-0 rounded-full bg-accent/15 border border-accent/35 px-2 py-0.5 font-mono text-[10px] font-medium text-accent tabular-nums"
              title={`共 ${totalChildLeaves} 項子項目，已完成 ${doneChildLeaves} 項`}
            >
              子項 {doneChildLeaves}/{totalChildLeaves}
            </span>
          </div>

          {/* Col 4: 自動彙整日期區間 */}
          <div className="text-center font-mono text-xs text-ink-muted tabular-nums">
            {range.start && range.end ? `${range.start} ~ ${range.end}` : '—'}
          </div>

          {/* Col 5: 一鍵全完成或完成進度 */}
          <div className="flex justify-center">
            {parentDone ? (
              <span className="font-mono text-[11px] font-medium text-success tabular-nums">{progressPct}%</span>
            ) : (
              <button
                type="button"
                onClick={() => onChange(markAllDone(milestone, localTodayIso()))}
                className="h-7 w-full rounded-md border border-success/40 bg-success/10 text-[11px] font-medium text-success hover:bg-success/20 transition-colors"
              >
                全完成
              </button>
            )}
          </div>

          {/* Col 6: 新增子項目 ＋ 刪除 */}
          <div className="flex items-center justify-end gap-1">
            <button
              type="button"
              onClick={() => {
                setCollapsed(false);
                onAddSubItem(milestone.id);
              }}
              title="新增子項目"
              aria-label={`新增子項目到 ${milestone.name}`}
              className={`${TOOL_BUTTON_BASE} hover:border-accent/45 hover:text-accent`}
            >
              <CornerDownRight size={13} />
            </button>
            <button
              type="button"
              aria-label={`刪除項目 ${milestone.name}`}
              title="刪除項目"
              onClick={() => setConfirmDelete((v) => !v)}
              className={`${TOOL_BUTTON_BASE} hover:border-danger/45 hover:text-danger`}
            >
              <Trash2 size={13} />
            </button>
          </div>
        </div>

        {confirmDelete && (
          <div className="flex items-center justify-between gap-2 bg-danger/10 border-t border-danger/30 px-4 py-1.5 text-xs">
            <span className="text-danger">確認刪除「{milestone.name}」及底下 {subList.length} 項子項目？</span>
            <div className="flex items-center gap-2 shrink-0">
              <button type="button" onClick={() => onDelete(milestone.id)} className="text-danger font-medium hover:underline">
                確認刪除
              </button>
              <button type="button" onClick={() => setConfirmDelete(false)} className="text-ink-faint hover:text-ink-subtle">
                取消
              </button>
            </div>
          </div>
        )}

        {/* 展開的子項目列（內凹深底＋左側 ├/└ 樹狀連線，對齊待辦子項目） */}
        {!collapsed && subList.length > 0 && (
          <div className="divide-y divide-edge/50 border-t border-edge/70 bg-canvas/85">
            {subList.map((child, childIdx) => (
              <MilestoneRow
                key={child.id}
                milestone={child}
                depth={depth + 1}
                treeChildInfo={{
                  isLastChild: childIdx === subList.length - 1,
                  parentParallelRail: parallelRail,
                }}
                onChange={handleSubChange}
                onStartDateChange={onStartDateChange}
                onEndDateChange={onEndDateChange}
                onAddSubItem={onAddSubItem}
                onDelete={onDelete}
              />
            ))}
          </div>
        )}
      </div>
    );
  }

  // ── Leaf row (depth > 0 inside container, or standalone depth-0 leaf) ──
  const isStandalone = depth === 0;
  const isTreeChild = depth >= 2;
  const currentStatus = milestone.status ?? '待辦';
  const done = currentStatus === '已完成' || currentStatus === '不適用';
  const isOverdue = !done && !!milestone.plannedDate && milestone.plannedDate < localTodayIso();
  const checklist = milestone.checklistItems ?? [];
  const checklistDone = checklist.filter((c) => c.done).length;

  function handleToggleChecklist() {
    if (!checklistOpen && checklist.length === 0) {
      onChange({ ...milestone, checklistItems: [{ id: newId(), label: '', done: false }] });
    }
    setChecklistOpen((v) => !v);
  }

  const rowContent = (
    <div
      className={`${isStandalone ? MILESTONE_STANDALONE_GRID : MILESTONE_GRID} px-4 ${
        isTreeChild ? 'py-1.5 hover:bg-surface/45' : 'py-2'
      } transition-colors ${
        isStandalone || isTreeChild ? '' : 'hover:bg-surface/40'
      }`}
    >
      {/* Col 0 (非獨立葉節點): 步驟序號＋左側並行括號色條（樹狀子項則維持外層並行延伸線） */}
      {!isStandalone && (
        isTreeChild ? (
          <div className="relative self-stretch -my-1.5" aria-hidden="true">
            {treeChildInfo?.parentParallelRail?.isParallel && (
              <>
                <span
                  className={`absolute left-1 w-[2px] bg-accent/65 ${
                    treeChildInfo.parentParallelRail.isLast && treeChildInfo.isLastChild
                      ? 'top-0 bottom-2'
                      : 'inset-y-0'
                  }`}
                />
                {treeChildInfo.parentParallelRail.isLast && treeChildInfo.isLastChild && (
                  <span className="absolute left-1 bottom-2 h-[2px] w-1.5 bg-accent/65" />
                )}
              </>
            )}
          </div>
        ) : (
          <div
            className="relative self-stretch -my-2 flex items-center justify-center select-none"
            title={
              parallelRail?.isParallel
                ? `第 ${parallelRail.batchNumber} 批並行（共 ${parallelRail.batchSize} 項同時啟動）`
                : parallelRail
                  ? `第 ${parallelRail.batchNumber} 步`
                  : undefined
            }
          >
            {parallelRail?.isParallel ? (
              <>
                {/* 垂直主線（跨列連續，首列起於上緣內縮、末列止於下緣內縮） */}
                <span
                  aria-hidden="true"
                  className={`absolute left-1 w-[2px] bg-accent/65 ${
                    parallelRail.isFirst
                      ? 'top-2 bottom-0'
                      : parallelRail.isLast
                        ? 'top-0 bottom-2'
                        : 'inset-y-0'
                  }`}
                />
                {/* 首列與末列橫向折角，構成俐落括號 */}
                {parallelRail.isFirst && (
                  <span aria-hidden="true" className="absolute left-1 top-2 h-[2px] w-1.5 bg-accent/65" />
                )}
                {parallelRail.isLast && (
                  <span aria-hidden="true" className="absolute left-1 bottom-2 h-[2px] w-1.5 bg-accent/65" />
                )}
                {parallelRail.isFirst ? (
                  <span className="ml-2 rounded bg-accent/15 px-1.5 py-0.5 font-mono text-[10px] font-semibold leading-none text-accent tabular-nums">
                    {parallelRail.batchNumber}
                  </span>
                ) : (
                  <span className="ml-2 h-1 w-1 rounded-full bg-accent/45" aria-hidden="true" />
                )}
              </>
            ) : (
              <span className="font-mono text-[11px] text-ink-faint tabular-nums">
                {parallelRail?.batchNumber ?? ''}
              </span>
            )}
          </div>
        )
      )}

      {/* Col 1 (非獨立葉節點): 樹狀連線槽（子項目顯示 ├ / └，一般步驟留白對齊） */}
      {!isStandalone && (
        isTreeChild ? (
          <div className="relative flex h-full items-center justify-center self-stretch -my-1.5" aria-hidden="true">
            <span
              className={`w-0.5 bg-accent/65 ${treeChildInfo?.isLastChild ? 'h-1/2 self-start' : 'h-full'}`}
            />
            <span className="absolute left-1/2 top-1/2 h-0.5 w-2.5 bg-accent/65" />
          </div>
        ) : (
          <span aria-hidden="true" />
        )
      )}

      {/* Col 2: 狀態 */}
      <div>
        <select
          aria-label={`${milestone.name} 狀態`}
          className={`${isTreeChild ? 'h-5 text-[11px]' : 'h-6 text-xs'} w-full rounded-md border px-1 text-center font-medium outline-none cursor-pointer ${
            LEAF_STATUS_STYLE[currentStatus] ?? LEAF_STATUS_STYLE['待辦']
          }`}
          value={currentStatus}
          onChange={(e) => {
            const nextStatus = e.target.value as Milestone['status'];
            updateField({
              status: nextStatus,
              actualDate: nextStatus === '已完成' ? (milestone.actualDate ?? localTodayIso()) : undefined,
            });
          }}
        >
          <option value="待辦" className="bg-panel text-ink">待辦</option>
          <option value="進行中" className="bg-panel text-ink">進行中</option>
          <option value="已完成" className="bg-panel text-ink">已完成</option>
          <option value="不適用" className="bg-panel text-ink">不適用</option>
        </select>
      </div>

      {/* Col 3: 項目名稱 ＋ 逾期徽章（子項目附帶主題色小圓點） */}
      <div className={`min-w-0 flex items-center gap-1.5 ${isTreeChild ? 'pl-1' : ''}`}>
        {isTreeChild && <span className="h-1.5 w-1.5 rounded-full bg-accent shrink-0" aria-hidden="true" />}
        <input
          className={`flex-1 min-w-0 bg-transparent outline-none ${
            isStandalone ? 'text-sm font-medium' : isTreeChild ? 'text-xs font-medium' : 'text-[13px]'
          } ${
            done ? 'line-through text-ink-muted/75' : isTreeChild ? 'text-ink-subtle' : 'text-ink'
          }`}
          value={milestone.name}
          title={milestone.name}
          onChange={(e) => updateField({ name: e.target.value })}
        />
        {isOverdue && (
          <span className="shrink-0 whitespace-nowrap rounded border border-danger/35 bg-danger/10 px-1.5 py-0.5 text-[10px] font-medium text-danger">
            逾期
          </span>
        )}
      </div>

      {/* Col 3: 預計期間 */}
      <div
        className={`flex items-center justify-center gap-1 text-xs text-ink-faint font-mono transition-opacity ${
          done ? 'opacity-55 hover:opacity-100 focus-within:opacity-100' : ''
        }`}
      >
        <input
          type="date"
          aria-label={`${milestone.name} 開始日`}
          title="開始日期"
          className="h-7 w-[7.75rem] bg-surface/80 border border-edge/70 rounded-md px-1.5 text-xs outline-none focus:border-accent"
          value={milestone.plannedStartDate ?? ''}
          onChange={(e) => onStartDateChange(milestone.id, e.target.value)}
        />
        <span className="text-ink-faint/60">~</span>
        <input
          type="date"
          aria-label={`${milestone.name} 結束日`}
          title="結束日期（改動會反推工期，後續項目跟著順推）"
          className={`h-7 w-[7.75rem] bg-surface/80 border rounded-md px-1.5 text-xs outline-none focus:border-accent ${
            isOverdue ? 'border-danger/45 text-danger' : 'border-edge/70'
          }`}
          value={milestone.plannedDate ?? ''}
          onChange={(e) => onEndDateChange(milestone.id, e.target.value)}
        />
      </div>

      {/* Col 4: 檢核清單 */}
      <div className="flex justify-center">
        <button
          type="button"
          onClick={handleToggleChecklist}
          title={checklist.length > 0 ? `檢核清單 (${checklistDone}/${checklist.length})` : '新增檢核清單'}
          aria-label={`檢核清單 ${milestone.name}`}
          className={`flex h-7 w-full items-center justify-center gap-1 rounded-md border px-1.5 text-[11px] font-sans transition-colors ${
            checklistOpen || checklist.length > 0
              ? 'border-accent/40 bg-accent/10 text-accent'
              : 'border-edge/70 bg-transparent text-ink-faint hover:border-accent/40 hover:text-ink-muted'
          }`}
        >
          <CheckSquare size={12} />
          {checklist.length > 0 && <span className="tabular-nums">{checklistDone}/{checklist.length}</span>}
        </button>
      </div>

      {/* Col 6: 操作（頂層與第 1 層步驟支援新增子項目；所有層級皆可刪除） */}
      <div className="flex items-center justify-end gap-1">
        {!isTreeChild && (
          <button
            type="button"
            onClick={() => onAddSubItem(milestone.id)}
            title="新增子項目"
            aria-label={`新增子項目到 ${milestone.name}`}
            className={`${TOOL_BUTTON_BASE} hover:border-accent/45 hover:text-accent`}
          >
            {isStandalone ? <Plus size={13} /> : <CornerDownRight size={13} />}
          </button>
        )}
        <button
          type="button"
          aria-label={`刪除項目 ${milestone.name}`}
          title="刪除項目"
          onClick={() => setConfirmDelete((v) => !v)}
          className={`${isTreeChild ? 'flex h-6 w-6 items-center justify-center rounded-md border border-edge/70 bg-transparent text-ink-faint transition-colors' : TOOL_BUTTON_BASE} hover:border-danger/45 hover:text-danger`}
        >
          <Trash2 size={isTreeChild ? 12 : 13} />
        </button>
      </div>
    </div>
  );

  return (
    <div className={isStandalone ? 'rounded-xl border border-edge bg-panel/50 overflow-hidden' : ''}>
      {isStandalone ? (
        <div className="overflow-x-auto">
          <div className="min-w-[44rem]">{rowContent}</div>
        </div>
      ) : (
        rowContent
      )}

      {confirmDelete && (
        <div className="flex items-center justify-between gap-2 bg-danger/10 border-t border-danger/30 px-4 py-1.5 text-xs">
          <span className="text-danger">確認刪除「{milestone.name}」？（後續排程將自動重算）</span>
          <div className="flex items-center gap-2 shrink-0">
            <button type="button" onClick={() => onDelete(milestone.id)} className="text-danger font-medium hover:underline">
              確認刪除
            </button>
            <button type="button" onClick={() => setConfirmDelete(false)} className="text-ink-faint hover:text-ink-subtle">
              取消
            </button>
          </div>
        </div>
      )}

      {checklistOpen && (
        <div className="border-t border-edge/50 bg-surface/35 pl-10 pr-4 py-2 space-y-1.5">
          {checklist.map((item) => (
            <div key={item.id} className="flex items-center gap-2 text-xs text-ink-muted">
              <input
                type="checkbox"
                checked={item.done}
                onChange={() =>
                  onChange({
                    ...milestone,
                    checklistItems: checklist.map((c) => (c.id === item.id ? { ...c, done: !c.done } : c)),
                  })
                }
              />
              <input
                className={`flex-1 bg-surface/60 rounded px-2 py-1 outline-none ${item.done ? 'line-through text-ink-faint' : ''}`}
                value={item.label}
                onChange={(e) =>
                  onChange({
                    ...milestone,
                    checklistItems: checklist.map((c) => (c.id === item.id ? { ...c, label: e.target.value } : c)),
                  })
                }
                placeholder="檢核項目..."
              />
              <button
                type="button"
                aria-label="移除檢核項目"
                onClick={() =>
                  onChange({
                    ...milestone,
                    checklistItems: checklist.filter((c) => c.id !== item.id),
                  })
                }
                className="text-ink-faint hover:text-danger"
              >
                <X size={13} />
              </button>
            </div>
          ))}
          <button
            type="button"
            onClick={() =>
              onChange({ ...milestone, checklistItems: [...checklist, { id: newId(), label: '', done: false }] })
            }
            className="text-xs text-ink-faint hover:text-accent/80 flex items-center gap-1 pt-0.5"
          >
            <Plus size={11} /> 新增檢核項目
          </button>
        </div>
      )}
    </div>
  );
}
