import { act, renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import { useSpecFields } from './useSpecFields';
import { saveToStorage, STORAGE_KEYS } from '../services/storage';
import type { SpecFieldDef } from '../types';

function seed(fields: SpecFieldDef[]) {
  saveToStorage(STORAGE_KEYS.specFields, fields);
}

describe('useSpecFields group and reorder operations', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('inserts new fields at the end of their target group instead of the global tail', () => {
    seed([
      { id: 'f1', label: '料號', type: '文字', order: 0 },
      { id: 'f2', label: 'AML01 480GB', type: '文字', order: 1, group: 'AML01' },
      { id: 'f3', label: 'AML02 480GB', type: '文字', order: 2, group: 'AML02' },
    ]);

    const { result } = renderHook(() => useSpecFields());
    act(() => {
      result.current.addField('AML01 960GB', '文字', 'AML01');
    });

    expect(result.current.fields.map((f) => [f.label, f.group ?? '', f.order])).toEqual([
      ['料號', '', 0],
      ['AML01 480GB', 'AML01', 1],
      ['AML01 960GB', 'AML01', 2],
      ['AML02 480GB', 'AML02', 3],
    ]);
  });

  it('moves field into target group on setFieldGroup and supports moving entire groups', () => {
    seed([
      { id: 'f1', label: '料號', type: '文字', order: 0 },
      { id: 'f2', label: 'AML01 480GB', type: '文字', order: 1, group: 'AML01' },
      { id: 'f3', label: 'AML02 480GB', type: '文字', order: 2, group: 'AML02' },
      { id: 'f4', label: 'Thermal', type: '文字', order: 3 },
    ]);

    const { result } = renderHook(() => useSpecFields());
    act(() => {
      result.current.setFieldGroup('f4', 'AML01');
    });
    expect(result.current.fields.map((f) => [f.id, f.group ?? ''])).toEqual([
      ['f1', ''],
      ['f2', 'AML01'],
      ['f4', 'AML01'],
      ['f3', 'AML02'],
    ]);

    act(() => {
      result.current.moveGroup('AML02', 'up');
    });
    expect(result.current.fields.map((f) => [f.id, f.group ?? ''])).toEqual([
      ['f1', ''],
      ['f3', 'AML02'],
      ['f2', 'AML01'],
      ['f4', 'AML01'],
    ]);
  });

  it('reorders fields within a group and across groups via reorderField', () => {
    seed([
      { id: 'f1', label: 'A', type: '文字', order: 0, group: 'G1' },
      { id: 'f2', label: 'B', type: '文字', order: 1, group: 'G1' },
      { id: 'f3', label: 'C', type: '文字', order: 2, group: 'G2' },
    ]);

    const { result } = renderHook(() => useSpecFields());
    act(() => {
      result.current.reorderField('f3', 'G1', 'f2', 'before');
    });

    expect(result.current.fields.map((f) => [f.id, f.group ?? ''])).toEqual([
      ['f1', 'G1'],
      ['f3', 'G1'],
      ['f2', 'G1'],
    ]);
  });

  it('duplicates a group replacing its prefix and renames/merges groups cleanly', () => {
    seed([
      { id: 'f1', label: 'AML01 480GB', type: '文字', order: 0, group: 'AML01' },
      { id: 'f2', label: 'AML01 960GB', type: '文字', order: 1, group: 'AML01' },
    ]);

    const { result } = renderHook(() => useSpecFields());
    act(() => {
      result.current.duplicateGroup('AML01', 'AML02');
    });
    expect(result.current.fields.map((f) => [f.label, f.group])).toEqual([
      ['AML01 480GB', 'AML01'],
      ['AML01 960GB', 'AML01'],
      ['AML02 480GB', 'AML02'],
      ['AML02 960GB', 'AML02'],
    ]);

    act(() => {
      result.current.renameGroup('AML02', 'AML01');
    });
    expect(result.current.fields.every((f) => f.group === 'AML01')).toBe(true);
    expect(result.current.fields).toHaveLength(4);
  });

  it('adds batch fields in order within target group', () => {
    seed([{ id: 'f1', label: '料號', type: '文字', order: 0 }]);

    const { result } = renderHook(() => useSpecFields());
    act(() => {
      result.current.addFieldsBatch(
        [{ label: 'AML01 480GB' }, { label: 'AML01 960GB' }, { label: 'AML01 1920GB' }],
        'AML01'
      );
    });

    expect(result.current.fields.map((f) => [f.label, f.group ?? ''])).toEqual([
      ['料號', ''],
      ['AML01 480GB', 'AML01'],
      ['AML01 960GB', 'AML01'],
      ['AML01 1920GB', 'AML01'],
    ]);
  });
});
