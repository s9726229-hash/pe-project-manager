import { describe, expect, it } from 'vitest';
import {
  extractProgramIdFromTaskProjectId,
  formatProjectFullLabel,
  formatProjectShortLabel,
  resolveTaskScopeLabel,
  toProgramTaskProjectId,
} from './projectUtils';
import { DEFAULT_PROJECT_ID } from '../hooks/useProjects';
import type { Program, Project } from '../types';

const programs: Program[] = [{ id: 'p-e28', name: 'E28' }];

const makeProject = (overrides: Partial<Project>): Project => ({
  id: 'proj-1',
  name: 'M.2 2280-D5-M-H1',
  productLine: '',
  grade: '',
  startDate: '2026-07-01',
  appliedTemplateId: '',
  status: '進行中',
  owner: '',
  notes: '',
  milestones: [],
  ...overrides,
});

describe('projectUtils', () => {
  it('appends concise notes and program prefix to distinguish duplicate project names', () => {
    const hp = makeProject({ programId: 'p-e28', notes: 'HP' });
    const neutral = makeProject({ programId: 'p-e28', notes: '中性' });
    const plain = makeProject({ name: 'Alpha', notes: '' });

    expect(formatProjectShortLabel(hp)).toBe('M.2 2280-D5-M-H1 (HP)');
    expect(formatProjectFullLabel(hp, programs)).toBe('E28 · M.2 2280-D5-M-H1 (HP)');
    expect(formatProjectFullLabel(neutral, programs)).toBe('E28 · M.2 2280-D5-M-H1 (中性)');
    expect(formatProjectFullLabel(plain, programs)).toBe('Alpha');
  });

  it('resolves program-level, project-level, and default misc task scopes cleanly', () => {
    const progKey = toProgramTaskProjectId('p-e28');
    expect(extractProgramIdFromTaskProjectId(progKey)).toBe('p-e28');
    expect(extractProgramIdFromTaskProjectId('proj-1')).toBeNull();

    const projects = [makeProject({ id: 'proj-1', programId: 'p-e28', notes: 'HP' })];
    expect(resolveTaskScopeLabel(DEFAULT_PROJECT_ID, projects, programs)).toBe('日常行政/雜項');
    expect(resolveTaskScopeLabel(progKey, projects, programs)).toBe('主控：E28');
    expect(resolveTaskScopeLabel('proj-1', projects, programs)).toBe('E28 · M.2 2280-D5-M-H1 (HP)');
  });
});
