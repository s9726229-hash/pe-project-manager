import { describe, expect, it } from 'vitest';
import type { Program, Project, SpecFieldDef } from '../types';
import {
  buildProgramSpans,
  groupSpecFields,
  parseSpecLine,
  sortProjectsForMatrix,
} from './specMatrixUtils';

const field = (id: string, label: string, order: number, group?: string): SpecFieldDef => ({
  id,
  label,
  type: '長文字',
  order,
  group,
});

const project = (id: string, name: string, programId: string | undefined, status: Project['status']): Project => ({
  id,
  name,
  productLine: '',
  grade: '',
  startDate: '2026-07-01',
  appliedTemplateId: '',
  status,
  owner: '',
  notes: '',
  milestones: [],
  programId,
});

describe('specMatrixUtils', () => {
  it('parses pure status words and trailing status badges cleanly', () => {
    expect(parseSpecLine('PASS')).toEqual({ prefix: '', badge: { text: 'PASS', tone: 'success' } });
    expect(parseSpecLine('Done')).toEqual({ prefix: '', badge: { text: 'Done', tone: 'success' } });
    expect(parseSpecLine('Ongoing')).toEqual({ prefix: '', badge: { text: 'Ongoing', tone: 'warning' } });
    expect(parseSpecLine('FAIL')).toEqual({ prefix: '', badge: { text: 'FAIL', tone: 'danger' } });
    expect(parseSpecLine('不需要')).toEqual({ prefix: '', badge: { text: '不需要', tone: 'muted' } });

    expect(parseSpecLine('18-Q186000023 ok')).toEqual({
      prefix: '18-Q186000023',
      badge: { text: 'ok', tone: 'success' },
    });
    expect(parseSpecLine('18-Q186000024 Ongoing')).toEqual({
      prefix: '18-Q186000024',
      badge: { text: 'Ongoing', tone: 'warning' },
    });
    expect(parseSpecLine('BGA154x8')).toEqual({ prefix: 'BGA154x8' });
  });

  it('auto-groups consecutive prefix fields (AML01/AML02) while respecting explicit groups', () => {
    const sections = groupSpecFields([
      field('f1', '料號', 0),
      field('f2', 'BOM Check', 1),
      field('f3', 'TDR確認', 2, '驗證'),
      field('f4', '安規', 3, '驗證'),
      field('f5', 'AML01 480GB', 4),
      field('f6', 'AML01 960GB', 5),
      field('f7', 'AML02 480GB', 6),
      field('f8', 'AML02 960GB', 7),
    ]);

    expect(sections.map((s) => s.title)).toEqual(['規格追蹤', '驗證', 'AML01', 'AML02']);
    expect(sections[0].items.map((i) => i.displayLabel)).toEqual(['料號', 'BOM Check']);
    expect(sections[1].items.map((i) => i.displayLabel)).toEqual(['TDR確認', '安規']);
    expect(sections[2].items.map((i) => i.displayLabel)).toEqual(['480GB', '960GB']);
    expect(sections[3].items.map((i) => i.displayLabel)).toEqual(['480GB', '960GB']);
  });

  it('sorts projects by program with active projects first and merges adjacent program spans', () => {
    const programs: Program[] = [
      { id: 'p1', name: '呆滯顆粒' },
      { id: 'p2', name: 'E28' },
    ];
    const sorted = sortProjectsForMatrix(
      [
        project('a', 'E28 Done', 'p2', '已完成'),
        project('b', 'E28 Active', 'p2', '進行中'),
        project('c', 'Idle Active', 'p1', '進行中'),
        project('d', 'Ungrouped', undefined, '進行中'),
      ],
      programs,
    );

    expect(sorted.map((p) => p.name)).toEqual(['Idle Active', 'E28 Active', 'E28 Done', 'Ungrouped']);
    expect(buildProgramSpans(sorted, programs)).toEqual([
      { key: '呆滯顆粒-0', label: '呆滯顆粒', span: 1 },
      { key: 'E28-1', label: 'E28', span: 2 },
      { key: '未歸屬-2', label: '未歸屬', span: 1 },
    ]);
  });
});
