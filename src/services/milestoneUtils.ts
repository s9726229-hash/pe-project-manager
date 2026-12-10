import type { Milestone, Project } from '../types';
import { formatLocalDate } from './dateUtils';

// 大類（有 subMilestones 的節點）不記錄自己的日期/狀態，一律由子項目推算——
// 這裡集中處理這些「推算」邏輯，其他地方（列表頁、Dashboard、排程進度頁）都共用。

export function isGroupMilestone(m: Milestone): boolean {
  return !!m.subMilestones && m.subMilestones.length > 0;
}

export function flattenLeaves(milestones: Milestone[]): Milestone[] {
  const leaves: Milestone[] = [];
  for (const m of milestones) {
    if (isGroupMilestone(m)) leaves.push(...flattenLeaves(m.subMilestones!));
    else leaves.push(m);
  }
  return leaves;
}

export function isMilestoneDone(m: Milestone): boolean {
  if (isGroupMilestone(m)) return m.subMilestones!.every(isMilestoneDone);
  return m.status === '已完成' || m.status === '不適用';
}

export function isMilestoneNotApplicable(m: Milestone): boolean {
  if (isGroupMilestone(m)) return m.subMilestones!.length > 0 && m.subMilestones!.every(isMilestoneNotApplicable);
  return m.status === '不適用';
}

// 遞迴找出某節點涵蓋的日期範圍（大類沒有自己的日期，從子項目算）。
export function getMilestoneDateRange(m: Milestone): { start?: string; end?: string } {
  if (!isGroupMilestone(m)) {
    return { start: m.plannedStartDate, end: m.plannedDate };
  }
  const ranges = m.subMilestones!.map(getMilestoneDateRange);
  const starts = ranges.map((r) => r.start).filter((d): d is string => !!d);
  const ends = ranges.map((r) => r.end).filter((d): d is string => !!d);
  return {
    start: starts.length ? starts.reduce((a, b) => (a < b ? a : b)) : undefined,
    end: ends.length ? ends.reduce((a, b) => (a > b ? a : b)) : undefined
  };
}

export function computeProgressPercent(milestones: Milestone[]): number {
  const leaves = flattenLeaves(milestones).filter((l) => l.status !== '不適用');
  if (leaves.length === 0) {
    return flattenLeaves(milestones).length > 0 ? 100 : 0;
  }
  const done = leaves.filter((l) => l.status === '已完成').length;
  return Math.round((done / leaves.length) * 100);
}

// 「目前階段」：依 groupOrder 排序後，第一個還沒全部完成的頂層項目（大類或葉節點）。
export function getCurrentStage(milestones: Milestone[]): Milestone | undefined {
  if (milestones.length === 0) return undefined;
  const ordered = [...milestones].sort((a, b) => a.groupOrder - b.groupOrder);
  return ordered.find((m) => !isMilestoneDone(m)) ?? ordered[ordered.length - 1];
}

// 專案列表與詳情用的階段摘要：若後續階段已推進（進行中或有已完成項），
// 顯示最前推進階段並附註前期尚餘幾項未結清，貼近 NPI 實務「先放行、後補報告」情境。
export function getEffectiveStageSummary(milestones: Milestone[]): {
  stage?: Milestone;
  next?: string;
  earlierOpenCount: number;
} {
  if (milestones.length === 0) return { earlierOpenCount: 0 };
  const ordered = [...milestones].sort((a, b) => a.groupOrder - b.groupOrder);
  const firstIncompleteIdx = ordered.findIndex((m) => !isMilestoneDone(m));
  if (firstIncompleteIdx === -1) {
    return { stage: ordered[ordered.length - 1], earlierOpenCount: 0 };
  }

  let furthestActiveIdx = firstIncompleteIdx;
  for (let i = ordered.length - 1; i > firstIncompleteIdx; i--) {
    const leaves = flattenLeaves([ordered[i]]).filter((l) => l.status !== '不適用');
    if (leaves.some((l) => l.status === '進行中' || l.status === '已完成')) {
      furthestActiveIdx = i;
      break;
    }
  }

  let earlierOpenCount = 0;
  for (let i = 0; i < furthestActiveIdx; i++) {
    earlierOpenCount += flattenLeaves([ordered[i]]).filter((l) => !isMilestoneDone(l)).length;
  }

  const stage = ordered[furthestActiveIdx];
  const next = isGroupMilestone(stage)
    ? flattenLeaves(stage.subMilestones!).find((m) => !isMilestoneDone(m))?.name
    : undefined;
  return { stage, next, earlierOpenCount };
}

// 取得預計 MP 日期：優先找名稱含 MP 的階段結束日，否則取全部適用葉節點的最晚預計完成日。
export function getTargetMpDate(milestones: Milestone[]): string | undefined {
  const mpStage = milestones.find((m) => /\bMP\b/i.test(m.name));
  if (mpStage) {
    const mpRange = getMilestoneDateRange(mpStage);
    if (mpRange.end) return mpRange.end;
  }
  const dates = flattenLeaves(milestones)
    .filter((l) => l.status !== '不適用' && l.plannedDate)
    .map((l) => l.plannedDate!);
  if (dates.length === 0) return undefined;
  return dates.reduce((a, b) => (a > b ? a : b));
}

export type TodayRelativeStatus = 'done' | 'na' | 'overdue' | 'current' | 'upcoming';

// 只對葉節點有意義：手動狀態優先（選了進行中/已完成/不適用就直接反映，不再被日期蓋過去），
// 只有還在「待辦」時才用日期推算逾期/進行中/未開始。
export function getTodayRelativeStatus(m: Milestone, today: Date = new Date()): TodayRelativeStatus {
  if (m.status === '不適用') return 'na';
  if (m.status === '已完成') return 'done';
  if (m.status === '進行中') return 'current';
  const todayStr = formatLocalDate(today);
  if (m.plannedDate && todayStr > m.plannedDate) return 'overdue';
  if (m.plannedStartDate && todayStr >= m.plannedStartDate) return 'current';
  return 'upcoming';
}

// 大類/葉節點都適用：大類沒有自己的日期，改用推算出來的日期範圍與子項狀態判斷。
export function getMilestoneTodayStatus(m: Milestone, today: Date = new Date()): TodayRelativeStatus {
  if (isMilestoneNotApplicable(m)) return 'na';
  if (isMilestoneDone(m)) return 'done';
  if (!isGroupMilestone(m)) return getTodayRelativeStatus(m, today);
  const { start, end } = getMilestoneDateRange(m);
  const todayStr = formatLocalDate(today);
  if (end && todayStr > end) return 'overdue';
  if (flattenLeaves(m.subMilestones!).some((leaf) => leaf.status === '進行中')) return 'current';
  if (start && todayStr >= start) return 'current';
  return 'upcoming';
}

// 專案是否有近期／逾期風險（與 Dashboard、專案列表共用同一套判定標準）：
// 僅針對未取消、未完成的專案，檢查是否有未完成（且非不適用）葉節點的預計完成日 <= 本週日。
export function isProjectAtRisk(project: Project, weekEnd: string): boolean {
  if (project.status === '取消' || project.status === '已完成') return false;
  return flattenLeaves(project.milestones).some(
    (milestone) => !isMilestoneDone(milestone) && !!milestone.plannedDate && milestone.plannedDate <= weekEnd
  );
}

export function getNextMilestoneDate(milestones: Milestone[]): string | undefined {
  const leaves = flattenLeaves(milestones).filter((l) => !isMilestoneDone(l) && l.plannedDate);
  if (leaves.length === 0) return undefined;
  return leaves.map((l) => l.plannedDate!).reduce((a, b) => (a < b ? a : b));
}

// 遞迴找到指定 id 的節點（大類或葉節點皆可），用 updater 算出新版本後換掉，其餘結構不變。
export function updateMilestoneById(milestones: Milestone[], id: string, updater: (m: Milestone) => Milestone): Milestone[] {
  return milestones.map((m) => {
    if (m.id === id) return updater(m);
    if (m.subMilestones) return { ...m, subMilestones: updateMilestoneById(m.subMilestones, id, updater) };
    return m;
  });
}

export function isProjectFullyDone(milestones: Milestone[]): boolean {
  return milestones.length > 0 && milestones.every(isMilestoneDone);
}

export function findMilestoneById(milestones: Milestone[], id: string): Milestone | undefined {
  for (const m of milestones) {
    if (m.id === id) return m;
    if (m.subMilestones) {
      const found = findMilestoneById(m.subMilestones, id);
      if (found) return found;
    }
  }
  return undefined;
}

export function nextGroupOrder(siblings: Milestone[]): number {
  return siblings.length === 0 ? 1 : Math.max(...siblings.map((s) => s.groupOrder)) + 1;
}

// 從樹狀結構任何位置移除指定 id 的節點；若父節點底下最後一個子項被刪光，自動退回為葉節點並補上預設狀態。
export function removeMilestoneById(milestones: Milestone[], id: string): Milestone[] {
  return milestones
    .filter((m) => m.id !== id)
    .map((m) => {
      if (!m.subMilestones) return m;
      const nextSubs = removeMilestoneById(m.subMilestones, id);
      if (nextSubs.length === 0) {
        return { ...m, subMilestones: undefined, status: m.status ?? '待辦' };
      }
      return { ...m, subMilestones: nextSubs };
    });
}

// 在指定 parentId 底下加一個新子項目；如果該節點原本是葉節點（有自己的日期/checklist/工期），
// 依「大類不記錄自己資料」規則，轉成群組時要清掉這些欄位。
export function addSubMilestone(milestones: Milestone[], parentId: string, newLeaf: Milestone): Milestone[] {
  return milestones.map((m) => {
    if (m.id === parentId) {
      const subMilestones = [...(m.subMilestones ?? []), newLeaf];
      return {
        ...m,
        subMilestones,
        plannedStartDate: undefined,
        plannedDate: undefined,
        durationDays: undefined,
        actualDate: undefined,
        owner: undefined,
        status: undefined,
        checklistItems: undefined
      };
    }
    if (m.subMilestones) return { ...m, subMilestones: addSubMilestone(m.subMilestones, parentId, newLeaf) };
    return m;
  });
}
