import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { addCalendarDaysIso, formatLocalDate } from '../services/dateUtils';
import type { useProjects } from '../hooks/useProjects';
import type { useTasks } from '../hooks/useTasks';
import Calendar from './Calendar';

function makeCalendarApis() {
  const today = formatLocalDate(new Date());
  const addTask = vi.fn();
  const setStatus = vi.fn();
  const postponeTask = vi.fn();
  const updateTask = vi.fn();
  const addSubTask = vi.fn();
  const deleteTask = vi.fn();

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
    postponeTask,
    updateTask,
    addSubTask,
    deleteTask,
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

  return { today, addTask, setStatus, postponeTask, updateTask, tasksApi, projectsApi };
}

describe('Calendar', () => {
  afterEach(cleanup);

  it('displays task dueDate and milestones, hides completed by default, and flags earlier overdue tasks', () => {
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

    // Today's detail panel shows dueDate task and milestone, omits legacy followUpDate entry, and hides completed task by default
    expect(screen.getAllByText(/確認樣品交期/).length).toBeGreaterThanOrEqual(1);
    expect(screen.queryByText(/追板廠回覆/)).toBeNull();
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

  it('switches between month and week views and updates navigation labels', () => {
    const { tasksApi, projectsApi } = makeCalendarApis();

    render(
      <Calendar
        tasksApi={tasksApi}
        projectsApi={projectsApi}
        programsApi={{ programs: [{ id: 'pg1', name: 'E28' }] } as never}
        onNavigate={vi.fn()}
        onOpenProject={vi.fn()}
      />,
    );

    expect(screen.getByLabelText('上個月')).toBeTruthy();
    fireEvent.click(screen.getByRole('tab', { name: '週視圖' }));

    expect(screen.getByLabelText('上一週')).toBeTruthy();
    expect(screen.getByLabelText('下一週')).toBeTruthy();
    expect(screen.getByText('週日')).toBeTruthy();
    expect(screen.getByText('週六')).toBeTruthy();
    expect(screen.getByText('本週排程一覽')).toBeTruthy();
    expect(screen.getAllByText(/確認樣品交期/).length).toBeGreaterThanOrEqual(2);
  });

  it('supports inline status switching, +3天/+1週 quick postpone, and opening task detail drawer', () => {
    const { today, setStatus, postponeTask, tasksApi, projectsApi } = makeCalendarApis();

    render(
      <Calendar
        tasksApi={tasksApi}
        projectsApi={projectsApi}
        programsApi={{ programs: [{ id: 'pg1', name: 'E28' }] } as never}
        onNavigate={vi.fn()}
        onOpenProject={vi.fn()}
      />,
    );

    // 直接在右側面板改狀態
    fireEvent.click(screen.getByRole('button', { name: '已完成' }));
    expect(setStatus).toHaveBeenCalledWith('t-today', '已完成');

    // 直接點 +3天 / +1週 順延
    fireEvent.click(screen.getByRole('button', { name: '確認樣品交期 順延 3 天' }));
    expect(postponeTask).toHaveBeenCalledWith('t-today', addCalendarDaysIso(today, 3));

    fireEvent.click(screen.getByRole('button', { name: '確認樣品交期 順延 1 週' }));
    expect(postponeTask).toHaveBeenCalledWith('t-today', addCalendarDaysIso(today, 7));

    // 點「詳情」開啟任務詳情抽屜
    fireEvent.click(screen.getByRole('button', { name: '詳情' }));
    expect(screen.getByRole('dialog', { name: '任務詳情' })).toBeTruthy();
  });
});
