import { beforeEach, describe, expect, it } from 'vitest';
import {
  applyBackupData,
  collectBackupData,
  countRealProjects,
  validateBackupData,
} from './backup';
import { PREFERENCE_KEYS, STORAGE_KEYS } from './storage';
import { DEFAULT_PROJECT_ID } from '../hooks/useProjects';

describe('backup service', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('rejects empty objects, primitives, and malformed domain fields', () => {
    expect(validateBackupData(null).ok).toBe(false);
    expect(validateBackupData([]).ok).toBe(false);
    expect(validateBackupData({}).ok).toBe(false);
    expect(validateBackupData({ unrelated: [1, 2] }).ok).toBe(false);
    expect(validateBackupData({ projects: {} }).ok).toBe(false);
    expect(validateBackupData({ projects: [], _preferences: { theme: 'neon' } }).ok).toBe(false);
  });

  it('collects and restores domain keys and UI preferences while clearing stale keys', () => {
    localStorage.setItem('pe-pm:' + STORAGE_KEYS.projects, JSON.stringify([
      { id: DEFAULT_PROJECT_ID, name: '日常行政/雜項' },
      { id: 'p-1', name: 'Model A' },
    ]));
    localStorage.setItem('pe-pm:' + STORAGE_KEYS.tasks, JSON.stringify([{ id: 't-1', title: 'Test' }]));
    localStorage.setItem('pe-pm:' + STORAGE_KEYS.specFields, JSON.stringify([{ id: 'f-1', label: 'Flash' }]));
    localStorage.setItem(PREFERENCE_KEYS.theme, 'warm-light');
    localStorage.setItem(PREFERENCE_KEYS.projectListColWidths, JSON.stringify(['20%', '10%']));

    const snapshot = collectBackupData();
    expect(snapshot._preferences).toEqual({
      theme: 'warm-light',
      projectListColWidths: ['20%', '10%'],
    });

    // Simulate an older backup that has no specFields key
    const olderBackup: Record<string, unknown> = {
      projects: [{ id: 'p-old', name: 'Old Model' }],
      tasks: [],
      _preferences: { theme: 'dark' },
    };

    applyBackupData(olderBackup);

    expect(JSON.parse(localStorage.getItem('pe-pm:' + STORAGE_KEYS.projects)!)).toEqual([
      { id: 'p-old', name: 'Old Model' },
    ]);
    expect(localStorage.getItem('pe-pm:' + STORAGE_KEYS.specFields)).toBeNull();
    expect(localStorage.getItem(PREFERENCE_KEYS.theme)).toBe('dark');
  });

  it('counts real projects excluding DEFAULT_PROJECT_ID without off-by-one errors', () => {
    expect(countRealProjects([])).toBe(0);
    expect(countRealProjects([{ id: DEFAULT_PROJECT_ID }])).toBe(0);
    expect(countRealProjects([{ id: 'p-1' }, { id: 'p-2' }])).toBe(2);
    expect(countRealProjects([{ id: DEFAULT_PROJECT_ID }, { id: 'p-1' }])).toBe(1);
  });

  it('remains backward compatible when importing older backups containing legacy cases/documents keys', () => {
    const legacyBackup: Record<string, unknown> = {
      projects: [{ id: 'p-legacy', name: 'Legacy Model' }],
      tasks: [],
      cases: [{ id: 'c-1', name: 'Old ECN' }],
      documents: [{ id: 'd-1', title: 'Old Meeting' }],
    };

    const result = validateBackupData(legacyBackup);
    expect(result.ok).toBe(true);
    applyBackupData(legacyBackup);
    expect(JSON.parse(localStorage.getItem('pe-pm:' + STORAGE_KEYS.projects)!)).toEqual([
      { id: 'p-legacy', name: 'Legacy Model' },
    ]);
  });
});
