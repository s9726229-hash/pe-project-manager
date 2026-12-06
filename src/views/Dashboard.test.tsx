import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Project, Task } from '../types';
import Dashboard from './Dashboard';

const project: Project = {
  id: 'project-1',
  name: 'Alpha',
  productLine: '',
  grade: '',
  startDate: '2026-01-01',
  appliedTemplateId: '',
  status: '進行中',
  owner: '',
  notes: '',
  milestones: [],
};

const task = (overrides: Partial<Task>): Task => ({
  id: 'task-1',
  projectId: 'project-1',
  title: 'Task',
  status: '待辦',
  ...overrides,
});

describe('Dashboard workbench', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => {
    cleanup();
    vi.useRealTimers();
  });

  it('prioritizes every overdue task and in-progress task before upcoming work', () => {
    vi.setSystemTime(new Date('2026-07-20T12:00:00Z'));

    render(
      <Dashboard
        tasksApi={{
          tasks: [
            task({ id: 'late-one', title: 'Late one', dueDate: '2026-07-19' }),
            task({ id: 'late-two', title: 'Late two', dueDate: '2026-07-20' }),
            task({ id: 'doing', title: 'In progress', status: '進行中', dueDate: '2026-07-21' }),
            task({ id: 'later', title: 'Later task', dueDate: '2026-08-01' }),
          ],
          setStatus: vi.fn(),
          addTask: vi.fn(),
        } as never}
        projectsApi={{ projects: [project] } as never}
        programsApi={{ programs: [] } as never}
        onOpenProject={vi.fn()}
        onOpenTasks={vi.fn()}
      />
    );

    expect(screen.getByRole('heading', { name: /立即處理/ })).toBeTruthy();
    expect(screen.getByRole('heading', { name: /專案狀態/ })).toBeTruthy();
    expect(screen.getByText('Late one')).toBeTruthy();
    fireEvent.click(screen.getByRole('tab', { name: /待辦/ }));
    expect(screen.getByText('Late two')).toBeTruthy();
    fireEvent.click(screen.getByRole('tab', { name: /進行中/ }));
    expect(screen.getByText('In progress')).toBeTruthy();
    fireEvent.click(screen.getByRole('tab', { name: /尚未啟動/ }));
    expect(screen.getByText('Later task')).toBeTruthy();
  });

  it('keeps the all-tasks action available from the later-work summary', () => {
    vi.setSystemTime(new Date('2026-07-20T12:00:00Z'));
    const onOpenTasks = vi.fn();

    render(
      <Dashboard
        tasksApi={{ tasks: [task({ dueDate: '2026-08-01' })], setStatus: vi.fn(), addTask: vi.fn() } as never}
        projectsApi={{ projects: [project] } as never}
        programsApi={{ programs: [] } as never}
        onOpenProject={vi.fn()}
        onOpenTasks={onOpenTasks}
      />
    );

    fireEvent.click(screen.getByRole('button', { name: '查看全部任務 →' }));
    expect(onOpenTasks).toHaveBeenCalledOnce();
  });

  it('shows task buckets as tabs and omits the default misc project label', () => {
    vi.setSystemTime(new Date('2026-07-20T12:00:00Z'));

    render(
      <Dashboard
        tasksApi={{
          tasks: [
            task({ id: 'overdue', title: 'Overdue task', dueDate: '2026-07-19' }),
            task({ id: 'todo', title: 'This week task', dueDate: '2026-07-21' }),
            task({ id: 'doing', title: 'Doing task', status: '進行中', dueDate: '2026-08-01' }),
            task({ id: 'later', title: 'Later task', dueDate: '2026-08-01' }),
            task({ id: 'misc', title: 'Misc task', projectId: 'default-misc-project', dueDate: '2026-07-21' }),
          ],
          setStatus: vi.fn(),
          addTask: vi.fn(),
        } as never}
        projectsApi={{ projects: [project, { ...project, id: 'default-misc-project', name: '日常雜項' }] } as never}
        programsApi={{ programs: [] } as never}
        onOpenProject={vi.fn()}
        onOpenTasks={vi.fn()}
      />
    );

    expect(screen.getByRole('tab', { name: /延遲/ })).toBeTruthy();
    expect(screen.getByRole('tab', { name: /待辦/ })).toBeTruthy();
    expect(screen.getByRole('tab', { name: /進行中/ })).toBeTruthy();
    expect(screen.getByRole('tab', { name: /尚未啟動/ })).toBeTruthy();
    expect(screen.getByText('Overdue task')).toBeTruthy();
    expect(screen.queryByText('日常雜項')).toBeNull();

    fireEvent.click(screen.getByRole('tab', { name: /待辦/ }));
    expect(screen.getByText('This week task')).toBeTruthy();
    expect(screen.getByText('Misc task')).toBeTruthy();

    fireEvent.click(screen.getByRole('tab', { name: /進行中/ }));
    expect(screen.getByText('Doing task')).toBeTruthy();

    fireEvent.click(screen.getByRole('tab', { name: /尚未啟動/ }));
    expect(screen.getByText('Later task')).toBeTruthy();
  });

  it('keeps overdue in-progress work visible in both priority tabs with a delay marker', () => {
    vi.setSystemTime(new Date('2026-07-20T12:00:00Z'));

    render(
      <Dashboard
        tasksApi={{
          tasks: [
            task({ id: 'overdue-doing', title: 'Overdue in-progress task', status: '進行中', dueDate: '2026-07-19' }),
            task({ id: 'current-doing', title: 'Current in-progress task', status: '進行中', dueDate: '2026-07-21' }),
          ],
          setStatus: vi.fn(),
          addTask: vi.fn(),
        } as never}
        projectsApi={{ projects: [project] } as never}
        programsApi={{ programs: [] } as never}
        onOpenProject={vi.fn()}
        onOpenTasks={vi.fn()}
      />,
    );

    expect(screen.getByText('Overdue in-progress task')).toBeTruthy();
    expect(screen.getByText('延遲 1 天')).toBeTruthy();
    fireEvent.click(screen.getByRole('tab', { name: /進行中/ }));
    expect(screen.getByText('Current in-progress task')).toBeTruthy();
    expect(screen.getByText('Overdue in-progress task')).toBeTruthy();
    expect(screen.getByText('延遲 1 天')).toBeTruthy();
  });

  it('shows parent context, compact due metadata, and overdue-day detail for every overdue leaf', () => {
    vi.setSystemTime(new Date('2026-07-20T12:00:00Z'));

    render(
      <Dashboard
        tasksApi={{
          tasks: [
            task({
              id: 'parent',
              title: 'Parent task',
              urgent: true,
              subTasks: [
                task({ id: 'child', title: 'Child task', dueDate: '2026-07-18', urgent: false }),
                task({ id: 'second-child', title: 'Second child', dueDate: '2026-07-19' }),
              ],
            }),
            task({ id: 'standalone', title: 'Standalone task', dueDate: '2026-07-17' }),
          ],
          setStatus: vi.fn(),
          addTask: vi.fn(),
        } as never}
        projectsApi={{ projects: [project] } as never}
        programsApi={{ programs: [] } as never}
        onOpenProject={vi.fn()}
        onOpenTasks={vi.fn()}
      />,
    );

    expect(screen.getByRole('tab', { name: '延遲 3' })).toBeTruthy();
    expect(screen.getByText('Parent task－Child task')).toBeTruthy();
    expect(screen.getByText('Parent task－Second child')).toBeTruthy();
    expect(screen.getByText('Standalone task')).toBeTruthy();
    expect(screen.getByText('延遲 2 天')).toBeTruthy();
    expect(screen.getByText('延遲 1 天')).toBeTruthy();
    expect(screen.getByText('延遲 3 天')).toBeTruthy();
    expect(screen.getAllByLabelText('緊急')).toHaveLength(2);
  });

  it('shows a delayed project follow-up date but hides daily-misc details', () => {
    vi.setSystemTime(new Date('2026-07-20T12:00:00Z'));

    render(
      <Dashboard
        tasksApi={{
          tasks: [
            task({
              id: 'project-delayed',
              title: 'Project delayed task',
              dueDate: '2026-07-19',
              followUpDate: '2026-07-22',
            }),
            task({
              id: 'misc-delayed',
              title: 'Misc delayed task',
              projectId: 'default-misc-project',
              dueDate: '2026-07-19',
              followUpDate: '2026-07-22',
            }),
          ],
          setStatus: vi.fn(),
          addTask: vi.fn(),
        } as never}
        projectsApi={{ projects: [project, { ...project, id: 'default-misc-project', name: '日常雜項' }] } as never}
        programsApi={{ programs: [] } as never}
        onOpenProject={vi.fn()}
        onOpenTasks={vi.fn()}
      />,
    );

    expect(screen.getByText('追蹤 2026-07-22')).toBeTruthy();
    expect(screen.getAllByText('追蹤 2026-07-22')).toHaveLength(1);
  });

  it('shows blocker details in every project task tab but hides daily misc', () => {
    vi.setSystemTime(new Date('2026-07-20T12:00:00Z'));

    render(
      <Dashboard
        tasksApi={{
          tasks: [
            task({ id: 'delayed-project', title: 'Delayed project', dueDate: '2026-07-19', blocker: '等樣品到貨' }),
            task({ id: 'in-progress-project', title: 'In-progress project', status: '進行中', dueDate: '2026-07-25', blocker: '等 RD 回覆' }),
            task({ id: 'future-project', title: 'Future project', dueDate: '2026-07-20', blocker: '不應顯示的未啟動原因' }),
            task({ id: 'later-project', title: 'Later project', dueDate: '2026-08-01', blocker: '等專案啟動' }),
            task({ id: 'misc-delayed', title: 'Misc delayed', projectId: 'default-misc-project', dueDate: '2026-07-19', blocker: '不應顯示的日常原因' }),
          ],
          setStatus: vi.fn(),
          addTask: vi.fn(),
        } as never}
        projectsApi={{ projects: [project, { ...project, id: 'default-misc-project', name: '日常雜項' }] } as never}
        programsApi={{ programs: [] } as never}
        onOpenProject={vi.fn()}
        onOpenTasks={vi.fn()}
      />,
    );

    expect(screen.getByText('受阻：等樣品到貨')).toBeTruthy();
    fireEvent.click(screen.getByRole('tab', { name: /進行中/ }));
    expect(screen.getByText('受阻：等 RD 回覆')).toBeTruthy();
    fireEvent.click(screen.getByRole('tab', { name: /待辦/ }));
    expect(screen.getByText('受阻：不應顯示的未啟動原因')).toBeTruthy();
    fireEvent.click(screen.getByRole('tab', { name: /尚未啟動/ }));
    expect(screen.getByText('受阻：等專案啟動')).toBeTruthy();
    expect(screen.queryByText('不應顯示的日常原因')).toBeNull();
  });

  it('includes Sunday tasks of the current week in the todo tab regardless of timezone', () => {
    // 2026-07-20 is Monday; 2026-07-26 is Sunday of the same week
    vi.setSystemTime(new Date(2026, 6, 20, 0, 30, 0));

    render(
      <Dashboard
        tasksApi={{
          tasks: [
            task({ id: 'sun-task', title: 'Sunday task', dueDate: '2026-07-26' }),
            task({ id: 'next-mon-task', title: 'Next Monday task', dueDate: '2026-07-27' }),
          ],
          setStatus: vi.fn(),
          addTask: vi.fn(),
        } as never}
        projectsApi={{ projects: [project] } as never}
        programsApi={{ programs: [] } as never}
        onOpenProject={vi.fn()}
        onOpenTasks={vi.fn()}
      />,
    );

    fireEvent.click(screen.getByRole('tab', { name: /待辦/ }));
    expect(screen.getByText('Sunday task')).toBeTruthy();
    expect(screen.queryByText('Next Monday task')).toBeNull();

    fireEvent.click(screen.getByRole('tab', { name: /尚未啟動/ }));
    expect(screen.getByText('Next Monday task')).toBeTruthy();
  });

  it('shows undated pending tasks in the later tab and lets users start a task inline', () => {
    vi.setSystemTime(new Date(2026, 6, 20, 9, 0, 0));
    const setStatus = vi.fn();

    render(
      <Dashboard
        tasksApi={{
          tasks: [
            task({ id: 'undated', title: 'Undated task', dueDate: undefined }),
          ],
          setStatus,
          addTask: vi.fn(),
        } as never}
        projectsApi={{ projects: [project] } as never}
        programsApi={{ programs: [] } as never}
        onOpenProject={vi.fn()}
        onOpenTasks={vi.fn()}
      />,
    );

    fireEvent.click(screen.getByRole('tab', { name: /尚未啟動/ }));
    expect(screen.getByText('Undated task')).toBeTruthy();

    fireEvent.change(screen.getByLabelText('Undated task 狀態'), { target: { value: '進行中' } });
    expect(setStatus).toHaveBeenCalledWith('undated', '進行中');

    fireEvent.change(screen.getByLabelText('Undated task 狀態'), { target: { value: '已完成' } });
    expect(setStatus).toHaveBeenCalledWith('undated', '已完成');
  });

  it('supports quick-adding a task and displays task notes summary on Dashboard', () => {
    vi.setSystemTime(new Date(2026, 6, 20, 9, 0, 0));
    const addTask = vi.fn();

    render(
      <Dashboard
        tasksApi={{
          tasks: [
            task({ id: 'with-note', title: 'SI確認', dueDate: '2026-07-19', notes: 'SI已更新，待回復' }),
          ],
          setStatus: vi.fn(),
          addTask,
        } as never}
        projectsApi={{ projects: [project] } as never}
        programsApi={{ programs: [] } as never}
        onOpenProject={vi.fn()}
        onOpenTasks={vi.fn()}
      />,
    );

    expect(screen.getByText('SI已更新，待回復')).toBeTruthy();

    const quickInput = screen.getByLabelText('快速新增待辦');
    fireEvent.change(quickInput, { target: { value: '追蹤健鼎鋼板' } });
    fireEvent.keyDown(quickInput, { key: 'Enter' });
    expect(addTask).toHaveBeenCalledWith({
      projectId: 'default-misc-project',
      title: '追蹤健鼎鋼板',
      dueDate: '2026-07-20',
    });
  });
});
