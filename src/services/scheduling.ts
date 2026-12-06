import type { ChecklistItem, Milestone, TemplateStep } from '../types';
import { newId } from './storage';
import { updateMilestoneById } from './milestoneUtils';
import { addCalendarDaysIso, calendarDaysBetweenIso, formatLocalDate, isValidIsoDate } from './dateUtils';

function addCalendarDaysSafe(startIso: string, days: number): string {
  return addCalendarDaysIso(startIso, Math.max(0, days)) ?? startIso;
}

export function toDateOnlyString(d: Date): string {
  return formatLocalDate(d);
}

function toChecklist(labels: string[] | undefined): ChecklistItem[] | undefined {
  if (!labels || labels.length === 0) return undefined;
  return labels.map((label) => ({ id: newId(), label, done: false }));
}

interface ScheduleResult {
  milestones: Milestone[];
  endDate: string;
}

// 依 groupOrder 分組，同組平行、全部完成才進下一組；遞迴處理巢狀子步驟。
function scheduleSteps(steps: TemplateStep[], startIso: string): ScheduleResult {
  const groupOrders = [...new Set(steps.map((s) => s.groupOrder))].sort((a, b) => a - b);
  let cursor = startIso;
  const byId = new Map<string, Milestone>();

  for (const g of groupOrders) {
    const groupSteps = steps.filter((s) => s.groupOrder === g);
    let groupEnd = cursor;

    for (const step of groupSteps) {
      if (step.subSteps && step.subSteps.length > 0) {
        const sub = scheduleSteps(step.subSteps, cursor);
        byId.set(step.id, {
          id: newId(),
          name: step.name,
          groupOrder: step.groupOrder,
          subMilestones: sub.milestones
        });
        if (sub.endDate > groupEnd) groupEnd = sub.endDate;
      } else {
        const duration = step.durationDays ?? 0;
        const end = addCalendarDaysSafe(cursor, duration);
        byId.set(step.id, {
          id: newId(),
          name: step.name,
          groupOrder: step.groupOrder,
          plannedStartDate: cursor,
          plannedDate: end,
          durationDays: duration,
          status: '待辦',
          checklistItems: toChecklist(step.checklistItems)
        });
        if (end > groupEnd) groupEnd = end;
      }
    }
    cursor = groupEnd;
  }

  const milestones = steps.map((s) => byId.get(s.id)!);
  return { milestones, endDate: cursor };
}

// 套用範本：從專案啟動日開始，依範本步驟自動排出整組 Milestone 時程。
export function applyTemplateSteps(steps: TemplateStep[], startDate: string): Milestone[] {
  if (!isValidIsoDate(startDate)) {
    return steps.map((step) =>
      step.subSteps && step.subSteps.length > 0
        ? { id: newId(), name: step.name, groupOrder: step.groupOrder, subMilestones: applyTemplateSteps(step.subSteps, startDate) }
        : { id: newId(), name: step.name, groupOrder: step.groupOrder, durationDays: step.durationDays ?? 0, status: '待辦', checklistItems: toChecklist(step.checklistItems) }
    );
  }
  const { milestones } = scheduleSteps(steps, startDate);
  return milestones;
}

interface MilestoneScheduleResult {
  milestones: Milestone[];
  endDate: string;
}

// 跟 scheduleSteps 邏輯一樣，但輸入輸出都是 Milestone（不是 TemplateStep）——
// 用來在使用者手動調整某個項目的工期後，把後面所有項目的時間重新往下順推。
// 只重算日期，名稱/狀態/負責人/checklist 等其他欄位原封不動保留。
function rescheduleMilestoneList(milestones: Milestone[], startIso: string): MilestoneScheduleResult {
  const groupOrders = [...new Set(milestones.map((m) => m.groupOrder))].sort((a, b) => a - b);
  let cursor = startIso;
  const byId = new Map<string, Milestone>();

  for (const g of groupOrders) {
    const groupMilestones = milestones.filter((m) => m.groupOrder === g);
    let groupEnd = cursor;

    for (const m of groupMilestones) {
      if (m.subMilestones && m.subMilestones.length > 0) {
        const sub = rescheduleMilestoneList(m.subMilestones, cursor);
        byId.set(m.id, { ...m, subMilestones: sub.milestones });
        if (sub.endDate > groupEnd) groupEnd = sub.endDate;
      } else {
        const duration = m.durationDays ?? 0;
        const end = addCalendarDaysSafe(cursor, duration);
        byId.set(m.id, {
          ...m,
          plannedStartDate: cursor,
          plannedDate: end
        });
        if (end > groupEnd) groupEnd = end;
      }
    }
    cursor = groupEnd;
  }

  const result = milestones.map((m) => byId.get(m.id)!);
  return { milestones: result, endDate: cursor };
}

export function rescheduleFromStart(milestones: Milestone[], projectStartDate: string): Milestone[] {
  if (!isValidIsoDate(projectStartDate)) return milestones;
  return rescheduleMilestoneList(milestones, projectStartDate).milestones;
}

// 使用者手動改某個葉節點的結束時間：反推出新工期，存回那個節點，
// 然後從專案啟動日整條重新排程，讓後面所有項目跟著順延/提前。
// 若使用者清空日期（空字串或無效日期），僅清除該節點的 plannedDate 而不重算，避免拋錯崩潰。
export function rescheduleAfterEndDateEdit(
  milestones: Milestone[],
  leafId: string,
  newEndDate: string,
  projectStartDate: string
): Milestone[] {
  if (!isValidIsoDate(newEndDate)) {
    return updateMilestoneById(milestones, leafId, (m) => ({
      ...m,
      plannedDate: undefined
    }));
  }

  const updated = updateMilestoneById(milestones, leafId, (m) => {
    const baseStart = isValidIsoDate(m.plannedStartDate) ? m.plannedStartDate : projectStartDate;
    const duration = calendarDaysBetweenIso(baseStart, newEndDate) ?? (m.durationDays ?? 0);
    return { ...m, plannedDate: newEndDate, durationDays: duration };
  });
  return rescheduleFromStart(updated, projectStartDate);
}

// 使用者手動調整某個葉節點的開始時間：同步更新工期（或往後順推該節點結束日），
// 避免後續重算時把剛調過的開始／工期默默蓋回舊值。
export function updateLeafStartDate(
  milestones: Milestone[],
  leafId: string,
  newStartDate: string
): Milestone[] {
  if (!isValidIsoDate(newStartDate)) {
    return updateMilestoneById(milestones, leafId, (m) => ({
      ...m,
      plannedStartDate: undefined
    }));
  }

  return updateMilestoneById(milestones, leafId, (m) => {
    if (isValidIsoDate(m.plannedDate)) {
      if (newStartDate <= m.plannedDate) {
        const duration = calendarDaysBetweenIso(newStartDate, m.plannedDate) ?? (m.durationDays ?? 0);
        return { ...m, plannedStartDate: newStartDate, durationDays: duration };
      }
      const shiftedEnd = addCalendarDaysSafe(newStartDate, m.durationDays ?? 0);
      return { ...m, plannedStartDate: newStartDate, plannedDate: shiftedEnd };
    }
    return { ...m, plannedStartDate: newStartDate };
  });
}

// 專案套完範本後，臨時新增的葉節點/群組——預設工期 1 天，實際日期由後續 reschedule 算出來。
export function makeNewLeafMilestone(name: string, groupOrder: number): Milestone {
  return { id: newId(), name, groupOrder, durationDays: 1, status: '待辦' };
}

export function makeNewGroupMilestone(name: string, groupOrder: number): Milestone {
  return { id: newId(), name, groupOrder, subMilestones: [makeNewLeafMilestone('新子項目', 1)] };
}
