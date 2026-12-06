import { describe, expect, it } from 'vitest';
import type { Milestone, Project } from '../types';
import {
  addSubMilestone,
  getCurrentStage,
  getMilestoneTodayStatus,
  isProjectAtRisk,
} from './milestoneUtils';

const makeProject = (overrides: Partial<Project>): Project => ({
  id: 'p-1',
  name: 'Alpha',
  productLine: '',
  grade: '',
  startDate: '2026-07-01',
  appliedTemplateId: '',
  status: '進行中',
  owner: '',
  notes: '',
  milestones: [],
  ...overrides,
});

describe('milestoneUtils', () => {
  it('picks getCurrentStage by groupOrder rather than raw array order', () => {
    const milestones: Milestone[] = [
      { id: 'm-2', name: 'EVT', groupOrder: 2, status: '待辦' },
      { id: 'm-1', name: 'Design', groupOrder: 1, status: '待辦' },
    ];
    expect(getCurrentStage(milestones)?.name).toBe('Design');
  });

  it('treats a future group with an in-progress child leaf as current', () => {
    const group: Milestone = {
      id: 'g-1',
      name: 'DVT',
      groupOrder: 1,
      subMilestones: [
        { id: 'l-1', name: 'Test', groupOrder: 1, plannedStartDate: '2026-08-01', plannedDate: '2026-08-10', status: '進行中' },
      ],
    };
    expect(getMilestoneTodayStatus(group, new Date(2026, 6, 20))).toBe('current');
  });

  it('clears leaf-only fields when converting a leaf into a group via addSubMilestone', () => {
    const leaf: Milestone = {
      id: 'm-1',
      name: 'Design',
      groupOrder: 1,
      plannedStartDate: '2026-07-01',
      plannedDate: '2026-07-05',
      durationDays: 4,
      status: '已完成',
      actualDate: '2026-07-04',
      owner: 'Amy',
    };
    const [converted] = addSubMilestone([leaf], 'm-1', { id: 'sub-1', name: 'Sub', groupOrder: 1, status: '待辦' });
    expect(converted.status).toBeUndefined();
    expect(converted.actualDate).toBeUndefined();
    expect(converted.owner).toBeUndefined();
    expect(converted.plannedDate).toBeUndefined();
    expect(converted.subMilestones).toHaveLength(1);
  });

  it('evaluates isProjectAtRisk consistently for active, cancelled, completed, and future projects', () => {
    const weekEnd = '2026-07-26';
    const overdueMilestone: Milestone = { id: 'm', name: 'EVT', groupOrder: 1, plannedDate: '2026-07-20', status: '待辦' };
    const futureMilestone: Milestone = { id: 'm', name: 'MP', groupOrder: 1, plannedDate: '2026-08-15', status: '待辦' };

    expect(isProjectAtRisk(makeProject({ milestones: [overdueMilestone] }), weekEnd)).toBe(true);
    expect(isProjectAtRisk(makeProject({ milestones: [futureMilestone] }), weekEnd)).toBe(false);
    expect(isProjectAtRisk(makeProject({ status: '取消', milestones: [overdueMilestone] }), weekEnd)).toBe(false);
    expect(isProjectAtRisk(makeProject({ status: '已完成', milestones: [overdueMilestone] }), weekEnd)).toBe(false);
  });
});
