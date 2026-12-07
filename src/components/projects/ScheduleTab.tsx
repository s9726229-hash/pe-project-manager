import { useState } from 'react';
import { ChevronsDownUp, ChevronsUpDown, Plus } from 'lucide-react';
import type { Milestone } from '../../types';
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
import { localTodayIso } from '../../services/dateUtils';
import MilestoneRow from './MilestoneRow';

interface ScheduleTabProps {
  milestones: Milestone[];
  projectStartDate: string;
  onChange: (milestones: Milestone[]) => void;
}

export default function ScheduleTab({ milestones, projectStartDate, onChange }: ScheduleTabProps) {
  const [collapseSignal, setCollapseSignal] = useState<{ collapsed: boolean; seq: number } | undefined>(undefined);
  const [allCollapsed, setAllCollapsed] = useState(false);

  const hasGroups = milestones.some(isGroupMilestone);
  const leaves = flattenLeaves(milestones);
  const naCount = leaves.filter((l) => l.status === '不適用').length;
  const applicableLeaves = leaves.filter((l) => l.status !== '不適用');
  const doneCount = applicableLeaves.filter((l) => l.status === '已完成').length;
  const today = localTodayIso();
  const overdueCount = applicableLeaves.filter(
    (l) => !isMilestoneDone(l) && !!l.plannedDate && l.plannedDate < today
  ).length;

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
    const order = nextGroupOrder(parent?.subMilestones ?? []);
    const updated = addSubMilestone(milestones, parentId, makeNewLeafMilestone('新子項目', order));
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
    <div>
      {milestones.length > 0 && (
        <div className="flex items-center justify-between gap-3 mb-3 flex-wrap text-xs text-ink-faint">
          <div className="flex items-center gap-2.5 flex-wrap">
            <span>
              已完成 <span className="font-mono text-ink-subtle">{doneCount}/{applicableLeaves.length}</span> 項
            </span>
            {naCount > 0 && <span>· 不適用 {naCount} 項</span>}
            {overdueCount > 0 && (
              <span className="rounded border border-danger/30 bg-danger/10 px-1.5 py-0.5 text-[11px] font-medium text-danger">
                逾期 {overdueCount} 項
              </span>
            )}
          </div>
          {hasGroups && (
            <button
              type="button"
              onClick={handleToggleAllGroups}
              className="flex items-center gap-1 rounded-md border border-edge bg-surface/60 px-2.5 py-1 text-xs text-ink-muted hover:text-ink hover:bg-surface transition-colors"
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
      )}

      <div className="space-y-3 mb-4">
        {milestones.map((m) => (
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

      <div className="flex items-center gap-4">
        <button type="button" onClick={handleAddTopLevelLeaf} className="text-sm text-accent hover:text-accent/80 flex items-center gap-1">
          <Plus size={14} /> 新增項目
        </button>
        <button type="button" onClick={handleAddTopLevelGroup} className="text-sm text-accent hover:text-accent/80 flex items-center gap-1">
          <Plus size={14} /> 新增群組
        </button>
      </div>
    </div>
  );
}
