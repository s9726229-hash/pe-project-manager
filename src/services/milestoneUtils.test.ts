import { describe, expect, it } from 'vitest';
import type { Milestone, Project } from '../types';
import {
  addSubMilestone,
  computeProgressPercent,
  getCurrentStage,
  getEffectiveStageSummary,
  getMilestoneTodayStatus,
  getTargetMpDate,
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

  it('excludes N/A milestones from progress and risk, computes target MP date, and surfaces earlier leftover items', () => {
    const milestones: Milestone[] = [
      {
        id: 'dvt',
        name: 'DVT',
        groupOrder: 1,
        subMilestones: [
          { id: 'd1', name: 'SMT報告', groupOrder: 1, plannedDate: '2026-07-31', status: '進行中' },
          { id: 'd2', name: '安規(免測)', groupOrder: 2, plannedDate: '2026-07-20', status: '不適用' },
        ],
      },
      {
        id: 'pvt',
        name: 'PVT',
        groupOrder: 2,
        subMilestones: [
          { id: 'p1', name: 'QA Trial Run', groupOrder: 1, plannedDate: '2026-09-02', status: '已完成' },
          { id: 'p2', name: 'PCBA Trial Run', groupOrder: 1, plannedDate: '2026-09-05', status: '待辦' },
        ],
      },
      {
        id: 'mp',
        name: 'MP',
        groupOrder: 3,
        plannedDate: '2026-10-12',
        status: '待辦',
      },
    ];

    // 5 total leaves (d1, d2, p1, p2, mp), 1 is N/A -> 4 applicable leaves, 1 done -> 25%
    expect(computeProgressPercent(milestones)).toBe(25);
    expect(getTargetMpDate(milestones)).toBe('2026-10-12');

    // PVT already has completed work while DVT has 1 open item -> shows PVT + 1 earlier open item
    const summary = getEffectiveStageSummary(milestones);
    expect(summary.stage?.name).toBe('PVT');
    expect(summary.next).toBe('PCBA Trial Run');
    expect(summary.earlierOpenCount).toBe(1);

    // An overdue N/A item alone should NOT flag project as at-risk
    expect(
      isProjectAtRisk(
        makeProject({ milestones: [{ id: 'na-1', name: 'Skip', groupOrder: 1, plannedDate: '2026-01-01', status: '不適用' }] }),
        '2026-07-26',
      ),
    ).toBe(false);
  });
});
