import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { useTasks } from '../hooks/useTasks';
import type { useProjects } from '../hooks/useProjects';
import type { usePrograms } from '../hooks/usePrograms';
import { DEFAULT_PROJECT_ID } from '../hooks/useProjects';
import Tasks from './Tasks';

function makeProps() {
  const updateTask = vi.fn();
  const postponeTask = vi.fn();
  const deleteTask = vi.fn();

  const tasksApi = {
    tasks: [
      {
        id: 't1',
        projectId: 'program:pg-e28',
        title: 'E28 溫濕度測試掉碟',
        status: '待辦' as const,
        dueDate: '2099-12-20',
        followUpDate: '2020-01-01',
        waitingOn: 'other' as const,
        notes: '等 FAE 回覆',
        source: 'Mail 彭鎮岳',
      },
      {
        id: 't2',
        projectId: DEFAULT_PROJECT_ID,
        title: '已完成雜項',
        status: '已完成' as const,
        dueDate: '2026-07-01',
      },
    ],
    addTask: vi.fn(),
    updateTask,
    postponeTask,
    addSubTask: vi.fn(),
    deleteTask,
    reassignTasksByProject: vi.fn(),
    syncMemoTasks: vi.fn(),
  } as unknown as ReturnType<typeof useTasks>;

  const projectsApi = {
    projects: [
      {
        id: DEFAULT_PROJECT_ID,
        name: '日常行政/雜項',
        productLine: '',
        grade: '',
        startDate: '2026-07-01',
        appliedTemplateId: '',
        status: '進行中' as const,
        owner: '',
        notes: '',
        milestones: [],
      },
    ],
  } as unknown as ReturnType<typeof useProjects>;

  const programsApi = {
    programs: [{ id: 'pg-e28', name: 'E28' }],
  } as unknown as ReturnType<typeof usePrograms>;

  return { tasksApi, projectsApi, programsApi, updateTask, postponeTask, deleteTask };
}

describe('Tasks compact aligned list + detail drawer', () => {
  afterEach(cleanup);

  it('supports program grouping and opens detail drawer without follow-up date on click', async () => {
    const user = userEvent.setup();
    const { tasksApi, projectsApi, programsApi, postponeTask } = makeProps();

    render(<Tasks tasksApi={tasksApi} projectsApi={projectsApi} programsApi={programsApi} />);

    // 「全部」頁籤計數只算未完成（1），且不顯示已移除的追蹤標記
    expect(screen.getByRole('tab', { name: /全部\s*1/ })).toBeTruthy();
    expect(screen.queryByText('待追蹤')).toBeNull();

    // 切換「依主控」檢視
    await user.click(screen.getByRole('button', { name: '依主控' }));
    expect(screen.getByRole('button', { name: /E28.*1 項/ })).toBeTruthy();

    // 點任務列開啟右側詳情抽屜，看到來源與快捷順延，不顯示下次追蹤日
    await user.click(screen.getByText('E28 溫濕度測試掉碟'));
    expect(screen.getByRole('dialog', { name: '任務詳情' })).toBeTruthy();
    expect(screen.getByText('來源：Mail 彭鎮岳')).toBeTruthy();
    expect(screen.queryByLabelText('下次追蹤日')).toBeNull();

    await user.click(screen.getByRole('button', { name: '+3天' }));
    expect(postponeTask).toHaveBeenCalledWith('t1', '2099-12-23');
  });

  it('allows changing task project/program scope and dueDate inline without opening the detail drawer', () => {
    const { tasksApi, projectsApi, programsApi, updateTask, postponeTask } = makeProps();
    projectsApi.projects.push({
      id: 'proj-a',
      name: 'M.2 2280-D5',
      productLine: 'Q280',
      grade: '商規',
      startDate: '2026-07-01',
      appliedTemplateId: '',
      status: '進行中',
      owner: '',
      notes: '',
      programId: 'pg-e28',
      milestones: [],
    });

    render(<Tasks tasksApi={tasksApi} projectsApi={projectsApi} programsApi={programsApi} />);

    // 原地切換專案歸屬（不開抽屜）
    const scopeSelect = screen.getByLabelText('變更 E28 溫濕度測試掉碟 專案歸屬');
    fireEvent.click(scopeSelect);
    fireEvent.change(scopeSelect, { target: { value: 'proj-a' } });
    expect(screen.queryByRole('dialog', { name: '任務詳情' })).toBeNull();
    expect(updateTask).toHaveBeenCalledWith('t1', expect.objectContaining({ projectId: 'proj-a' }));

    // 原地修改到期日（走 postponeTask，不開抽屜）
    const dateInput = screen.getByLabelText('變更 E28 溫濕度測試掉碟 到期日');
    fireEvent.click(dateInput);
    fireEvent.change(dateInput, { target: { value: '2099-12-25' } });
    expect(screen.queryByRole('dialog', { name: '任務詳情' })).toBeNull();
    expect(postponeTask).toHaveBeenCalledWith('t1', '2099-12-25');
  });
});
