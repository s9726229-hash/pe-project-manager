import { describe, expect, it } from 'vitest';
import type { Task } from '../types';
import { getTaskOverdueDays } from './taskUtils';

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
});
