import { beforeEach, describe, expect, it } from 'vitest';
import {
  applyBackupData,
  applyFullBackupData,
  clearSelectedData,
  collectBackupData,
  collectFullBackupData,
  countRealProjects,
  validateBackupData,
} from './backup';
import { clearImageMemoryCache, getImageDataUrl, putImageRecord } from './imageStore';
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

  it('packages referenced images in full backup and restores them cleanly into imageStore', async () => {
    clearImageMemoryCache();
    await putImageRecord({
      id: 'img-used-001',
      dataUrl: 'data:image/png;base64,iVBORw0KGgo=',
      name: 'diagram.png',
      mimeType: 'image/png',
      bytes: 12,
      createdAt: '2026-12-10T00:00:00.000Z',
    });
    await putImageRecord({
      id: 'img-orphan-999',
      dataUrl: 'data:image/png;base64,iVBORw0KGgo=',
      name: 'unused.png',
      mimeType: 'image/png',
      bytes: 12,
      createdAt: '2026-12-10T00:00:00.000Z',
    });

    localStorage.setItem(
      'pe-pm:' + STORAGE_KEYS.knowledgeNotes,
      JSON.stringify([
        {
          id: 'kn-1',
          categoryId: 'kc-pcb',
          title: 'PCB 圖',
          content: '<p><img data-img-id="img-used-001" alt="diagram.png"></p>',
          createdAt: '2026-12-10T00:00:00.000Z',
          updatedAt: '2026-12-10T00:00:00.000Z',
        },
      ])
    );

    const fullBackup = await collectFullBackupData();
    const images = fullBackup._images as Record<string, { id: string }>;
    expect(Object.keys(images)).toEqual(['img-used-001']); // orphan excluded

    const validation = validateBackupData(fullBackup);
    expect(validation.ok).toBe(true);
    if (validation.ok) {
      expect(validation.summary).toContainEqual({ label: '圖片', value: 1 });
    }

    // Clear and restore
    clearImageMemoryCache();
    localStorage.clear();
    expect(await getImageDataUrl('img-used-001')).toBeUndefined();

    await applyFullBackupData(fullBackup);
    expect(await getImageDataUrl('img-used-001')).toBe('data:image/png;base64,iVBORw0KGgo=');
  });

  it('clears selected modules safely while remapping orphaned tasks and pruning unreferenced images', async () => {
    clearImageMemoryCache();
    await putImageRecord({
      id: 'img-kb-1',
      dataUrl: 'data:image/png;base64,iVBORw0KGgo=',
      mimeType: 'image/png',
      bytes: 12,
      createdAt: '2026-12-10T00:00:00.000Z',
    });
    await putImageRecord({
      id: 'img-note-1',
      dataUrl: 'data:image/png;base64,iVBORw0KGgo=',
      mimeType: 'image/png',
      bytes: 12,
      createdAt: '2026-12-10T00:00:00.000Z',
    });

    localStorage.setItem(
      'pe-pm:' + STORAGE_KEYS.projects,
      JSON.stringify([{ id: 'p-1', name: 'Model A', specValues: { f1: 'PASS' } }])
    );
    localStorage.setItem('pe-pm:' + STORAGE_KEYS.programs, JSON.stringify([{ id: 'pg-1', name: 'E28' }]));
    localStorage.setItem(
      'pe-pm:' + STORAGE_KEYS.notes,
      JSON.stringify([{ id: 'n-1', projectId: 'p-1', content: '<img data-img-id="img-note-1">' }])
    );
    localStorage.setItem(
      'pe-pm:' + STORAGE_KEYS.tasks,
      JSON.stringify([{ id: 't-1', projectId: 'p-1', title: 'Check PCB' }])
    );
    localStorage.setItem(
      'pe-pm:' + STORAGE_KEYS.knowledgeNotes,
      JSON.stringify([{ id: 'kn-1', categoryId: 'kc-1', content: '<img data-img-id="img-kb-1">' }])
    );
    localStorage.setItem('pe-pm:' + STORAGE_KEYS.templates, JSON.stringify([{ id: 'tpl-1', name: 'Custom' }]));

    // 僅清除「知識庫」：img-kb-1 應被清理，專案備忘引用的 img-note-1 應保留
    await clearSelectedData(['knowledge']);
    expect(localStorage.getItem('pe-pm:' + STORAGE_KEYS.knowledgeNotes)).toBeNull();
    expect(await getImageDataUrl('img-kb-1')).toBeUndefined();
    expect(await getImageDataUrl('img-note-1')).toBeDefined();

    // 清除「專案與主控」（不勾待辦與範本）：任務自動改掛 DEFAULT_PROJECT_ID，範本保留不動
    await clearSelectedData(['projects']);
    expect(localStorage.getItem('pe-pm:' + STORAGE_KEYS.projects)).toBeNull();
    expect(localStorage.getItem('pe-pm:' + STORAGE_KEYS.programs)).toBeNull();
    expect(JSON.parse(localStorage.getItem('pe-pm:' + STORAGE_KEYS.tasks)!)).toEqual([
      { id: 't-1', projectId: DEFAULT_PROJECT_ID, title: 'Check PCB' },
    ]);
    expect(localStorage.getItem('pe-pm:' + STORAGE_KEYS.templates)).not.toBeNull();
    expect(await getImageDataUrl('img-note-1')).toBeUndefined();
  });
});
