import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Task } from '../../types';
import ProjectTaskList from './ProjectTaskList';

const task = (overrides: Partial<Task>): Task => ({
  id: 'task',
  projectId: 'alpha',
  title: 'Task',
  status: '待辦',
  ...overrides,
});

describe('ProjectTaskList', () => {
  afterEach(cleanup);

  it('shows only tasks linked to the current project', () => {
    render(<ProjectTaskList projectId="alpha" tasks={[
      task({ id: 'alpha-task', title: 'Alpha 任務' }),
      task({ id: 'beta-task', projectId: 'beta', title: 'Beta 任務' }),
    ]} />);

    expect(screen.getByText('Alpha 任務')).toBeTruthy();
    expect(screen.queryByText('Beta 任務')).toBeNull();
  });

  it('orders linked tasks by due date and opens detail drawer on click', () => {
    render(<ProjectTaskList
      projectId="alpha"
      tasks={[
        task({ id: 'later', title: 'Later', dueDate: '2026-08-01' }),
        task({ id: 'sooner', title: 'Sooner', dueDate: '2026-07-01', notes: 'Check spec' }),
      ]}
    />);

    const soonerEl = screen.getByText('Sooner');
    const laterEl = screen.getByText('Later');
    expect(soonerEl.compareDocumentPosition(laterEl) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();

    fireEvent.click(soonerEl);
    expect(screen.getByRole('dialog', { name: '任務詳情' })).toBeTruthy();
    expect(screen.queryByLabelText('下次追蹤日')).toBeNull();
  });

  it('explains when the project has no linked tasks', () => {
    render(<ProjectTaskList projectId="alpha" tasks={[task({ projectId: 'beta' })]} />);

    expect(screen.getByText('此專案尚未連結任何任務。')).toBeTruthy();
  });

  it('sorts parent tasks by their earliest incomplete subtask due date and supports inline task creation', () => {
    const onAddTask = vi.fn();
    render(
      <ProjectTaskList
        projectId="alpha"
        onAddTask={onAddTask}
        tasks={[
          task({ id: 'later', title: 'Later Leaf', dueDate: '2026-08-10' }),
          task({
            id: 'parent',
            title: 'Earlier Parent',
            dueDate: undefined,
            subTasks: [task({ id: 'sub-1', title: 'Sub 1', dueDate: '2026-07-05' })],
          }),
        ]}
      />,
    );

    const parentEl = screen.getByText('Earlier Parent');
    const laterEl = screen.getByText('Later Leaf');
    expect(parentEl.compareDocumentPosition(laterEl) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();

    fireEvent.change(screen.getByLabelText('新增此專案任務'), { target: { value: 'New Project Task' } });
    fireEvent.click(screen.getByRole('button', { name: '新增' }));
    expect(onAddTask).toHaveBeenCalledWith(expect.objectContaining({
      projectId: 'alpha',
      title: 'New Project Task',
    }));
  });

  it('folds completed project tasks by default and can expand same-program platform tasks', () => {
    const onChange = vi.fn();
    render(
      <ProjectTaskList
        projectId="alpha"
        programId="e28"
        programName="E28"
        onChange={onChange}
        tasks={[
          task({ id: 'open-1', title: 'Open Task', status: '進行中' }),
          task({ id: 'done-1', title: 'Done Task', status: '已完成' }),
          task({ id: 'plat-1', projectId: 'program:e28', title: 'E28 Shared Task', status: '待辦' }),
        ]}
      />,
    );

    expect(screen.getByText('Open Task')).toBeTruthy();
    expect(screen.queryByText('Done Task')).toBeNull();
    expect(screen.queryByText('E28 Shared Task')).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: /已完成.*1 項/ }));
    expect(screen.getByText('Done Task')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: /同主控（E28）平台任務/ }));
    expect(screen.getByText('E28 Shared Task')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: '歸入此專案' }));
    expect(onChange).toHaveBeenCalledWith(expect.objectContaining({ id: 'plat-1', projectId: 'alpha' }));
  });
});
