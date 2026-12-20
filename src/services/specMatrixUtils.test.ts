import { describe, expect, it } from 'vitest';
import type { Program, Project, SpecFieldDef } from '../types';
import {
  buildProgramSpans,
  buildSpecMatrixCsv,
  consolidateFieldsByGroup,
  formatVerificationCell,
  groupSpecFields,
  isAttentionSpecValue,
  isMeaningfulSpecValue,
  normalizeSpecFieldType,
  parseSpecLine,
  parseVerificationCell,
  sortProjectsForMatrix,
  stringifySpecValue,
  stripGroupPrefix,
} from './specMatrixUtils';

const field = (id: string, label: string, order: number, group?: string): SpecFieldDef => ({
  id,
  label,
  type: '文字',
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

  it('merges non-adjacent fields sharing the same explicit group and strips redundant group prefix', () => {
    const sections = groupSpecFields([
      field('f1', 'PCB料號', 0),
      field('f2', 'AML01 PCBA Approve 480GB', 1, 'AML01'),
      field('f3', 'AML02 PCBA Approve 480GB', 2, 'AML02'),
      field('f4', 'AML01 Reliability 960GB', 3, ' AML01 '),
      field('f5', 'AML02 PCBA Approve 1920GB', 4, 'AML02'),
      field('f6', '備用項', 5),
    ]);

    expect(sections.map((s) => s.title)).toEqual(['規格追蹤', 'AML01', 'AML02']);
    expect(sections[0].items.map((i) => i.displayLabel)).toEqual(['PCB料號', '備用項']);
    expect(sections[1].items.map((i) => i.displayLabel)).toEqual(['PCBA Approve 480GB', 'Reliability 960GB']);
    expect(sections[2].items.map((i) => i.displayLabel)).toEqual(['PCBA Approve 480GB', 'PCBA Approve 1920GB']);
    expect(stripGroupPrefix('AML01', 'AML01')).toBe('AML01');
  });

  it('consolidates fields into contiguous group blocks with normalized order', () => {
    const consolidated = consolidateFieldsByGroup([
      field('f1', 'A', 0),
      field('f2', 'B', 1, 'AML01'),
      field('f3', 'C', 2, 'AML02'),
      field('f4', 'D', 3, 'AML01'),
      field('f5', 'E', 4),
    ]);

    expect(consolidated.map((f) => [f.id, f.group ?? '', f.order])).toEqual([
      ['f1', '', 0],
      ['f5', '', 1],
      ['f2', 'AML01', 2],
      ['f4', 'AML01', 3],
      ['f3', 'AML02', 4],
    ]);
  });

  it('parses and formats verification status cells and normalizes legacy field types', () => {
    expect(parseVerificationCell('PASS')).toEqual({ status: 'PASS', note: '' });
    expect(parseVerificationCell('ok')).toEqual({ status: 'PASS', note: '' });
    expect(parseVerificationCell('Ongoing\nT1553 / REL2607035')).toEqual({
      status: 'Ongoing',
      note: 'T1553 / REL2607035',
    });
    expect(parseVerificationCell('REL2612006 Ongoing')).toEqual({
      status: 'Ongoing',
      note: 'REL2612006',
    });
    expect(parseVerificationCell('T1553 / REL2607035')).toEqual({
      status: '',
      note: 'T1553 / REL2607035',
    });
    expect(isMeaningfulSpecValue('')).toBe(false);
    expect(isMeaningfulSpecValue('N/A')).toBe(false);
    expect(isMeaningfulSpecValue('不需要')).toBe(false);
    expect(isMeaningfulSpecValue('PASS')).toBe(true);
    expect(isMeaningfulSpecValue('Ongoing\nREL001')).toBe(true);
    expect(formatVerificationCell('PASS', 'REL2607035')).toBe('PASS\nREL2607035');
    expect(formatVerificationCell('待測', '')).toBe('待測');
    expect(formatVerificationCell('', '純備註')).toBe('純備註');
    expect(stringifySpecValue(['line 1', 'line 2'])).toBe('line 1\nline 2');
    expect(normalizeSpecFieldType('長文字')).toBe('文字');
    expect(normalizeSpecFieldType('清單')).toBe('文字');
    expect(normalizeSpecFieldType('驗證狀態')).toBe('驗證狀態');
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

  it('detects attention verification values and builds UTF-8 BOM CSV with escaped cells', () => {
    expect(isAttentionSpecValue('Ongoing\nT1553')).toBe(true);
    expect(isAttentionSpecValue('FAIL')).toBe(true);
    expect(isAttentionSpecValue('待測')).toBe(true);
    expect(isAttentionSpecValue('PASS\nREL001')).toBe(false);
    expect(isAttentionSpecValue('N/A')).toBe(false);
    expect(isAttentionSpecValue('')).toBe(false);

    const programs: Program[] = [{ id: 'pg1', name: 'E28' }];
    const p1: Project = {
      ...project('p1', 'U.2', 'pg1', '進行中'),
      productLine: 'Q3010284',
      grade: 'DC',
      owner: 'WJ',
      notes: 'Dell',
      specValues: { f1: 'Ongoing\nREL "123", note' },
    };
    const sections = groupSpecFields([field('f1', 'AML01 480GB', 0, 'AML01')]);
    const csv = buildSpecMatrixCsv([p1], sections, programs);

    expect(csv.startsWith('\uFEFF')).toBe(true);
    expect(csv).toContain('主控,E28');
    expect(csv).toContain('專案機種,U.2 (Dell)');
    expect(csv).toContain('PCB板號,Q3010284');
    expect(csv).toContain('AML01 - 480GB,"Ongoing\nREL ""123"", note"');
  });
});
