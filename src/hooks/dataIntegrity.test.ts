import { act, renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import { useTasks } from './useTasks';
import { useSpecFields } from './useSpecFields';
import { useProjects, DEFAULT_PROJECT_ID } from './useProjects';
import { STORAGE_KEYS } from '../services/storage';

describe('data integrity hooks', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('reassigns both parent tasks and nested subtasks when a project is deleted', () => {
    const { result } = renderHook(() => useTasks());

    let parentId = '';
    act(() => {
      parentId = result.current.addTask({ projectId: 'proj-a', title: 'Parent' });
      result.current.addTask({ projectId: 'proj-b', title: 'Other' });
    });
    act(() => {
      result.current.addSubTask(parentId, 'Child 1');
    });

    act(() => {
      result.current.reassignTasksByProject('proj-a', DEFAULT_PROJECT_ID);
    });

    const parent = result.current.tasks.find((t) => t.id === parentId)!;
    expect(parent.projectId).toBe(DEFAULT_PROJECT_ID);
    expect(parent.subTasks?.[0].projectId).toBe(DEFAULT_PROJECT_ID);
    expect(result.current.tasks.find((t) => t.title === 'Other')?.projectId).toBe('proj-b');
  });

  it('refuses to delete DEFAULT_PROJECT_ID', () => {
    const { result } = renderHook(() => useProjects());

    act(() => {
      result.current.deleteProject(DEFAULT_PROJECT_ID);
    });

    expect(result.current.projects.some((p) => p.id === DEFAULT_PROJECT_ID)).toBe(true);
  });

  it('does not resurrect seed spec fields after the user intentionally deletes all of them', () => {
    const { result, unmount } = renderHook(() => useSpecFields());
    expect(result.current.fields.length).toBeGreaterThan(0);

    const ids = result.current.fields.map((f) => f.id);
    act(() => {
      ids.forEach((id) => result.current.deleteField(id));
    });
    expect(result.current.fields).toHaveLength(0);
    expect(localStorage.getItem('pe-pm:' + STORAGE_KEYS.specFields)).toBe('[]');
    unmount();

    // Remount simulating a page reload: should stay empty instead of re-seeding
    const remounted = renderHook(() => useSpecFields());
    expect(remounted.result.current.fields).toHaveLength(0);
  });

  it('clears dueDate cleanly and only logs postponeHistory when moving later', () => {
    const { result } = renderHook(() => useTasks());
    let taskId = '';
    act(() => {
      taskId = result.current.addTask({ projectId: DEFAULT_PROJECT_ID, title: 'Date test', dueDate: '2026-07-20' });
    });

    // Moving earlier should not record postponeHistory
    act(() => { result.current.postponeTask(taskId, '2026-07-18'); });
    expect(result.current.tasks[0].dueDate).toBe('2026-07-18');
    expect(result.current.tasks[0].postponeHistory).toBeUndefined();

    // Moving later records postponeHistory
    act(() => { result.current.postponeTask(taskId, '2026-07-25'); });
    expect(result.current.tasks[0].dueDate).toBe('2026-07-25');
    expect(result.current.tasks[0].postponeHistory).toHaveLength(1);

    // Clearing stores undefined, not empty string
    act(() => { result.current.postponeTask(taskId, ''); });
    expect(result.current.tasks[0].dueDate).toBeUndefined();
  });

  it('auto-maintains completedAt on updateTask and propagates projectId changes to subtasks', () => {
    const { result } = renderHook(() => useTasks());
    let taskId = '';
    act(() => {
      taskId = result.current.addTask({ projectId: 'proj-a', title: 'Single' });
    });

    act(() => { result.current.updateTask(taskId, { status: '已完成' }); });
    expect(result.current.tasks[0].completedAt).toMatch(/^\d{4}-\d{2}-\d{2}$/);

    act(() => { result.current.updateTask(taskId, { status: '進行中' }); });
    expect(result.current.tasks[0].completedAt).toBeUndefined();

    act(() => { result.current.addSubTask(taskId, 'Sub A'); });
    act(() => { result.current.updateTask(taskId, { projectId: 'proj-b' }); });
    expect(result.current.tasks[0].projectId).toBe('proj-b');
    expect(result.current.tasks[0].subTasks?.[0].projectId).toBe('proj-b');
  });

  it('converts and cleans up project specValues when spec fields change type or get deleted', () => {
    const { result } = renderHook(() => useProjects());
    let projId = '';
    act(() => {
      projId = result.current.addProject({
        name: 'Model Z',
        productLine: 'PCB-Z',
        grade: '工規',
        startDate: '2026-07-01',
        appliedTemplateId: '',
        owner: '',
        milestones: [],
      });
    });
    act(() => {
      result.current.updateProject(projId, { specValues: { f1: 'Item A, Item B' } });
    });

    act(() => { result.current.convertSpecFieldValues('f1', true); });
    expect(result.current.projects.find((p) => p.id === projId)?.specValues?.f1).toEqual(['Item A', 'Item B']);

    act(() => { result.current.convertSpecFieldValues('f1', false); });
    expect(result.current.projects.find((p) => p.id === projId)?.specValues?.f1).toBe('Item A, Item B');

    act(() => { result.current.removeSpecFieldFromProjects('f1'); });
    expect(result.current.projects.find((p) => p.id === projId)?.specValues?.f1).toBeUndefined();
  });
});
