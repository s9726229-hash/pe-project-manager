import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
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
});
