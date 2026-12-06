import { useState } from 'react';
import { Plus } from 'lucide-react';
import type { Milestone } from '../../types';
import {
  makeNewGroupMilestone,
  makeNewLeafMilestone,
  rescheduleAfterEndDateEdit,
  rescheduleFromStart,
  updateLeafStartDate
} from '../../services/scheduling';
import { addSubMilestone, findMilestoneById, nextGroupOrder, removeMilestoneById } from '../../services/milestoneUtils';
import MilestoneRow from './MilestoneRow';
import GanttView from './GanttView';

interface ScheduleTabProps {
  milestones: Milestone[];
  projectStartDate: string;
  onChange: (milestones: Milestone[]) => void;
}

export default function ScheduleTab({ milestones, projectStartDate, onChange }: ScheduleTabProps) {
  const [mode, setMode] = useState<'table' | 'gantt'>('table');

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

  return (
    <div>
      <div className="flex items-center gap-2 mb-4">
        <button
          onClick={() => setMode('table')}
          className={`text-xs px-3 py-1.5 rounded-lg border ${mode === 'table' ? 'border-accent text-accent' : 'border-edge text-ink-muted'}`}
        >
          表格
        </button>
        <button
          onClick={() => setMode('gantt')}
          className={`text-xs px-3 py-1.5 rounded-lg border ${mode === 'gantt' ? 'border-accent text-accent' : 'border-edge text-ink-muted'}`}
        >
          甘特圖
        </button>
      </div>

      {mode === 'table' && (
        <div>
          <div className="space-y-2 mb-3">
            {milestones.map((m) => (
              <MilestoneRow
                key={m.id}
                milestone={m}
                onChange={updateMilestone}
                onStartDateChange={handleStartDateChange}
                onEndDateChange={handleEndDateChange}
                onAddSubItem={handleAddSubItem}
                onDelete={handleDelete}
              />
            ))}
          </div>
          <div className="flex items-center gap-4">
            <button onClick={handleAddTopLevelLeaf} className="text-sm text-accent hover:text-accent/80 flex items-center gap-1">
              <Plus size={14} /> 新增項目
            </button>
            <button onClick={handleAddTopLevelGroup} className="text-sm text-accent hover:text-accent/80 flex items-center gap-1">
              <Plus size={14} /> 新增群組
            </button>
          </div>
        </div>
      )}

      {mode === 'gantt' && <GanttView milestones={milestones} />}
    </div>
  );
}
