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

    fireEvent.change(screen.getByLabelText('啟動日'), { target: { value: '2026-07-10' } });
    expect(onUpdateProject).toHaveBeenCalledWith('project-1', { startDate: '2026-07-10' });
    expect(screen.getByRole('button', { name: '重算排程' })).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: '重算排程' }));
    expect(onUpdateMilestones).toHaveBeenCalledWith('project-1', [
      expect.objectContaining({ id: 'm-1', plannedStartDate: '2026-07-10', plannedDate: '2026-07-12' }),
    ]);
  });
});
