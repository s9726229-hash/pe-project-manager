import { describe, expect, it } from 'vitest';
import { globalSearch } from './search';
import { DEFAULT_PROJECT_ID } from '../hooks/useProjects';
import type { Project } from '../types';

const makeProject = (overrides: Partial<Project>): Project => ({
  id: 'p-1',
  name: 'Alpha',
  productLine: 'PCB-01',
  grade: '工規',
  startDate: '2026-07-01',
  appliedTemplateId: '',
  status: '進行中',
  owner: '',
  notes: '',
  milestones: [],
  ...overrides,
});

describe('globalSearch', () => {
  it('excludes the virtual default-misc-project from project results', () => {
    const results = globalSearch('日常', {
      projects: [
        makeProject({ id: DEFAULT_PROJECT_ID, name: '日常行政/雜項' }),
        makeProject({ id: 'p-1', name: '日常測試機' }),
      ],
      programs: [],
      tasks: [],
      notes: [],
      knowledgeNotes: [],
      knowledgeCategories: [],
    });

    expect(results).toHaveLength(1);
    expect(results[0].id).toBe('p-1');
  });

  it('strips HTML from notes cleanly and returns matching notes', () => {
    const results = globalSearch('重要', {
      projects: [makeProject({ id: 'p-1', name: 'Model X' })],
      programs: [],
      tasks: [],
      notes: [
        {
          id: 'n-1',
          projectId: 'p-1',
          content: '<p>這是<strong>重要</strong>備忘</p>',
          createdAt: '2026-07-01T00:00:00Z',
          updatedAt: '2026-07-01T00:00:00Z',
        },
      ],
      knowledgeNotes: [],
      knowledgeCategories: [],
    });

    expect(results).toHaveLength(1);
    expect(results[0]).toMatchObject({ kind: 'note', title: '這是重要備忘', projectId: 'p-1' });
  });

  it('matches projects by program name, specValues, and milestones, and tasks by blocker/notes', () => {
    const data = {
      projects: [
        makeProject({
          id: 'p-1',
          name: 'M2-2280',
          programId: 'prog-e28',
          specValues: { flash: 'Kioxia BiCS8', checklist: ['AEC-Q100', 'ESD PASS'] },
          milestones: [{ id: 'm-1', name: 'DVT可靠性', groupOrder: 1, owner: 'Kevin', status: '待辦' }],
        }),
      ],
      programs: [{ id: 'prog-e28', name: 'E28' }],
      tasks: [
        {
          id: 't-1',
          projectId: 'p-1',
          title: 'Follow up vendor',
          blocker: '等待樣品報關',
          notes: '已發信給採購',
          source: 'Mail 彭鎮岳',
          externalRef: 'short:127',
          waitingOn: 'other' as const,
          status: '待辦' as const,
        },
      ],
      notes: [],
      knowledgeNotes: [],
      knowledgeCategories: [],
    };

    expect(globalSearch('E28', data)[0]).toMatchObject({ kind: 'project', id: 'p-1' });
    expect(globalSearch('BiCS8', data)[0]).toMatchObject({ kind: 'project', id: 'p-1' });
    expect(globalSearch('AEC-Q100', data)[0]).toMatchObject({ kind: 'project', id: 'p-1' });
    expect(globalSearch('Kevin', data)[0]).toMatchObject({ kind: 'project', id: 'p-1' });
    expect(globalSearch('報關', data)[0]).toMatchObject({ kind: 'task', id: 't-1' });
    expect(globalSearch('採購', data)[0]).toMatchObject({ kind: 'task', id: 't-1' });
    expect(globalSearch('#127', data)[0]).toMatchObject({ kind: 'task', id: 't-1' });
    expect(globalSearch('彭鎮岳', data)[0]).toMatchObject({ kind: 'task', id: 't-1' });
    expect(globalSearch('#127', data)[0].subtitle).toContain('#127');
    expect(globalSearch('#127', data)[0].subtitle).toContain('等對方');
  });
});
