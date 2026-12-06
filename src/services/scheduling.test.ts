import { describe, expect, it } from 'vitest';
import type { Milestone, TemplateStep } from '../types';
import { applyTemplateSteps, rescheduleAfterEndDateEdit, rescheduleFromStart, updateLeafStartDate } from './scheduling';

describe('template scheduling', () => {
  it('uses calendar days for parallel groups and starts the next group at the longest end date', () => {
    const steps: TemplateStep[] = [
      { id: 'design', name: 'Design', groupOrder: 1, durationDays: 3 },
      { id: 'review', name: 'Review', groupOrder: 1, durationDays: 1 },
      { id: 'build', name: 'Build', groupOrder: 2, durationDays: 2 },
    ];

    const milestones = applyTemplateSteps(steps, '2026-07-03');
    const secondRun = applyTemplateSteps(steps, '2026-07-03');

    expect(milestones.map(({ name, plannedStartDate, plannedDate }) => ({ name, plannedStartDate, plannedDate }))).toEqual([
      { name: 'Design', plannedStartDate: '2026-07-03', plannedDate: '2026-07-06' },
      { name: 'Review', plannedStartDate: '2026-07-03', plannedDate: '2026-07-04' },
      { name: 'Build', plannedStartDate: '2026-07-06', plannedDate: '2026-07-08' },
    ]);
    // 每次套用範本都會配發獨立 ID，避免多專案共用相同 milestone ID
    const allIds = [...milestones, ...secondRun].map((m) => m.id);
    expect(new Set(allIds).size).toBe(6);
  });

  it('reschedules with calendar days without discarding persisted milestone fields', () => {
    const milestones: Milestone[] = [
      {
        id: 'first', name: 'First', groupOrder: 1, durationDays: 2,
        status: '進行中', actualDate: '2026-07-04', owner: 'Amy',
        checklistItems: [{ id: 'check-1', label: 'Keep me', done: true }],
      },
      { id: 'second', name: 'Second', groupOrder: 2, durationDays: 1, status: '待辦' },
    ];

    const result = rescheduleFromStart(milestones, '2026-07-03');

    expect(result[0]).toMatchObject({
      plannedStartDate: '2026-07-03', plannedDate: '2026-07-05', status: '進行中',
      actualDate: '2026-07-04', owner: 'Amy', checklistItems: [{ id: 'check-1', label: 'Keep me', done: true }],
    });
    expect(result[1]).toMatchObject({ plannedStartDate: '2026-07-05', plannedDate: '2026-07-06' });
  });

  it('does not throw when clearing a milestone end date or given an invalid project start date', () => {
    const milestones: Milestone[] = [
      { id: 'first', name: 'First', groupOrder: 1, durationDays: 2, plannedStartDate: '2026-07-03', plannedDate: '2026-07-05', status: '待辦' },
      { id: 'second', name: 'Second', groupOrder: 2, durationDays: 1, plannedStartDate: '2026-07-05', plannedDate: '2026-07-06', status: '待辦' },
    ];

    const cleared = rescheduleAfterEndDateEdit(milestones, 'first', '', '2026-07-03');
    expect(cleared[0].plannedDate).toBeUndefined();
    expect(cleared[1].plannedDate).toBe('2026-07-06');

    const safeInvalidStart = rescheduleFromStart(milestones, '');
    expect(safeInvalidStart).toEqual(milestones);
  });

  it('recalculates durationDays when leaf start date changes and shifts end date if moved past end', () => {
    const milestones: Milestone[] = [
      { id: 'first', name: 'First', groupOrder: 1, durationDays: 4, plannedStartDate: '2026-07-01', plannedDate: '2026-07-05', status: '待辦' },
    ];

    const shortened = updateLeafStartDate(milestones, 'first', '2026-07-03');
    expect(shortened[0]).toMatchObject({ plannedStartDate: '2026-07-03', plannedDate: '2026-07-05', durationDays: 2 });

    const shifted = updateLeafStartDate(milestones, 'first', '2026-07-10');
    expect(shifted[0]).toMatchObject({ plannedStartDate: '2026-07-10', plannedDate: '2026-07-14', durationDays: 4 });
  });
});
