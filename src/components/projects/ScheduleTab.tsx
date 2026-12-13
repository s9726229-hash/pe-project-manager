import { useState } from 'react';
import { ChevronsDownUp, ChevronsUpDown, FolderPlus, Plus } from 'lucide-react';
import type { Milestone } from '../../types';
import { localTodayIso } from '../../services/dateUtils';
import {
  makeNewGroupMilestone,
  makeNewLeafMilestone,
  rescheduleAfterEndDateEdit,
  rescheduleFromStart,
  updateLeafStartDate
} from '../../services/scheduling';
import {
  addSubMilestone,
  findMilestoneById,
  flattenLeaves,
  isGroupMilestone,
  isMilestoneDone,
  nextGroupOrder,
  removeMilestoneById,
} from '../../services/milestoneUtils';
import MilestoneRow from './MilestoneRow';

type ScheduleFilter = 'all' | 'open' | 'overdue';

interface ScheduleTabProps {
  milestones: Milestone[];
  projectStartDate: string;
  onChange: (milestones: Milestone[]) => void;
}

export default function ScheduleTab({ milestones, projectStartDate, onChange }: ScheduleTabProps) {
  const [collapseSignal, setCollapseSignal] = useState<{ collapsed: boolean; seq: number } | undefined>(undefined);
  const [allCollapsed, setAllCollapsed] = useState(false);
  const [filterMode, setFilterMode] = useState<ScheduleFilter>('all');

  const today = localTodayIso();
  const hasGroups = milestones.some(isGroupMilestone);
  const leaves = flattenLeaves(milestones);
  const naCount = leaves.filter((l) => l.status === '不適用').length;
  const overdueStageCount = milestones.filter((m) =>
    flattenLeaves([m]).some((leaf) => !isMilestoneDone(leaf) && !!leaf.plannedDate && leaf.plannedDate < today)
  ).length;

  const visibleMilestones = milestones.filter((m) => {
    if (filterMode === 'all') return true;
    if (filterMode === 'open') return !isMilestoneDone(m);
    return flattenLeaves([m]).some(
      (leaf) => !isMilestoneDone(leaf) && !!leaf.plannedDate && leaf.plannedDate < today
    );
  });

  function updateMilestone(updated: Milestone) {
    onChange(milestones.map((m) => (m.id === updated.id ? updated : m)));
  }

  // 改開始時間：同步重算該節點工期（或順推其結束日），避免後續重算蓋掉調整。
  function handleStartDateChange(leafId: string, newValue: string) {
    onChange(updateLeafStartDate(milestones, leafId, newValue));
  }

  // 改結束時間：反推工期，從專案啟動日整條重新排程，後面所有項目跟著順延/提前。
  function handleEndDateChange(leafId: string, newValue: string) {
    onChange(rescheduleAfterEndDateEdit(milestones, leafId, newValue, projectStartDate));
  }

  function handleAddSubItem(parentId: string) {
    const parent = findMilestoneById(milestones, parentId);
    const existingSubs = parent?.subMilestones ?? [];
    const order = nextGroupOrder(existingSubs);
    const child = makeNewLeafMilestone('新子項目', order);
    if (existingSubs.length === 0 && parent?.durationDays !== undefined) {
      child.durationDays = parent.durationDays;
    }
    const updated = addSubMilestone(milestones, parentId, child);
    onChange(rescheduleFromStart(updated, projectStartDate));
  }

  function handleDelete(id: string) {
    onChange(rescheduleFromStart(removeMilestoneById(milestones, id), projectStartDate));
  }

  function handleAddTopLevelLeaf() {
    const updated = [...milestones, makeNewLeafMilestone('新項目', nextGroupOrder(milestones))];
    onChange(rescheduleFromStart(updated, projectStartDate));
  }

  function handleAddTopLevelGroup() {
    const updated = [...milestones, makeNewGroupMilestone('新群組', nextGroupOrder(milestones))];
    onChange(rescheduleFromStart(updated, projectStartDate));
  }

  function handleToggleAllGroups() {
    const nextCollapsed = !allCollapsed;
    setAllCollapsed(nextCollapsed);
    setCollapseSignal((prev) => ({ collapsed: nextCollapsed, seq: (prev?.seq ?? 0) + 1 }));
  }

  return (
    <div className="space-y-3">
      {/* 頂部統一工具列：新增項目／群組上移，與展開收合整合 */}
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <div className="flex items-center gap-2 flex-wrap">
          <button
            type="button"
            onClick={handleAddTopLevelLeaf}
            className="inline-flex items-center gap-1 rounded-lg border border-edge bg-surface/70 px-2.5 py-1.5 text-xs font-medium text-ink-subtle hover:border-accent/50 hover:text-accent transition-colors"
          >
            <Plus size={13} aria-hidden="true" /> 新增項目
          </button>
          <button
            type="button"
            onClick={handleAddTopLevelGroup}
            className="inline-flex items-center gap-1 rounded-lg border border-edge bg-surface/70 px-2.5 py-1.5 text-xs font-medium text-ink-subtle hover:border-accent/50 hover:text-accent transition-colors"
          >
            <FolderPlus size={13} aria-hidden="true" /> 新增群組
          </button>
          {naCount > 0 && (
            <span className="text-xs text-ink-faint pl-1">不適用 {naCount} 項</span>
          )}
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          {milestones.length > 0 && (
            <div
              className="inline-flex items-center rounded-lg border border-edge bg-surface/60 p-0.5 text-xs"
              role="group"
              aria-label="排程階段篩選"
            >
              {(
                [
                  ['all', '全部階段'],
                  ['open', '僅未完成'],
                  ['overdue', overdueStageCount > 0 ? `僅逾期 (${overdueStageCount})` : '僅逾期'],
                ] as const
              ).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  aria-pressed={filterMode === id}
                  onClick={() => setFilterMode(id)}
                  className={`rounded-md px-2 py-1 transition-colors ${
                    filterMode === id
                      ? id === 'overdue'
                        ? 'bg-danger/15 text-danger font-medium'
                        : 'bg-panel text-ink font-medium shadow-xs'
                      : 'text-ink-muted hover:text-ink'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          )}

          {hasGroups && (
            <button
              type="button"
              onClick={handleToggleAllGroups}
              className="inline-flex items-center gap-1 rounded-lg border border-edge bg-surface/60 px-2.5 py-1.5 text-xs text-ink-muted hover:text-ink hover:bg-surface transition-colors"
            >
              {allCollapsed ? (
                <>
                  <ChevronsUpDown size={13} aria-hidden="true" /> 全部展開
                </>
              ) : (
                <>
                  <ChevronsDownUp size={13} aria-hidden="true" /> 全部收合
                </>
              )}
            </button>
          )}
        </div>
      </div>

      {milestones.length === 0 ? (
        <div className="rounded-xl border border-edge/70 bg-panel/40 px-4 py-8 text-center text-sm text-ink-faint">
          此專案尚未設定排程里程碑，可點擊上方「新增項目」或「新增群組」建立。
        </div>
      ) : visibleMilestones.length === 0 ? (
        <div className="rounded-xl border border-edge/70 bg-panel/40 px-4 py-8 text-center text-xs text-ink-faint">
          {filterMode === 'overdue' ? '目前沒有逾期的排程階段。' : '所有排程階段皆已完成。'}
        </div>
      ) : (
        <div className="space-y-3">
          {visibleMilestones.map((m) => (
            <MilestoneRow
              key={m.id}
              milestone={m}
              collapseSignal={collapseSignal}
              onChange={updateMilestone}
              onStartDateChange={handleStartDateChange}
              onEndDateChange={handleEndDateChange}
              onAddSubItem={handleAddSubItem}
              onDelete={handleDelete}
            />
          ))}
        </div>
      )}
    </div>
  );
}
