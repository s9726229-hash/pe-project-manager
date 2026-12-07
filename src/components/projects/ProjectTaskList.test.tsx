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
      task({ id: 'alpha-task', title: 'Alpha 隞餃?' }),
      task({ id: 'beta-task', projectId: 'beta', title: 'Beta 隞餃?' }),
    ]} />);

    expect(screen.getByText('Alpha 隞餃?')).toBeTruthy();
    expect(screen.queryByText('Beta 隞餃?')).toBeNull();
  });

  it('orders linked tasks by due date', () => {
    render(<ProjectTaskList
      projectId="alpha"
      tasks={[
        task({ id: 'later', title: 'Later', dueDate: '2026-08-01' }),
        task({ id: 'sooner', title: 'Sooner', dueDate: '2026-07-01' }),
      ]}
    />);

    const titles = screen.getAllByRole('textbox').map((element) => (element as HTMLInputElement).value);
    expect(titles).toEqual(['Sooner', 'Later']);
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

    const taskInputs = screen.getAllByRole('textbox').map((el) => (el as HTMLInputElement).value);
    // Index 0 is the inline quick-add input (''), followed by parent then child then later leaf
    expect(taskInputs[1]).toBe('Earlier Parent');
    expect(taskInputs[taskInputs.length - 1]).toBe('Later Leaf');

    fireEvent.change(screen.getByLabelText('新增此專案任務'), { target: { value: 'New Project Task' } });
    fireEvent.click(screen.getByRole('button', { name: '新增' }));
    expect(onAddTask).toHaveBeenCalledWith(expect.objectContaining({
      projectId: 'alpha',
      title: 'New Project Task',
    }));
  });

  it('folds completed project tasks by default and can expand same-program platform tasks', () => {
    render(
      <ProjectTaskList
        projectId="alpha"
        programId="e28"
        programName="E28"
        tasks={[
          task({ id: 'open-1', title: 'Open Task', status: '進行中' }),
          task({ id: 'done-1', title: 'Done Task', status: '已完成' }),
          task({ id: 'plat-1', projectId: 'program:e28', title: 'E28 Shared Task', status: '待辦' }),
        ]}
      />,
    );

    expect(screen.getByDisplayValue('Open Task')).toBeTruthy();
    expect(screen.queryByDisplayValue('Done Task')).toBeNull();
    expect(screen.queryByDisplayValue('E28 Shared Task')).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: /已完成.*1 項/ }));
    expect(screen.getByDisplayValue('Done Task')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: /同主控（E28）平台任務/ }));
    expect(screen.getByDisplayValue('E28 Shared Task')).toBeTruthy();
  });
});
