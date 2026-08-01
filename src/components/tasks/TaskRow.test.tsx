import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Task } from '../../types';
import TaskRow from './TaskRow';

const child: Task = {
  id: 'child',
  projectId: 'project-1',
  title: 'Child task',
  status: '待辦',
};

const parent: Task = {
  id: 'parent',
  projectId: 'project-1',
  title: 'Parent task',
  subTasks: [child],
};

describe('TaskRow notes', () => {
  afterEach(() => cleanup());

  it('uses the current-progress note text for both parent and leaf controls', async () => {
    const user = userEvent.setup();

    render(
      <TaskRow
        task={parent}
        onChange={vi.fn()}
        onPostpone={vi.fn()}
        onAddSubTask={vi.fn()}
        onDelete={vi.fn()}
      />,
    );

    const controls = screen.getAllByTitle('目前進度／備註');
    expect(controls).toHaveLength(2);
    await user.click(controls[0]);
    await user.click(controls[1]);

    expect(screen.getAllByLabelText('目前進度／備註')).toHaveLength(2);
    expect(screen.getAllByPlaceholderText('記錄目前情況、阻塞點或補充說明…')).toHaveLength(2);
  });

  it('keeps parent and child due dates and action controls in dedicated row slots', () => {
    render(
      <TaskRow
        task={{ ...parent, subTasks: [{ ...child, dueDate: '2026-08-04' }] }}
        onChange={vi.fn()}
        onPostpone={vi.fn()}
        onAddSubTask={vi.fn()}
        onDelete={vi.fn()}
      />,
    );

    expect(screen.getAllByTestId('task-due-slot')).toHaveLength(2);
    expect(screen.getAllByTestId('task-action-slot')).toHaveLength(2);
  });

  it('marks an in-progress task that is past its due date', () => {
    render(
      <TaskRow
        task={{ ...child, status: '進行中', dueDate: '2000-01-01' }}
        onChange={vi.fn()}
        onPostpone={vi.fn()}
        onAddSubTask={vi.fn()}
        onDelete={vi.fn()}
      />,
    );

    expect(screen.getByText(/延遲 \d+ 天/)).toBeTruthy();
  });

  it('records a follow-up date in the task progress panel', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(
      <TaskRow
        task={child}
        onChange={onChange}
        onPostpone={vi.fn()}
        onAddSubTask={vi.fn()}
        onDelete={vi.fn()}
      />,
    );

    const noteControls = screen.getAllByTitle('目前進度／備註');
    await user.click(noteControls[noteControls.length - 1]);
    const followUpDateInputs = screen.getAllByLabelText('下次追蹤日');
    fireEvent.change(followUpDateInputs[followUpDateInputs.length - 1], { target: { value: '2026-08-05' } });
    expect(onChange).toHaveBeenLastCalledWith(expect.objectContaining({ followUpDate: '2026-08-05' }));
  });

  it('opens the blocker reason from its dedicated task-row button', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(
      <TaskRow
        task={child}
        onChange={onChange}
        onPostpone={vi.fn()}
        onAddSubTask={vi.fn()}
        onDelete={vi.fn()}
      />,
    );

    await user.click(screen.getByRole('button', { name: '受阻' }));
    fireEvent.change(screen.getByLabelText('阻塞／等待原因'), { target: { value: '等樣品到貨' } });

    expect(onChange).toHaveBeenLastCalledWith(expect.objectContaining({ blocker: '等樣品到貨' }));
  });

  it('does not show the removed next-action input', async () => {
    const user = userEvent.setup();
    render(<TaskRow task={child} onChange={vi.fn()} onPostpone={vi.fn()} onAddSubTask={vi.fn()} onDelete={vi.fn()} />);

    await user.click(screen.getByTitle('目前進度／備註'));
    expect(screen.queryByLabelText('下一步')).toBeNull();
  });
});
