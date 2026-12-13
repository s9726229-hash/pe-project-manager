import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import Settings from './Settings';
import { STORAGE_KEYS } from '../services/storage';
import * as autoBackup from '../services/autoBackup';

function createJsonFile(payload: Record<string, unknown>, name: string): File {
  const json = JSON.stringify(payload);
  const file = new File([json], name, { type: 'application/json' });
  if (typeof file.text !== 'function') {
    Object.defineProperty(file, 'text', { value: async () => json });
  }
  return file;
}

describe('Settings selective import and template pack export', () => {
  beforeEach(() => {
    localStorage.clear();
    vi.spyOn(autoBackup, 'getFolderBackupStatus').mockResolvedValue({ supported: false });
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it('previews modules on import, supports "僅匯入模板" preset, saves safety snapshot, and keeps unselected local data intact', async () => {
    // 既有本機業務資料與舊範本
    localStorage.setItem('pe-pm:' + STORAGE_KEYS.projects, JSON.stringify([{ id: 'p-local', name: 'Local SSD' }]));
    localStorage.setItem('pe-pm:' + STORAGE_KEYS.tasks, JSON.stringify([{ id: 't-local', projectId: 'p-local', title: 'Local Task' }]));
    localStorage.setItem('pe-pm:' + STORAGE_KEYS.templates, JSON.stringify([{ id: 'tpl-old', name: 'Old Template' }]));
    localStorage.setItem('pe-pm:' + STORAGE_KEYS.specFields, JSON.stringify([{ id: 'f-old', label: 'Old Field' }]));

    const saveSnapshotSpy = vi.spyOn(autoBackup, 'saveSafetySnapshotNow');
    const origSetTimeout = window.setTimeout.bind(window);
    const reloadTimers: number[] = [];
    vi.spyOn(window, 'setTimeout').mockImplementation(((fn: TimerHandler, delay?: number, ...args: unknown[]) => {
      if (delay === 800) {
        reloadTimers.push(delay);
        return 0 as unknown as ReturnType<typeof window.setTimeout>;
      }
      return origSetTimeout(fn, delay, ...args);
    }) as typeof window.setTimeout);

    const { container } = render(<Settings />);
    const input = container.querySelector('input[type="file"]') as HTMLInputElement;
    expect(input).not.toBeNull();

    const fullBackup = {
      templateCategories: [{ id: 'tc-new', name: 'NPI 標準' }],
      templates: [{ id: 'tpl-new', categoryId: 'tc-new', name: '新版 SSD 範本', steps: [] }],
      specSheets: [{ id: 'sheet-new', name: '驗證需求' }],
      specFields: [{ id: 'f-new', label: 'PCBA Qual', type: '驗證狀態', order: 0, sheetId: 'sheet-new' }],
      projects: [{ id: 'p-backup', name: 'Other Machine Project' }],
      tasks: [{ id: 't-backup', projectId: 'p-backup', title: 'Other Task' }],
      samples: [{ id: 's-backup', pcbNo: 'E28-V1' }],
      knowledgeNotes: [{ id: 'kn-backup', categoryId: 'kc-1', content: 'Note' }],
      _preferences: { theme: 'warm-light' },
    };

    fireEvent.change(input, { target: { files: [createJsonFile(fullBackup, 'pe-pm-backup-2026-12-13.json')] } });

    await waitFor(() => {
      expect(screen.getByText(/預覽匯入「pe-pm-backup-2026-12-13.json」/)).toBeTruthy();
    });

    // 預設全選 6 個模組
    expect(screen.getByRole('button', { name: '確認匯入（6 項）' })).toBeTruthy();

    // 點擊「僅匯入模板」預設 -> 只勾選範本與總表欄位（2 項）
    fireEvent.click(screen.getByRole('button', { name: '僅匯入模板' }));
    const confirmBtn = screen.getByRole('button', { name: '確認匯入（2 項）' });
    expect(confirmBtn).toBeTruthy();

    fireEvent.click(confirmBtn);

    await waitFor(() => {
      expect(screen.getByText('匯入成功，重新載入中...')).toBeTruthy();
    });

    expect(saveSnapshotSpy).toHaveBeenCalledTimes(1);
    expect(reloadTimers).toEqual([800]);

    // 範本與總表欄位已更新
    expect(JSON.parse(localStorage.getItem('pe-pm:' + STORAGE_KEYS.templates)!)).toEqual(fullBackup.templates);
    expect(JSON.parse(localStorage.getItem('pe-pm:' + STORAGE_KEYS.specFields)!)).toEqual(fullBackup.specFields);
    // 本機既有專案與待辦未被覆蓋
    expect(JSON.parse(localStorage.getItem('pe-pm:' + STORAGE_KEYS.projects)!)).toEqual([{ id: 'p-local', name: 'Local SSD' }]);
    expect(JSON.parse(localStorage.getItem('pe-pm:' + STORAGE_KEYS.tasks)!)).toEqual([{ id: 't-local', projectId: 'p-local', title: 'Local Task' }]);
  });

  it('recognizes a template pack file, shows the template pack badge, and disables absent modules', async () => {
    const { container } = render(<Settings />);
    const input = container.querySelector('input[type="file"]') as HTMLInputElement;

    const templatePack = {
      _exportKind: 'template-pack',
      templateCategories: [{ id: 'tc-1', name: 'NPI' }],
      templates: [{ id: 'tpl-1', categoryId: 'tc-1', name: 'SSD 流程', steps: [] }],
      specSheets: [{ id: 'sheet-1', name: '驗證需求' }],
      specFields: [{ id: 'f-1', label: 'Flash', type: '文字', order: 0, sheetId: 'sheet-1' }],
    };

    fireEvent.change(input, { target: { files: [createJsonFile(templatePack, 'pe-pm-template-pack-2026-12-13.json')] } });

    await waitFor(() => {
      expect(screen.getByText('模板包')).toBeTruthy();
    });

    // 只預設勾選檔案內包含的 2 個模組
    expect(screen.getByRole('button', { name: '確認匯入（2 項）' })).toBeTruthy();
    // 未包含的模組顯示禁用提示（6 個模組中其餘 4 個未包含）
    expect(screen.getAllByText('檔案未包含（保留現有）').length).toBe(4);
  });

  it('exports template pack with only template & specMatrix keys and supports custom export selection', async () => {
    localStorage.setItem('pe-pm:' + STORAGE_KEYS.templateCategories, JSON.stringify([{ id: 'tc-1', name: 'NPI' }]));
    localStorage.setItem('pe-pm:' + STORAGE_KEYS.templates, JSON.stringify([{ id: 'tpl-1', name: 'SSD' }]));
    localStorage.setItem('pe-pm:' + STORAGE_KEYS.specSheets, JSON.stringify([{ id: 'sheet-1', name: '驗證需求' }]));
    localStorage.setItem('pe-pm:' + STORAGE_KEYS.specFields, JSON.stringify([{ id: 'f-1', label: 'Flash' }]));
    localStorage.setItem('pe-pm:' + STORAGE_KEYS.projects, JSON.stringify([{ id: 'p-1', name: 'Private Project' }]));

    const downloaded: Array<{ filename: string; text: string }> = [];
    const blobMap = new Map<string, Blob>();
    let seq = 0;

    const origCreateObjectURL = URL.createObjectURL;
    const origRevokeObjectURL = URL.revokeObjectURL;
    const createObjectURLMock = vi.fn((blob: Blob) => {
      const url = `blob:test-${++seq}`;
      blobMap.set(url, blob);
      return url;
    });
    URL.createObjectURL = createObjectURLMock as unknown as typeof URL.createObjectURL;
    URL.revokeObjectURL = vi.fn() as unknown as typeof URL.revokeObjectURL;

    try {
      const origClick = HTMLAnchorElement.prototype.click;
      vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
        const blob = blobMap.get(this.href);
        if (blob) {
          const reader = new FileReader();
          reader.onload = () => {
            downloaded.push({ filename: this.download, text: String(reader.result) });
          };
          reader.readAsText(blob);
        } else {
          origClick.call(this);
        }
      });

      render(<Settings />);

      // 1. 點「匯出模板包」
      fireEvent.click(screen.getByRole('button', { name: '匯出模板包' }));

      await waitFor(() => {
        expect(downloaded.length).toBe(1);
      });
      expect(createObjectURLMock).toHaveBeenCalled();
      expect(downloaded[0].filename).toMatch(/^pe-pm-template-pack-\d{4}-\d{2}-\d{2}\.json$/);
      const parsedPack = JSON.parse(downloaded[0].text);
      expect(parsedPack._exportKind).toBe('template-pack');
      expect(parsedPack.templates).toEqual([{ id: 'tpl-1', name: 'SSD' }]);
      expect(parsedPack.specFields).toEqual([{ id: 'f-1', label: 'Flash' }]);
      expect(parsedPack.projects).toBeUndefined();

      // 2. 展開「自訂匯出」並加選「專案、主控與備忘」匯出局部備份
      fireEvent.click(screen.getByRole('button', { name: /自訂匯出/ }));
      expect(screen.getByText('勾選要匯出的模組')).toBeTruthy();

      // 預設已勾選 2 項（範本與總表欄位），再加選專案（取第一個出現在自訂匯出區的 checkbox）
      const projectCheckboxes = screen.getAllByRole('checkbox', { name: /專案、主控與備忘/ });
      fireEvent.click(projectCheckboxes[0]);

      fireEvent.click(screen.getByRole('button', { name: '匯出已勾選（3 項）' }));

      await waitFor(() => {
        expect(downloaded.length).toBe(2);
      });
      expect(downloaded[1].filename).toMatch(/^pe-pm-partial-backup-\d{4}-\d{2}-\d{2}\.json$/);
      const parsedPartial = JSON.parse(downloaded[1].text);
      expect(parsedPartial.projects).toEqual([{ id: 'p-1', name: 'Private Project' }]);
      expect(parsedPartial.templates).toEqual([{ id: 'tpl-1', name: 'SSD' }]);
      expect(parsedPartial._meta?.appVersion).toBeTruthy();
    } finally {
      URL.createObjectURL = origCreateObjectURL;
      URL.revokeObjectURL = origRevokeObjectURL;
    }
  });

  it('shows backup metadata in import preview and shows snapshot count diff preview before restoring', async () => {
    localStorage.setItem('pe-pm:' + STORAGE_KEYS.projects, JSON.stringify([{ id: 'p-1', name: 'Current A' }, { id: 'p-2', name: 'Current B' }]));
    localStorage.setItem(
      'pe-pm:snapshots',
      JSON.stringify([
        {
          date: '2026-12-10',
          savedAt: '2026-12-10T09:30:00.000Z',
          data: {
            projects: [{ id: 'p-1', name: 'Old A' }],
            tasks: [],
            knowledgeNotes: [],
          },
        },
      ])
    );

    const { container } = render(<Settings />);

    // 1. 匯入含 _meta 的備份檔顯示版本與匯出時間
    const input = container.querySelector('input[type="file"]') as HTMLInputElement;
    const backupWithMeta = {
      _meta: { appVersion: 'v1.18', schemaVersion: 1, exportedAt: '2026-12-13T10:15:00.000Z', exportKind: 'full' },
      projects: [{ id: 'p-1', name: 'Imported' }],
    };
    fireEvent.change(input, { target: { files: [createJsonFile(backupWithMeta, 'meta-backup.json')] } });

    await waitFor(() => {
      expect(screen.getByText(/版本 v1.18/)).toBeTruthy();
    });

    // 2. 點擊快照「還原」展開現況 vs 快照差異預覽
    fireEvent.click(screen.getByRole('button', { name: '還原' }));
    expect(screen.getByText(/確認以 2026-12-10 快照完全取代目前本機資料？/)).toBeTruthy();
    expect(screen.getByRole('button', { name: '確認覆蓋還原' })).toBeTruthy();
  });
});
