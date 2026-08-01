import { describe, expect, it } from 'vitest';
import type { Task } from '../types';
import { getEffectiveDueDate, getTaskOverdueDays } from './taskUtils';

const task = (overrides: Partial<Task>): Task => ({
  id: 'task-1',
  projectId: 'project-1',
  title: 'Task',
  status: '進行中',
  ...overrides,
});

describe('getTaskOverdueDays', () => {
  it('returns days only for incomplete work due before today', () => {
    expect(getTaskOverdueDays(task({ dueDate: '2026-07-19' }), '2026-07-20')).toBe(1);
    expect(getTaskOverdueDays(task({ dueDate: '2026-07-20' }), '2026-07-20')).toBe(0);
    expect(getTaskOverdueDays(task({ dueDate: '2026-07-19', status: '已完成' }), '2026-07-20')).toBe(0);
  });

  it('uses the earliest incomplete child date for a parent deadline and delay', () => {
    const parent = task({
      status: '進行中',
      subTasks: [
        task({ id: 'done-early', dueDate: '2026-07-21', status: '已完成' }),
        task({ id: 'open-soon', dueDate: '2026-08-04', status: '進行中' }),
        task({ id: 'open-later', dueDate: '2026-08-07', status: '進行中' }),
      ],
    });

    expect(getEffectiveDueDate(parent)).toBe('2026-08-04');
    expect(getTaskOverdueDays(parent, '2026-08-01')).toBe(0);
  });
});
