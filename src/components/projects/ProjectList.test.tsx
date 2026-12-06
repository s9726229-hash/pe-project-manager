import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Program, Project } from '../../types';
import ProjectList from './ProjectList';

const program: Program = { id: 'e28', name: 'E28' };

const project = (overrides: Partial<Project> = {}): Project => ({
  id: 'e28-child',
  name: 'E28 Child Project',
  productLine: 'Platform and Systems',
  grade: 'A',
  startDate: '2026-01-01',
  appliedTemplateId: '',
  status: '' as Project['status'],
  owner: '',
  notes: 'Retain this note',
  programId: 'e28',
  milestones: [{
    id: 'gate',
    name: 'Gate 1',
    groupOrder: 1,
    subMilestones: [{ id: 'review', name: 'Design Review', groupOrder: 1, plannedDate: '2026-01-10', status: '' as never }],
  }],
  ...overrides,
});

describe('ProjectList program groups', () => {
  afterEach(cleanup);

  it('shows a default-expanded group with summary metrics and two-line current stage', () => {
    render(
      <ProjectList
        projects={[project()]}
        programs={[program]}
        onOpen={vi.fn()}
        onNewProject={vi.fn()}
        onDelete={vi.fn()}
      />,
    );

    expect(screen.getByRole('button', { name: /E28.*1.*0%.*1/ }).getAttribute('aria-expanded')).toBe('true');
    expect(screen.getByText('E28 Child Project')).toBeTruthy();
    expect(screen.getByText('Platform and Systems').className).toContain('whitespace-normal');
    expect(screen.getByText('Gate 1')).toBeTruthy();
    expect(screen.getByText('Next: Design Review')).toBeTruthy();
  });

  it('hides child rows while retaining the accessible program summary when collapsed', async () => {
    const user = userEvent.setup();
    render(
      <ProjectList
        projects={[project()]}
        programs={[program]}
        onOpen={vi.fn()}
        onNewProject={vi.fn()}
        onDelete={vi.fn()}
      />,
    );

    const toggle = screen.getByRole('button', { name: /E28.*1.*0%.*1/ });
    await user.click(toggle);

    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    expect(screen.queryByText('E28 Child Project')).toBeNull();
    expect(toggle.getAttribute('aria-label')).toMatch(/E28.*1.*0%.*1/);
  });

  it('lets users manage, rename, and delete programs including empty ones', async () => {
    const user = userEvent.setup();
    const onRenameProgram = vi.fn();
    const onDeleteProgram = vi.fn();
    render(
      <ProjectList
        projects={[project()]}
        programs={[program, { id: 'empty-ctl', name: 'Unused CTL' }]}
        onOpen={vi.fn()}
        onNewProject={vi.fn()}
        onDelete={vi.fn()}
        onRenameProgram={onRenameProgram}
        onDeleteProgram={onDeleteProgram}
      />,
    );

    await user.click(screen.getByRole('button', { name: /管理主控\/Other/ }));
    expect(screen.getByDisplayValue('Unused CTL')).toBeTruthy();

    await user.click(screen.getByRole('button', { name: '刪除主控 Unused CTL' }));
    await user.click(screen.getByRole('button', { name: '確認刪除' }));
    expect(onDeleteProgram).toHaveBeenCalledWith('empty-ctl');
  });

  it('reports 0 at-risk projects when milestones are scheduled well into the future', () => {
    render(
      <ProjectList
        projects={[
          project({
            status: '進行中',
            milestones: [{
              id: 'future-gate',
              name: 'MP',
              groupOrder: 1,
              subMilestones: [{ id: 'mp-leaf', name: 'Final Signoff', groupOrder: 1, plannedDate: '2099-12-31', status: '待辦' }],
            }],
          }),
        ]}
        programs={[program]}
        onOpen={vi.fn()}
        onNewProject={vi.fn()}
        onDelete={vi.fn()}
      />,
    );

    expect(screen.getByRole('button', { name: /E28.*1.*0%.*0 個風險中/ })).toBeTruthy();
  });
});
