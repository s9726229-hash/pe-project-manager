import { PREFERENCE_KEYS, STORAGE_KEYS } from './storage';
import { localTodayIso } from './dateUtils';
import { DEFAULT_PROJECT_ID } from '../hooks/useProjects';
import { extractReferencedImageIds } from './richText';
import {
  clearAllImages,
  exportReferencedImages,
  importImagesMap,
  pruneUnreferencedImages,
  type StoredImage,
} from './imageStore';

export interface BackupCountSummary {
  label: string;
  value: number;
}

export interface BackupPreferences {
  theme?: string;
  projectListColWidths?: string[];
}

export interface BackupValidationOk {
  ok: true;
  data: Record<string, unknown>;
  summary: BackupCountSummary[];
}

export interface BackupValidationError {
  ok: false;
  error: string;
}

export type BackupValidationResult = BackupValidationOk | BackupValidationError;

const VALID_STORAGE_KEYS = new Set<string>(Object.values(STORAGE_KEYS));
// 舊版備份檔可能仍包含已下架的 cases / documents 欄位，驗證時放行以維持向下相容。
const LEGACY_STORAGE_KEYS = new Set<string>(['cases', 'documents']);
const VALID_THEMES = new Set(['dark', 'warm-light', 'warm-brown']);

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function countRealProjects(projects: unknown): number {
  if (!Array.isArray(projects)) return 0;
  return projects.filter((item) => {
    if (!isPlainObject(item)) return true;
    return item.id !== DEFAULT_PROJECT_ID;
  }).length;
}

export function summarizeBackupData(data: Record<string, unknown>): BackupCountSummary[] {
  const countArray = (key: string) => (Array.isArray(data[key]) ? data[key].length : 0);
  const summary: BackupCountSummary[] = [
    { label: '專案', value: countRealProjects(data.projects) },
    { label: '待辦', value: countArray('tasks') },
    { label: '知識庫', value: countArray('knowledgeNotes') },
  ];
  const sampleCount = countArray('samples');
  if (sampleCount > 0) summary.push({ label: '樣品', value: sampleCount });
  if (isPlainObject(data._images)) {
    const imgCount = Object.keys(data._images).length;
    if (imgCount > 0) summary.push({ label: '圖片', value: imgCount });
  }
  return summary;
}

export function validateBackupData(raw: unknown): BackupValidationResult {
  if (!isPlainObject(raw)) {
    return { ok: false, error: '備份檔內容必須是 JSON 物件。' };
  }

  const matchedKeys = Object.keys(raw).filter((key) => VALID_STORAGE_KEYS.has(key) || LEGACY_STORAGE_KEYS.has(key));
  if (matchedKeys.length === 0) {
    return { ok: false, error: '找不到任何可識別的備份資料欄位，請確認是否選錯檔案。' };
  }

  for (const key of matchedKeys) {
    if (!Array.isArray(raw[key])) {
      return { ok: false, error: `欄位「${key}」格式異常（預期為陣列），已取消匯入以避免損壞資料。` };
    }
  }

  if ('_preferences' in raw && raw._preferences !== undefined) {
    if (!isPlainObject(raw._preferences)) {
      return { ok: false, error: '偏好設定欄位格式異常，已取消匯入。' };
    }
    const { theme, projectListColWidths } = raw._preferences;
    if (theme !== undefined && (typeof theme !== 'string' || !VALID_THEMES.has(theme))) {
      return { ok: false, error: '備份檔的主題設定值無法識別。' };
    }
    if (
      projectListColWidths !== undefined &&
      (!Array.isArray(projectListColWidths) || !projectListColWidths.every((w) => typeof w === 'string'))
    ) {
      return { ok: false, error: '備份檔的欄寬設定格式異常。' };
    }
  }

  if ('_images' in raw && raw._images !== undefined) {
    if (!isPlainObject(raw._images)) {
      return { ok: false, error: '備份檔的圖片欄位格式異常，已取消匯入。' };
    }
    for (const entry of Object.values(raw._images)) {
      if (
        !isPlainObject(entry) ||
        typeof entry.id !== 'string' ||
        typeof entry.dataUrl !== 'string' ||
        !entry.dataUrl.startsWith('data:image/')
      ) {
        return { ok: false, error: '備份檔內含無法識別的圖片資料，已取消匯入。' };
      }
    }
  }

  return { ok: true, data: raw, summary: summarizeBackupData(raw) };
}

/** 收集所有資料，匯出/自動備份/快照共用同一種格式，可互相還原。 */
export function collectBackupData(): Record<string, unknown> {
  const data: Record<string, unknown> = {};
  for (const key of Object.values(STORAGE_KEYS)) {
    const raw = localStorage.getItem('pe-pm:' + key);
    if (raw !== null) {
      try { data[key] = JSON.parse(raw); } catch { /* skip corrupted key */ }
    }
  }

  const prefs: BackupPreferences = {};
  const theme = localStorage.getItem(PREFERENCE_KEYS.theme);
  if (theme && VALID_THEMES.has(theme)) {
    prefs.theme = theme;
  }
  const rawWidths = localStorage.getItem(PREFERENCE_KEYS.projectListColWidths);
  if (rawWidths !== null) {
    try {
      const parsed = JSON.parse(rawWidths);
      if (Array.isArray(parsed) && parsed.every((w) => typeof w === 'string')) {
        prefs.projectListColWidths = parsed;
      }
    } catch { /* ignore invalid widths */ }
  }
  if (Object.keys(prefs).length > 0) {
    data._preferences = prefs;
  }

  return data;
}

function collectReferencedImageIdsFromData(data: Record<string, unknown>): Set<string> {
  const ids = new Set<string>();
  const scanArray = (arr: unknown) => {
    if (!Array.isArray(arr)) return;
    for (const item of arr) {
      if (isPlainObject(item) && typeof item.content === 'string') {
        for (const id of extractReferencedImageIds(item.content)) {
          ids.add(id);
        }
      }
    }
  };
  scanArray(data.knowledgeNotes);
  scanArray(data.notes);
  return ids;
}

/** 收集完整備份資料（含 IndexedDB 中被引用的圖片），供手動匯出與資料夾自動備份使用。 */
export async function collectFullBackupData(): Promise<Record<string, unknown>> {
  const data = collectBackupData();
  const referencedIds = collectReferencedImageIdsFromData(data);
  if (referencedIds.size > 0) {
    const images = await exportReferencedImages(referencedIds);
    if (Object.keys(images).length > 0) {
      data._images = images;
    }
  }
  return data;
}

/** 把備份資料寫回 localStorage：先驗證格式，並清除備份中不存在的舊資料 key 避免新舊混雜。 */
export function applyBackupData(data: Record<string, unknown>): void {
  const validation = validateBackupData(data);
  if (!validation.ok) {
    throw new Error(validation.error);
  }

  for (const key of Object.values(STORAGE_KEYS)) {
    if (Object.prototype.hasOwnProperty.call(data, key)) {
      localStorage.setItem('pe-pm:' + key, JSON.stringify(data[key]));
    } else {
      localStorage.removeItem('pe-pm:' + key);
    }
  }

  if (isPlainObject(data._preferences)) {
    const { theme, projectListColWidths } = data._preferences;
    if (typeof theme === 'string' && VALID_THEMES.has(theme)) {
      localStorage.setItem(PREFERENCE_KEYS.theme, theme);
    }
    if (Array.isArray(projectListColWidths) && projectListColWidths.every((w) => typeof w === 'string')) {
      localStorage.setItem(PREFERENCE_KEYS.projectListColWidths, JSON.stringify(projectListColWidths));
    }
  }
}

/** 完整還原備份資料（含將 _images 寫回 IndexedDB）。 */
export async function applyFullBackupData(data: Record<string, unknown>): Promise<void> {
  applyBackupData(data);
  if (isPlainObject(data._images)) {
    await importImagesMap(data._images as Record<string, StoredImage>);
  }
}

export async function exportBackup(): Promise<void> {
  const fullData = await collectFullBackupData();
  const blob = new Blob([JSON.stringify(fullData, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `pe-pm-backup-${localTodayIso()}.json`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export async function parseBackupFile(file: File): Promise<BackupValidationOk> {
  let parsed: unknown;
  try {
    const text = await file.text();
    parsed = JSON.parse(text);
  } catch {
    throw new Error('無法解析 JSON 檔案，請確認檔案未損毀。');
  }
  const validation = validateBackupData(parsed);
  if (!validation.ok) {
    throw new Error(validation.error);
  }
  return validation;
}

export async function importBackup(file: File): Promise<void> {
  const { data } = await parseBackupFile(file);
  await applyFullBackupData(data);
}

export type ClearDataModule =
  | 'projects'
  | 'tasks'
  | 'samples'
  | 'knowledge'
  | 'templates'
  | 'specMatrix'
  | 'snapshots';

function remapTasksToDefaultProject(): void {
  const key = 'pe-pm:' + STORAGE_KEYS.tasks;
  const raw = localStorage.getItem(key);
  if (!raw) return;
  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return;
    const remapTree = (item: unknown): unknown => {
      if (!isPlainObject(item)) return item;
      const next: Record<string, unknown> = { ...item, projectId: DEFAULT_PROJECT_ID };
      if (Array.isArray(item.subTasks)) {
        next.subTasks = item.subTasks.map(remapTree);
      }
      return next;
    };
    localStorage.setItem(key, JSON.stringify(parsed.map(remapTree)));
  } catch { /* ignore */ }
}

function stripSpecValuesFromStoredProjects(): void {
  const key = 'pe-pm:' + STORAGE_KEYS.projects;
  const raw = localStorage.getItem(key);
  if (!raw) return;
  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return;
    const cleaned = parsed.map((item) => {
      if (!isPlainObject(item)) return item;
      const { specValues: _removed, ...rest } = item;
      return rest;
    });
    localStorage.setItem(key, JSON.stringify(cleaned));
  } catch { /* ignore */ }
}

function unlinkSamplesProjectIds(): void {
  const key = 'pe-pm:' + STORAGE_KEYS.samples;
  const raw = localStorage.getItem(key);
  if (!raw) return;
  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return;
    const cleaned = parsed.map((item) => {
      if (!isPlainObject(item)) return item;
      const { projectId: _removed, ...rest } = item;
      return rest;
    });
    localStorage.setItem(key, JSON.stringify(cleaned));
  } catch { /* ignore */ }
}

/**
 * 依使用者勾選的模組清除本機資料（支援局部清除或全部重置），並自動維持跨模組關聯與圖片庫一致性。
 */
export async function clearSelectedData(modules: ClearDataModule[]): Promise<void> {
  const set = new Set<ClearDataModule>(modules);
  if (set.size === 0) return;

  if (set.has('projects')) {
    localStorage.removeItem('pe-pm:' + STORAGE_KEYS.projects);
    localStorage.removeItem('pe-pm:' + STORAGE_KEYS.programs);
    localStorage.removeItem('pe-pm:' + STORAGE_KEYS.notes);
    if (!set.has('tasks')) {
      remapTasksToDefaultProject();
    }
    if (!set.has('samples')) {
      unlinkSamplesProjectIds();
    }
  }

  if (set.has('tasks')) {
    localStorage.removeItem('pe-pm:' + STORAGE_KEYS.tasks);
  }

  if (set.has('samples')) {
    localStorage.removeItem('pe-pm:' + STORAGE_KEYS.samples);
  }

  if (set.has('knowledge')) {
    localStorage.removeItem('pe-pm:' + STORAGE_KEYS.knowledgeCategories);
    localStorage.removeItem('pe-pm:' + STORAGE_KEYS.knowledgeNotes);
  }

  if (set.has('templates')) {
    localStorage.removeItem('pe-pm:' + STORAGE_KEYS.templateCategories);
    localStorage.removeItem('pe-pm:' + STORAGE_KEYS.templates);
  }

  if (set.has('specMatrix')) {
    localStorage.removeItem('pe-pm:' + STORAGE_KEYS.specSheets);
    localStorage.removeItem('pe-pm:' + STORAGE_KEYS.specFields);
    if (!set.has('projects')) {
      stripSpecValuesFromStoredProjects();
    }
  }

  if (set.has('snapshots')) {
    localStorage.removeItem('pe-pm:snapshots');
  }

  // 同步清理圖片庫（IndexedDB）
  if (set.has('projects') && set.has('knowledge')) {
    await clearAllImages();
  } else if (set.has('projects') || set.has('knowledge')) {
    const remainingData = collectBackupData();
    const keepIds = collectReferencedImageIdsFromData(remainingData);
    await pruneUnreferencedImages(keepIds);
  }
}
