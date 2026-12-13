import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Project } from '../../types';
import ProjectDetail from './ProjectDetail';

const project: Project = {
  id: 'project-1',
  name: 'Project One',
  productLine: 'Line',
  grade: 'Grade',
  startDate: '2026-07-20',
  appliedTemplateId: 'template-1',
  status: '進行中',
  owner: 'Owner',
  notes: '',
  milestones: [],
};

describe('ProjectDetail', () => {
  afterEach(cleanup);

  it('keeps project notes while removing the case and document tabs', () => {
    render(
      <ProjectDetail
        project={project}
        programs={[]}
        onAddProgram={vi.fn(() => 'program-1')}
        onBack={vi.fn()}
        onDelete={vi.fn()}
        onUpdateProject={vi.fn()}
        onUpdateMilestones={vi.fn()}
        tasks={[]}
        onChangeTask={vi.fn()}
        onPostponeTask={vi.fn()}
        onAddSubTask={vi.fn()}
        onDeleteTask={vi.fn()}
        notes={[]}
        onSaveNote={vi.fn()}
        specFields={[]}
      />,
    );

    expect(screen.getByText('備忘事項')).toBeTruthy();
    expect(screen.queryByText('問題/ECN案件')).toBeNull();
    expect(screen.queryByText('文件/會議記錄')).toBeNull();
  });

  it('allows changing project status and optionally rescheduling milestones after startDate edits', () => {
    const onUpdateProject = vi.fn();
    const onUpdateMilestones = vi.fn();
    const projectWithMilestones: Project = {
      ...project,
      startDate: '2026-07-01',
      milestones: [
        { id: 'm-1', name: 'Kickoff', groupOrder: 1, durationDays: 2, plannedStartDate: '2026-07-01', plannedDate: '2026-07-03', status: '待辦' },
      ],
    };

    render(
      <ProjectDetail
        project={projectWithMilestones}
        programs={[]}
        onAddProgram={vi.fn(() => 'program-1')}
        onBack={vi.fn()}
        onDelete={vi.fn()}
        onUpdateProject={onUpdateProject}
        onUpdateMilestones={onUpdateMilestones}
        tasks={[]}
        onChangeTask={vi.fn()}
        onPostponeTask={vi.fn()}
        onAddSubTask={vi.fn()}
        onDeleteTask={vi.fn()}
        notes={[]}
        onSaveNote={vi.fn()}
        specFields={[]}
      />,
    );

    fireEvent.change(screen.getByLabelText('專案狀態'), { target: { value: '暫停' } });
    expect(onUpdateProject).toHaveBeenCalledWith('project-1', { status: '暫停' });

    fireEvent.click(screen.getByRole('button', { name: /編輯資料/ }));
    expect(screen.getByRole('dialog', { name: '編輯專案資料' })).toBeTruthy();

    fireEvent.change(screen.getByLabelText('啟動日'), { target: { value: '2026-07-10' } });
    expect(onUpdateProject).toHaveBeenCalledWith('project-1', { startDate: '2026-07-10' });
    expect(screen.getByRole('button', { name: '重算排程' })).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: '重算排程' }));
    expect(onUpdateMilestones).toHaveBeenCalledWith('project-1', [
      expect.objectContaining({ id: 'm-1', plannedStartDate: '2026-07-10', plannedDate: '2026-07-12' }),
    ]);
  });

  it('omits Gantt view, folds completed milestones inside active stages, and preserves N/A on markAllDone', () => {
    const onUpdateMilestones = vi.fn();
    const projectWithStage: Project = {
      ...project,
      milestones: [
        {
          id: 'stage-design',
          name: 'Design',
          groupOrder: 1,
          subMilestones: [
            { id: 's-done', name: 'Schematic', groupOrder: 1, plannedDate: '2026-07-05', status: '已完成' },
            { id: 's-na', name: 'Skip Item', groupOrder: 2, plannedDate: '2026-07-06', status: '不適用' },
            { id: 's-open', name: 'DFM Check', groupOrder: 3, plannedDate: '2026-07-10', status: '進行中' },
          ],
        },
      ],
    };

    render(
      <ProjectDetail
        project={projectWithStage}
        programs={[]}
        onAddProgram={vi.fn(() => 'program-1')}
        onBack={vi.fn()}
        onDelete={vi.fn()}
        onUpdateProject={vi.fn()}
        onUpdateMilestones={onUpdateMilestones}
        tasks={[]}
        onChangeTask={vi.fn()}
        onPostponeTask={vi.fn()}
        onAddSubTask={vi.fn()}
        onDeleteTask={vi.fn()}
        notes={[]}
        onSaveNote={vi.fn()}
        specFields={[]}
      />,
    );

    expect(screen.queryByText('甘特圖')).toBeNull();
    expect(screen.getByDisplayValue('DFM Check')).toBeTruthy();
    expect(screen.queryByDisplayValue('Schematic')).toBeNull();

    // Expanding folded completed milestones reveals them
    fireEvent.click(screen.getByRole('button', { name: /顯示 2 項已完成項目/ }));
    expect(screen.getByDisplayValue('Schematic')).toBeTruthy();

    // Clicking 全數完成 marks open items done without overwriting 不適用
    fireEvent.click(screen.getByRole('button', { name: '全數完成' }));
    const updatedStage = onUpdateMilestones.mock.calls[0][1][0];
    expect(updatedStage.subMilestones.find((m: { id: string }) => m.id === 's-na').status).toBe('不適用');
    expect(updatedStage.subMilestones.find((m: { id: string }) => m.id === 's-open').status).toBe('已完成');
  });

  it('renders compact read-only header, opens edit drawer on demand, and supports switching projects via breadcrumb dropdown', () => {
    const onSelectProject = vi.fn();
    const otherProject: Project = { ...project, id: 'project-2', name: 'Project Two' };
    const projectWithStages: Project = {
      ...project,
      milestones: [
        {
          id: 'st-ko',
          name: 'Kickoff',
          groupOrder: 1,
          subMilestones: [{ id: 'k1', name: 'Sync', groupOrder: 1, status: '已完成' }],
        },
        {
          id: 'st-evt',
          name: 'EVT',
          groupOrder: 2,
          subMilestones: [{ id: 'e1', name: 'Sample', groupOrder: 1, status: '進行中' }],
        },
      ],
    };

    render(
      <ProjectDetail
        project={projectWithStages}
        allProjects={[projectWithStages, otherProject]}
        programs={[]}
        onAddProgram={vi.fn(() => 'program-1')}
        onSelectProject={onSelectProject}
        onBack={vi.fn()}
        onDelete={vi.fn()}
        onUpdateProject={vi.fn()}
        onUpdateMilestones={vi.fn()}
        tasks={[]}
        onChangeTask={vi.fn()}
        onPostponeTask={vi.fn()}
        onAddSubTask={vi.fn()}
        onDeleteTask={vi.fn()}
        notes={[]}
        onSaveNote={vi.fn()}
        specFields={[]}
      />,
    );

    expect(screen.queryByLabelText('NPI 階段進度管線')).toBeNull();
    expect(screen.getByRole('heading', { name: 'Project One' })).toBeTruthy();
    expect(screen.getByText('EVT')).toBeTruthy();

    fireEvent.change(screen.getByLabelText('快速切換專案'), { target: { value: 'project-2' } });
    expect(onSelectProject).toHaveBeenCalledWith('project-2');
  });

  it('reveals full project deletion impact counts and snapshot safety notice before confirming delete', () => {
    const onDelete = vi.fn();
    const richProject: Project = {
      ...project,
      specValues: { f1: 'PASS', f2: '1TB' },
      milestones: [
        { id: 'm1', name: 'EVT', groupOrder: 1, status: '待辦' },
        { id: 'm2', name: 'DVT', groupOrder: 2, status: '待辦' },
      ],
    };

    render(
      <ProjectDetail
        project={richProject}
        programs={[]}
        onAddProgram={vi.fn(() => 'program-1')}
        onBack={vi.fn()}
        onDelete={onDelete}
        onUpdateProject={vi.fn()}
        onUpdateMilestones={vi.fn()}
        tasks={[
          { id: 't1', projectId: 'project-1', title: 'Task 1', status: '待辦' },
          { id: 't2', projectId: 'project-1', title: 'Task 2', status: '已完成' },
        ]}
        onChangeTask={vi.fn()}
        onPostponeTask={vi.fn()}
        onAddSubTask={vi.fn()}
        onDeleteTask={vi.fn()}
        notes={[{ id: 'n1', projectId: 'project-1', content: '<p>重要備忘</p>', createdAt: '2026-12-13', updatedAt: '2026-12-13' }]}
        onSaveNote={vi.fn()}
        specFields={[
          { id: 'f1', label: 'Qual', type: '驗證狀態', order: 0 },
          { id: 'f2', label: 'Capacity', type: '文字', order: 1 },
        ]}
        linkedSampleCount={3}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: /編輯資料/ }));
    fireEvent.click(screen.getByRole('button', { name: /刪除此專案/ }));

    expect(screen.getByText(/確定要刪除專案「Project One」？/)).toBeTruthy();
    expect(screen.getByText(/自動移至「日常行政\/雜項」/)).toBeTruthy();
    expect(screen.getByText(/保留批次與流向紀錄，解除專案連結/)).toBeTruthy();
    expect(screen.getByText(/刪除前會自動留存今日快照/)).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: '確認刪除專案' }));
    expect(onDelete).toHaveBeenCalledWith('project-1');
  });

  it('filters schedule stages by incomplete and overdue states', () => {
    const stagedProject: Project = {
      ...project,
      milestones: [
        {
          id: 'st-done',
          name: 'Kickoff',
          groupOrder: 1,
          subMilestones: [{ id: 'k1', name: 'Kickoff Meeting', groupOrder: 1, plannedDate: '2025-01-01', status: '已完成' }],
        },
        {
          id: 'st-overdue',
          name: 'EVT',
          groupOrder: 2,
          subMilestones: [{ id: 'e1', name: 'EVT Build', groupOrder: 1, plannedDate: '2025-02-01', status: '進行中' }],
        },
        {
          id: 'st-future',
          name: 'MP',
          groupOrder: 3,
          subMilestones: [{ id: 'm1', name: 'MP Release', groupOrder: 1, plannedDate: '2099-05-01', status: '待辦' }],
        },
      ],
    };

    render(
      <ProjectDetail
        project={stagedProject}
        programs={[]}
        onAddProgram={vi.fn(() => 'program-1')}
        onBack={vi.fn()}
        onDelete={vi.fn()}
        onUpdateProject={vi.fn()}
        onUpdateMilestones={vi.fn()}
        tasks={[]}
        onChangeTask={vi.fn()}
        onPostponeTask={vi.fn()}
        onAddSubTask={vi.fn()}
        onDeleteTask={vi.fn()}
        notes={[]}
        onSaveNote={vi.fn()}
        specFields={[]}
      />,
    );

    // 預設全部階段都在
    expect(screen.getByDisplayValue('Kickoff')).toBeTruthy();
    expect(screen.getByDisplayValue('EVT')).toBeTruthy();
    expect(screen.getByDisplayValue('MP')).toBeTruthy();

    // 切「僅未完成」→ 隱藏已完成的 Kickoff
    fireEvent.click(screen.getByRole('button', { name: '僅未完成' }));
    expect(screen.queryByDisplayValue('Kickoff')).toBeNull();
    expect(screen.getByDisplayValue('EVT')).toBeTruthy();
    expect(screen.getByDisplayValue('MP')).toBeTruthy();

    // 切「僅逾期」→ 只顯示逾期的 EVT
    fireEvent.click(screen.getByRole('button', { name: /僅逾期/ }));
    expect(screen.queryByDisplayValue('Kickoff')).toBeNull();
    expect(screen.getByDisplayValue('EVT')).toBeTruthy();
    expect(screen.queryByDisplayValue('MP')).toBeNull();
  });
});
