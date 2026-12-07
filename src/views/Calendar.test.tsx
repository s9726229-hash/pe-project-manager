import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { formatLocalDate } from '../services/dateUtils';
import type { useProjects } from '../hooks/useProjects';
import type { useTasks } from '../hooks/useTasks';
import Calendar from './Calendar';

function makeCalendarApis() {
  const today = formatLocalDate(new Date());
  const addTask = vi.fn();
  const setStatus = vi.fn();

  const tasksApi = {
    tasks: [
      {
        id: 't-today',
        projectId: 'p1',
        title: '確認樣品交期',
        dueDate: today,
        status: '進行中' as const,
      },
      {
        id: 't-follow',
        projectId: 'default-misc-project',
        title: '追板廠回覆',
        dueDate: '2020-01-05',
        followUpDate: today,
        status: '待辦' as const,
      },
      {
        id: 't-done',
        projectId: 'default-misc-project',
        title: '已結案待辦',
        dueDate: today,
        status: '已完成' as const,
      },
    ],
    addTask,
    setStatus,
  } as unknown as ReturnType<typeof useTasks>;

  const projectsApi = {
    projects: [
      {
        id: 'p1',
        name: 'M.2 22110-D-M-H1',
        productLine: 'Q280',
        grade: 'DC',
        startDate: today,
        appliedTemplateId: '',
        status: '進行中' as const,
        owner: 'Rita',
        notes: '',
        programId: 'pg1',
        milestones: [
          { id: 'm1', name: 'SMT報告', groupOrder: 1, plannedDate: today, status: '待辦' as const },
        ],
      },
    ],
  } as unknown as ReturnType<typeof useProjects>;

  return { today, addTask, setStatus, tasksApi, projectsApi };
}

describe('Calendar', () => {
  afterEach(cleanup);

  it('displays task dueDate, task followUpDate, and milestones, hides completed by default, and flags earlier overdue tasks', () => {
    const { tasksApi, projectsApi } = makeCalendarApis();
    const onNavigate = vi.fn();

    render(
      <Calendar
        tasksApi={tasksApi}
        projectsApi={projectsApi}
        programsApi={{ programs: [{ id: 'pg1', name: 'E28' }] } as never}
        onNavigate={onNavigate}
        onOpenProject={vi.fn()}
      />,
    );

    // Today's detail panel shows dueDate task, followUpDate task, and milestone, but hides completed task by default
    expect(screen.getAllByText(/確認樣品交期/).length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText(/追板廠回覆/).length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText(/SMT報告/).length).toBeGreaterThanOrEqual(1);
    expect(screen.queryByText('已結案待辦')).toBeNull();

    // Earlier overdue task notice appears
    expect(screen.getByText(/尚有 1 筆更早期的逾期待辦/)).toBeTruthy();

    // Toggling 隱藏已完成 reveals completed task
    fireEvent.click(screen.getByRole('button', { name: /隱藏已完成/ }));
    expect(screen.getAllByText(/已結案待辦/).length).toBeGreaterThanOrEqual(1);
  });

  it('allows quick-adding a task due on the selected calendar date', () => {
    const { today, addTask, tasksApi, projectsApi } = makeCalendarApis();

    render(
      <Calendar
        tasksApi={tasksApi}
        projectsApi={projectsApi}
        onNavigate={vi.fn()}
        onOpenProject={vi.fn()}
      />,
    );

    const input = screen.getByLabelText('新增該日待辦');
    fireEvent.change(input, { target: { value: '送測確認' } });
    fireEvent.keyDown(input, { key: 'Enter' });

    expect(addTask).toHaveBeenCalledWith(expect.objectContaining({
      title: '送測確認',
      dueDate: today,
    }));
  });
});
