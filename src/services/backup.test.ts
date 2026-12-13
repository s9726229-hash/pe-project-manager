import { beforeEach, describe, expect, it } from 'vitest';
import {
  applyBackupData,
  applyFullBackupData,
  applySelectedBackupData,
  clearSelectedData,
  collectBackupData,
  collectFullBackupData,
  collectSelectedBackupData,
  countRealProjects,
  extractBackupMeta,
  inspectBackupModules,
  isTemplatePackBackup,
  recordManualBackupNow,
  TEMPLATE_PACK_MODULES,
  validateBackupData,
} from './backup';
import { getBackupHealthStatus } from './autoBackup';
import { APP_VERSION } from './appMeta';
import { clearImageMemoryCache, getImageDataUrl, putImageRecord } from './imageStore';
import { PREFERENCE_KEYS, STORAGE_KEYS } from './storage';
import { DEFAULT_PROJECT_ID } from '../hooks/useProjects';
import { toProgramTaskProjectId } from './projectUtils';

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

  it('collects a template pack with only templates & specMatrix and recognizes it via inspectBackupModules', async () => {
    clearImageMemoryCache();
    await putImageRecord({
      id: 'img-kb-pack',
      dataUrl: 'data:image/png;base64,iVBORw0KGgo=',
      mimeType: 'image/png',
      bytes: 12,
      createdAt: '2026-12-13T00:00:00.000Z',
    });

    localStorage.setItem('pe-pm:' + STORAGE_KEYS.templateCategories, JSON.stringify([{ id: 'tc-1', name: 'NPI' }]));
    localStorage.setItem('pe-pm:' + STORAGE_KEYS.templates, JSON.stringify([{ id: 'tpl-1', categoryId: 'tc-1', name: 'SSD 流程', steps: [] }]));
    localStorage.setItem('pe-pm:' + STORAGE_KEYS.specSheets, JSON.stringify([{ id: 'sheet-1', name: '驗證需求' }]));
    localStorage.setItem('pe-pm:' + STORAGE_KEYS.specFields, JSON.stringify([{ id: 'f-1', label: 'PCBA Qual', type: '驗證狀態', order: 0 }]));
    localStorage.setItem('pe-pm:' + STORAGE_KEYS.projects, JSON.stringify([{ id: 'p-1', name: 'Secret Project' }]));
    localStorage.setItem('pe-pm:' + STORAGE_KEYS.tasks, JSON.stringify([{ id: 't-1', projectId: 'p-1', title: 'Secret Task' }]));
    localStorage.setItem('pe-pm:' + STORAGE_KEYS.knowledgeNotes, JSON.stringify([{ id: 'kn-1', content: '<img data-img-id="img-kb-pack">' }]));
    localStorage.setItem(PREFERENCE_KEYS.theme, 'warm-light');

    const pack = await collectSelectedBackupData(TEMPLATE_PACK_MODULES, { exportKind: 'template-pack' });

    expect(pack._exportKind).toBe('template-pack');
    expect(Object.keys(pack).sort()).toEqual([
      '_exportKind',
      '_meta',
      'specFields',
      'specSheets',
      'templateCategories',
      'templates',
    ]);
    const meta = extractBackupMeta(pack);
    expect(meta?.appVersion).toBe(APP_VERSION);
    expect(meta?.exportKind).toBe('template-pack');
    expect(validateBackupData(pack).ok).toBe(true);
    expect(isTemplatePackBackup(pack)).toBe(true);

    const modules = inspectBackupModules(pack);
    const byId = Object.fromEntries(modules.map((m) => [m.id, m]));
    expect(byId.templates.available).toBe(true);
    expect(byId.templates.detail).toContain('1 份範本');
    expect(byId.specMatrix.available).toBe(true);
    expect(byId.specMatrix.detail).toContain('1 分頁 · 1 欄');
    expect(byId.projects.available).toBe(false);
    expect(byId.tasks.available).toBe(false);
    expect(byId.samples.available).toBe(false);
    expect(byId.knowledge.available).toBe(false);
    expect(modules.length).toBe(6);
  });

  it('imports only selected template modules while preserving all other local data and images', async () => {
    clearImageMemoryCache();
    await putImageRecord({
      id: 'img-local-kb',
      dataUrl: 'data:image/png;base64,iVBORw0KGgo=',
      mimeType: 'image/png',
      bytes: 12,
      createdAt: '2026-12-13T00:00:00.000Z',
    });

    // 現有本機資料
    localStorage.setItem('pe-pm:' + STORAGE_KEYS.templates, JSON.stringify([{ id: 'tpl-old', name: 'Old Template' }]));
    localStorage.setItem('pe-pm:' + STORAGE_KEYS.specFields, JSON.stringify([{ id: 'f-old', label: 'Old Field' }]));
    localStorage.setItem('pe-pm:' + STORAGE_KEYS.projects, JSON.stringify([{ id: 'p-local', name: 'My Local Project' }]));
    localStorage.setItem('pe-pm:' + STORAGE_KEYS.tasks, JSON.stringify([{ id: 't-local', projectId: 'p-local', title: 'Local Task' }]));
    localStorage.setItem('pe-pm:' + STORAGE_KEYS.samples, JSON.stringify([{ id: 's-local', projectId: 'p-local', pcbNo: 'E28-V1' }]));
    localStorage.setItem('pe-pm:' + STORAGE_KEYS.knowledgeNotes, JSON.stringify([{ id: 'kn-local', content: '<img data-img-id="img-local-kb">' }]));
    localStorage.setItem(PREFERENCE_KEYS.theme, 'dark');

    // 外部完整備份檔（包含所有模組，但使用者僅勾選「模板」）
    const incomingBackup: Record<string, unknown> = {
      templateCategories: [{ id: 'tc-new', name: 'New Cat' }],
      templates: [{ id: 'tpl-new', categoryId: 'tc-new', name: 'New Template', steps: [] }],
      specSheets: [{ id: 'sheet-new', name: '新分頁' }],
      specFields: [{ id: 'f-new', label: 'New Field', type: '文字', order: 0, sheetId: 'sheet-new' }],
      projects: [{ id: 'p-other', name: 'Other Project' }],
      tasks: [{ id: 't-other', projectId: 'p-other', title: 'Other Task' }],
      samples: [{ id: 's-other', pcbNo: 'OTHER' }],
      knowledgeNotes: [{ id: 'kn-other', content: 'Other KB' }],
      _preferences: { theme: 'warm-light' },
    };

    const applied = await applySelectedBackupData(incomingBackup, ['templates', 'specMatrix']);
    expect(applied).toEqual(['templates', 'specMatrix']);

    // 已勾選模組被覆蓋
    expect(JSON.parse(localStorage.getItem('pe-pm:' + STORAGE_KEYS.templates)!)).toEqual(incomingBackup.templates);
    expect(JSON.parse(localStorage.getItem('pe-pm:' + STORAGE_KEYS.specSheets)!)).toEqual(incomingBackup.specSheets);
    expect(JSON.parse(localStorage.getItem('pe-pm:' + STORAGE_KEYS.specFields)!)).toEqual(incomingBackup.specFields);

    // 未勾選模組完整保留
    expect(JSON.parse(localStorage.getItem('pe-pm:' + STORAGE_KEYS.projects)!)).toEqual([{ id: 'p-local', name: 'My Local Project' }]);
    expect(JSON.parse(localStorage.getItem('pe-pm:' + STORAGE_KEYS.tasks)!)).toEqual([{ id: 't-local', projectId: 'p-local', title: 'Local Task' }]);
    expect(JSON.parse(localStorage.getItem('pe-pm:' + STORAGE_KEYS.samples)!)).toEqual([{ id: 's-local', projectId: 'p-local', pcbNo: 'E28-V1' }]);
    expect(localStorage.getItem(PREFERENCE_KEYS.theme)).toBe('dark');
    expect(await getImageDataUrl('img-local-kb')).toBe('data:image/png;base64,iVBORw0KGgo=');
  });

  it('reconciles orphaned task and sample references when importing projects without tasks/samples or vice versa', async () => {
    // 現有本機資料：專案 p-keep / p-gone，主控 pg-keep / pg-gone
    localStorage.setItem('pe-pm:' + STORAGE_KEYS.projects, JSON.stringify([{ id: 'p-keep', name: 'Keep' }, { id: 'p-gone', name: 'Gone' }]));
    localStorage.setItem('pe-pm:' + STORAGE_KEYS.programs, JSON.stringify([{ id: 'pg-keep', name: 'E28' }, { id: 'pg-gone', name: 'S12' }]));
    localStorage.setItem(
      'pe-pm:' + STORAGE_KEYS.tasks,
      JSON.stringify([
        { id: 't-keep-proj', projectId: 'p-keep', title: 'Still matches project' },
        { id: 't-keep-prog', projectId: toProgramTaskProjectId('pg-keep'), title: 'Still matches program' },
        {
          id: 't-orphan-proj',
          projectId: 'p-gone',
          title: 'Orphaned project task',
          subTasks: [{ id: 'st-1', projectId: 'p-gone', title: 'Subtask' }],
        },
        { id: 't-orphan-prog', projectId: toProgramTaskProjectId('pg-gone'), title: 'Orphaned program task' },
      ])
    );
    localStorage.setItem(
      'pe-pm:' + STORAGE_KEYS.samples,
      JSON.stringify([
        { id: 's-keep', projectId: 'p-keep', pcbNo: 'PCB-KEEP' },
        { id: 's-orphan', projectId: 'p-gone', pcbNo: 'PCB-GONE' },
      ])
    );

    // 僅匯入 projects（新專案清單僅保留 p-keep 與 pg-keep）
    await applySelectedBackupData(
      {
        projects: [{ id: 'p-keep', name: 'Keep Updated' }],
        programs: [{ id: 'pg-keep', name: 'E28' }],
        notes: [],
      },
      ['projects']
    );

    const tasksAfter = JSON.parse(localStorage.getItem('pe-pm:' + STORAGE_KEYS.tasks)!);
    expect(tasksAfter.find((t: { id: string }) => t.id === 't-keep-proj').projectId).toBe('p-keep');
    expect(tasksAfter.find((t: { id: string }) => t.id === 't-keep-prog').projectId).toBe(toProgramTaskProjectId('pg-keep'));
    expect(tasksAfter.find((t: { id: string }) => t.id === 't-orphan-proj').projectId).toBe(DEFAULT_PROJECT_ID);
    expect(tasksAfter.find((t: { id: string }) => t.id === 't-orphan-proj').subTasks[0].projectId).toBe(DEFAULT_PROJECT_ID);
    expect(tasksAfter.find((t: { id: string }) => t.id === 't-orphan-prog').projectId).toBe(DEFAULT_PROJECT_ID);

    const samplesAfter = JSON.parse(localStorage.getItem('pe-pm:' + STORAGE_KEYS.samples)!);
    expect(samplesAfter.find((s: { id: string }) => s.id === 's-keep').projectId).toBe('p-keep');
    expect(samplesAfter.find((s: { id: string }) => s.id === 's-orphan').projectId).toBeUndefined();
    expect(samplesAfter.find((s: { id: string }) => s.id === 's-orphan').pcbNo).toBe('PCB-GONE');

    // 反向測試：僅匯入 tasks（其中一筆指向不存在的專案 p-unknown）
    await applySelectedBackupData(
      {
        tasks: [
          { id: 't-valid', projectId: 'p-keep', title: 'Matches local project' },
          { id: 't-missing', projectId: 'p-unknown', title: 'Missing project' },
        ],
      },
      ['tasks']
    );
    const importedTasks = JSON.parse(localStorage.getItem('pe-pm:' + STORAGE_KEYS.tasks)!);
    expect(importedTasks).toEqual([
      { id: 't-valid', projectId: 'p-keep', title: 'Matches local project' },
      { id: 't-missing', projectId: DEFAULT_PROJECT_ID, title: 'Missing project' },
    ]);
  });

  it('imports only knowledge images and keeps existing project note images when selectively restoring knowledge', async () => {
    clearImageMemoryCache();
    await putImageRecord({
      id: 'img-local-note',
      dataUrl: 'data:image/png;base64,iVBORw0KGgo=',
      mimeType: 'image/png',
      bytes: 12,
      createdAt: '2026-12-13T00:00:00.000Z',
    });
    await putImageRecord({
      id: 'img-old-kb',
      dataUrl: 'data:image/png;base64,iVBORw0KGgo=',
      mimeType: 'image/png',
      bytes: 12,
      createdAt: '2026-12-13T00:00:00.000Z',
    });

    localStorage.setItem(
      'pe-pm:' + STORAGE_KEYS.notes,
      JSON.stringify([{ id: 'n-local', projectId: 'p-1', content: '<img data-img-id="img-local-note">' }])
    );
    localStorage.setItem(
      'pe-pm:' + STORAGE_KEYS.knowledgeNotes,
      JSON.stringify([{ id: 'kn-old', categoryId: 'kc-1', content: '<img data-img-id="img-old-kb">' }])
    );

    const incoming: Record<string, unknown> = {
      knowledgeCategories: [{ id: 'kc-new', name: 'SOP' }],
      knowledgeNotes: [{ id: 'kn-new', categoryId: 'kc-new', content: '<img data-img-id="img-new-kb">' }],
      notes: [{ id: 'n-other', projectId: 'p-other', content: '<img data-img-id="img-other-note">' }],
      _images: {
        'img-new-kb': {
          id: 'img-new-kb',
          dataUrl: 'data:image/png;base64,NEWKB==',
          mimeType: 'image/png',
          bytes: 8,
          createdAt: '2026-12-13T00:00:00.000Z',
        },
        'img-other-note': {
          id: 'img-other-note',
          dataUrl: 'data:image/png;base64,OTHERNOTE==',
          mimeType: 'image/png',
          bytes: 8,
          createdAt: '2026-12-13T00:00:00.000Z',
        },
      },
    };

    await applySelectedBackupData(incoming, ['knowledge']);

    expect(await getImageDataUrl('img-new-kb')).toBe('data:image/png;base64,NEWKB==');
    expect(await getImageDataUrl('img-local-note')).toBe('data:image/png;base64,iVBORw0KGgo=');
    expect(await getImageDataUrl('img-old-kb')).toBeUndefined();
    expect(await getImageDataUrl('img-other-note')).toBeUndefined();
  });

  it('rejects empty selective import module lists and selections absent from backup', async () => {
    const templateOnly = { templates: [{ id: 'tpl-1', name: 'SSD' }] };
    await expect(applySelectedBackupData(templateOnly, [])).rejects.toThrow();
    await expect(applySelectedBackupData(templateOnly, ['projects'])).rejects.toThrow();
  });

  it('evaluates backup health status accurately based on freshness and presence of data', async () => {
    // 尚無業務資料時不打擾
    const emptyHealth = await getBackupHealthStatus(new Date('2026-12-13T12:00:00.000Z'));
    expect(emptyHealth.needsAttention).toBe(false);

    // 有專案資料但從未備份 → 提醒
    localStorage.setItem('pe-pm:' + STORAGE_KEYS.projects, JSON.stringify([{ id: 'p-1', name: 'SSD A' }]));
    const neverBackedUp = await getBackupHealthStatus(new Date('2026-12-13T12:00:00.000Z'));
    expect(neverBackedUp.needsAttention).toBe(true);

    // 剛手動備份完 → 恢復健康
    recordManualBackupNow(new Date('2026-12-13T11:00:00.000Z'));
    const fresh = await getBackupHealthStatus(new Date('2026-12-13T12:00:00.000Z'));
    expect(fresh.needsAttention).toBe(false);

    // 超過 7 天沒備份 → 提醒
    const stale = await getBackupHealthStatus(new Date('2026-12-22T12:00:00.000Z'));
    expect(stale.needsAttention).toBe(true);
    expect(stale.reasons.some((r) => r.includes('9 天未備份'))).toBe(true);
  });
});
