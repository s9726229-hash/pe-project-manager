import { PREFERENCE_KEYS, STORAGE_KEYS } from './storage';
import { localTodayIso } from './dateUtils';
import { APP_VERSION, BACKUP_SCHEMA_VERSION } from './appMeta';
import { DEFAULT_PROJECT_ID } from '../hooks/useProjects';
import { extractProgramIdFromTaskProjectId } from './projectUtils';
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

export interface BackupMeta {
  appVersion: string;
  schemaVersion?: number;
  exportedAt: string;
  exportKind?: 'full' | 'template-pack' | 'custom';
}

export interface StoredBackupMeta {
  lastBackupAt?: string;
  lastManualBackupAt?: string;
}

export const BACKUP_META_STORAGE_KEY = 'pe-pm:backupMeta';
export const BACKUP_META_CHANGE_EVENT = 'pe-pm:backup-meta-changed';
export const STORAGE_QUOTA_BYTES = 5 * 1024 * 1024;

export function readStoredBackupMeta(): StoredBackupMeta {
  try {
    const parsed = JSON.parse(localStorage.getItem(BACKUP_META_STORAGE_KEY) ?? '{}');
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    return {
      lastBackupAt: typeof parsed.lastBackupAt === 'string' ? parsed.lastBackupAt : undefined,
      lastManualBackupAt: typeof parsed.lastManualBackupAt === 'string' ? parsed.lastManualBackupAt : undefined,
    };
  } catch {
    return {};
  }
}

function writeStoredBackupMeta(patch: Partial<StoredBackupMeta>): StoredBackupMeta {
  const next: StoredBackupMeta = { ...readStoredBackupMeta(), ...patch };
  try {
    localStorage.setItem(BACKUP_META_STORAGE_KEY, JSON.stringify(next));
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new Event(BACKUP_META_CHANGE_EVENT));
    }
  } catch { /* ignore */ }
  return next;
}

export function recordFolderBackupNow(now: Date = new Date()): StoredBackupMeta {
  return writeStoredBackupMeta({ lastBackupAt: now.toISOString() });
}

export function recordManualBackupNow(now: Date = new Date()): StoredBackupMeta {
  return writeStoredBackupMeta({ lastManualBackupAt: now.toISOString() });
}

export function getLatestBackupTimestamp(meta: StoredBackupMeta = readStoredBackupMeta()): string | undefined {
  const a = meta.lastBackupAt;
  const b = meta.lastManualBackupAt;
  if (a && b) return a >= b ? a : b;
  return a ?? b;
}

export function measureLocalStorageBytes(): { appBytes: number; snapshotBytes: number; totalBytes: number; usagePct: number } {
  let appBytes = 0;
  let snapshotBytes = 0;
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (!key || !key.startsWith('pe-pm:')) continue;
      const val = localStorage.getItem(key) ?? '';
      const bytes = (key.length + val.length) * 2;
      if (key === 'pe-pm:snapshots') snapshotBytes += bytes;
      else appBytes += bytes;
    }
  } catch { /* ignore */ }
  const totalBytes = appBytes + snapshotBytes;
  const usagePct = Math.min(100, Math.round((totalBytes / STORAGE_QUOTA_BYTES) * 100));
  return { appBytes, snapshotBytes, totalBytes, usagePct };
}

export function extractBackupMeta(data: Record<string, unknown>): BackupMeta | null {
  if (!isPlainObject(data._meta)) return null;
  const { appVersion, schemaVersion, exportedAt, exportKind } = data._meta;
  if (typeof appVersion !== 'string' || typeof exportedAt !== 'string') return null;
  return {
    appVersion,
    schemaVersion: typeof schemaVersion === 'number' ? schemaVersion : undefined,
    exportedAt,
    exportKind:
      exportKind === 'full' || exportKind === 'template-pack' || exportKind === 'custom'
        ? exportKind
        : undefined,
  };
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

export type BackupModule =
  | 'templates'
  | 'specMatrix'
  | 'projects'
  | 'tasks'
  | 'samples'
  | 'knowledge';

export const ALL_BACKUP_MODULES: BackupModule[] = [
  'templates',
  'specMatrix',
  'projects',
  'tasks',
  'samples',
  'knowledge',
];

export const TEMPLATE_PACK_MODULES: BackupModule[] = ['templates', 'specMatrix'];

export interface BackupModuleInfo {
  id: BackupModule;
  label: string;
  available: boolean;
  detail: string;
}

const BACKUP_MODULE_STORAGE_KEYS: Record<BackupModule, string[]> = {
  templates: [STORAGE_KEYS.templateCategories, STORAGE_KEYS.templates],
  specMatrix: [STORAGE_KEYS.specSheets, STORAGE_KEYS.specFields],
  projects: [STORAGE_KEYS.programs, STORAGE_KEYS.projects, STORAGE_KEYS.notes],
  tasks: [STORAGE_KEYS.tasks],
  samples: [STORAGE_KEYS.samples],
  knowledge: [STORAGE_KEYS.knowledgeCategories, STORAGE_KEYS.knowledgeNotes],
};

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

  if ('_meta' in raw && raw._meta !== undefined && !isPlainObject(raw._meta)) {
    return { ok: false, error: '備份檔的標頭資訊格式異常，已取消匯入。' };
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

function collectReferencedImageIdsFromArray(arr: unknown): Set<string> {
  const ids = new Set<string>();
  if (!Array.isArray(arr)) return ids;
  for (const item of arr) {
    if (isPlainObject(item) && typeof item.content === 'string') {
      for (const id of extractReferencedImageIds(item.content)) {
        ids.add(id);
      }
    }
  }
  return ids;
}

function collectReferencedImageIdsFromData(data: Record<string, unknown>): Set<string> {
  const ids = new Set<string>();
  for (const id of collectReferencedImageIdsFromArray(data.knowledgeNotes)) ids.add(id);
  for (const id of collectReferencedImageIdsFromArray(data.notes)) ids.add(id);
  return ids;
}

function countArrayField(data: Record<string, unknown>, key: string): number {
  return Array.isArray(data[key]) ? data[key].length : 0;
}

function hasAnyKey(data: Record<string, unknown>, keys: string[]): boolean {
  return keys.some((key) => Object.prototype.hasOwnProperty.call(data, key));
}

/** 檢視備份檔包含哪些模組及筆數，供匯入預覽逐項勾選。 */
export function inspectBackupModules(data: Record<string, unknown>): BackupModuleInfo[] {
  const availableImages = isPlainObject(data._images) ? data._images : {};

  const templatesAvailable = hasAnyKey(data, BACKUP_MODULE_STORAGE_KEYS.templates);
  const templateCount = countArrayField(data, STORAGE_KEYS.templates);
  const templateCatCount = countArrayField(data, STORAGE_KEYS.templateCategories);

  const specAvailable = hasAnyKey(data, BACKUP_MODULE_STORAGE_KEYS.specMatrix);
  const specSheetCount = countArrayField(data, STORAGE_KEYS.specSheets);
  const specFieldCount = countArrayField(data, STORAGE_KEYS.specFields);

  const projectsAvailable = hasAnyKey(data, BACKUP_MODULE_STORAGE_KEYS.projects);
  const projectCount = countRealProjects(data.projects);
  const programCount = countArrayField(data, STORAGE_KEYS.programs);
  const noteCount = countArrayField(data, STORAGE_KEYS.notes);

  const tasksAvailable = hasAnyKey(data, BACKUP_MODULE_STORAGE_KEYS.tasks);
  const taskCount = countArrayField(data, STORAGE_KEYS.tasks);

  const samplesAvailable = hasAnyKey(data, BACKUP_MODULE_STORAGE_KEYS.samples);
  const sampleCount = countArrayField(data, STORAGE_KEYS.samples);

  const knowledgeAvailable = hasAnyKey(data, BACKUP_MODULE_STORAGE_KEYS.knowledge);
  const knowledgeCount = countArrayField(data, STORAGE_KEYS.knowledgeNotes);
  let kbImageCount = 0;
  if (knowledgeAvailable) {
    for (const id of collectReferencedImageIdsFromArray(data.knowledgeNotes)) {
      if (Object.prototype.hasOwnProperty.call(availableImages, id)) kbImageCount++;
    }
  }

  return [
    {
      id: 'templates',
      label: '範本與分類',
      available: templatesAvailable,
      detail: templatesAvailable
        ? `${templateCount} 份範本 · ${templateCatCount} 分類`
        : '檔案未包含（保留現有）',
    },
    {
      id: 'specMatrix',
      label: '總表分頁與欄位',
      available: specAvailable,
      detail: specAvailable
        ? (specSheetCount > 0 ? `${specSheetCount} 分頁 · ${specFieldCount} 欄` : `${specFieldCount} 欄`)
        : '檔案未包含（保留現有）',
    },
    {
      id: 'projects',
      label: '專案、主控與備忘',
      available: projectsAvailable,
      detail: projectsAvailable
        ? `${projectCount} 案 · ${programCount} 主控${noteCount > 0 ? ` · ${noteCount} 備忘` : ''}`
        : '檔案未包含（保留現有）',
    },
    {
      id: 'tasks',
      label: '待辦事項',
      available: tasksAvailable,
      detail: tasksAvailable ? `${taskCount} 筆任務` : '檔案未包含（保留現有）',
    },
    {
      id: 'samples',
      label: '樣品與驗證紀錄',
      available: samplesAvailable,
      detail: samplesAvailable ? `${sampleCount} 批樣品` : '檔案未包含（保留現有）',
    },
    {
      id: 'knowledge',
      label: '知識庫與圖片',
      available: knowledgeAvailable,
      detail: knowledgeAvailable
        ? `${knowledgeCount} 則${kbImageCount > 0 ? ` · ${kbImageCount} 張圖` : ''}`
        : '檔案未包含（保留現有）',
    },
  ];
}

/** 判斷備份檔是否屬於「模板包」（僅含範本與／或總表欄位）。 */
export function isTemplatePackBackup(data: Record<string, unknown>): boolean {
  if (data._exportKind === 'template-pack') return true;
  const availableIds = inspectBackupModules(data)
    .filter((m) => m.available)
    .map((m) => m.id);
  return (
    availableIds.length > 0 &&
    availableIds.every((id) => TEMPLATE_PACK_MODULES.includes(id))
  );
}

/** 依指定模組收集可匯出的備份資料（含該模組引用的圖片）。 */
export async function collectSelectedBackupData(
  modules: BackupModule[],
  opts?: { exportKind?: 'full' | 'template-pack' | 'custom' }
): Promise<Record<string, unknown>> {
  const selected = new Set<BackupModule>(modules);
  const data: Record<string, unknown> = {};

  for (const mod of selected) {
    for (const key of BACKUP_MODULE_STORAGE_KEYS[mod]) {
      const raw = localStorage.getItem('pe-pm:' + key);
      if (raw !== null) {
        try { data[key] = JSON.parse(raw); } catch { /* skip corrupted key */ }
      }
    }
  }

  const referencedIds = new Set<string>();
  if (selected.has('knowledge')) {
    for (const id of collectReferencedImageIdsFromArray(data.knowledgeNotes)) referencedIds.add(id);
  }
  if (selected.has('projects')) {
    for (const id of collectReferencedImageIdsFromArray(data.notes)) referencedIds.add(id);
  }
  if (referencedIds.size > 0) {
    const images = await exportReferencedImages(referencedIds);
    if (Object.keys(images).length > 0) {
      data._images = images;
    }
  }

  if (opts?.exportKind === 'template-pack') {
    data._exportKind = 'template-pack';
  }

  const meta: BackupMeta = {
    appVersion: APP_VERSION,
    schemaVersion: BACKUP_SCHEMA_VERSION,
    exportedAt: new Date().toISOString(),
    exportKind: opts?.exportKind ?? 'custom',
  };
  data._meta = meta;

  return data;
}

/** 收集完整備份資料（含 IndexedDB 中被引用的圖片與版本標頭），供手動匯出與資料夾自動備份使用。 */
export async function collectFullBackupData(): Promise<Record<string, unknown>> {
  const data = collectBackupData();
  const referencedIds = collectReferencedImageIdsFromData(data);
  if (referencedIds.size > 0) {
    const images = await exportReferencedImages(referencedIds);
    if (Object.keys(images).length > 0) {
      data._images = images;
    }
  }
  const meta: BackupMeta = {
    appVersion: APP_VERSION,
    schemaVersion: BACKUP_SCHEMA_VERSION,
    exportedAt: new Date().toISOString(),
    exportKind: 'full',
  };
  data._meta = meta;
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

function readStoredIdSet(storageKey: string): Set<string> {
  const ids = new Set<string>();
  const raw = localStorage.getItem('pe-pm:' + storageKey);
  if (!raw) return ids;
  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return ids;
    for (const item of parsed) {
      if (isPlainObject(item) && typeof item.id === 'string' && item.id) {
        ids.add(item.id);
      }
    }
  } catch { /* ignore */ }
  return ids;
}

function reconcileTasksWithStoredProjects(): void {
  const key = 'pe-pm:' + STORAGE_KEYS.tasks;
  const raw = localStorage.getItem(key);
  if (!raw) return;
  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return;
    const validProjectIds = readStoredIdSet(STORAGE_KEYS.projects);
    validProjectIds.add(DEFAULT_PROJECT_ID);
    const validProgramIds = readStoredIdSet(STORAGE_KEYS.programs);

    const isValidProjectRef = (projectId: unknown): boolean => {
      if (typeof projectId !== 'string' || !projectId) return false;
      if (projectId === DEFAULT_PROJECT_ID) return true;
      const progId = extractProgramIdFromTaskProjectId(projectId);
      if (progId) return validProgramIds.has(progId);
      return validProjectIds.has(projectId);
    };

    const reconcileTree = (item: unknown): unknown => {
      if (!isPlainObject(item)) return item;
      const next: Record<string, unknown> = isValidProjectRef(item.projectId)
        ? { ...item }
        : { ...item, projectId: DEFAULT_PROJECT_ID };
      if (Array.isArray(item.subTasks)) {
        next.subTasks = item.subTasks.map(reconcileTree);
      }
      return next;
    };

    localStorage.setItem(key, JSON.stringify(parsed.map(reconcileTree)));
  } catch { /* ignore */ }
}

function reconcileSamplesWithStoredProjects(): void {
  const key = 'pe-pm:' + STORAGE_KEYS.samples;
  const raw = localStorage.getItem(key);
  if (!raw) return;
  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return;
    const validProjectIds = readStoredIdSet(STORAGE_KEYS.projects);

    const cleaned = parsed.map((item) => {
      if (!isPlainObject(item)) return item;
      if (typeof item.projectId === 'string' && item.projectId && !validProjectIds.has(item.projectId)) {
        const { projectId: _removed, ...rest } = item;
        return rest;
      }
      return item;
    });
    localStorage.setItem(key, JSON.stringify(cleaned));
  } catch { /* ignore */ }
}

/**
 * 依使用者勾選的模組執行局部還原：
 * - 未勾選模組保留本機現有資料不動；
 * - 跨模組關聯（任務／樣品對應專案）自動修復避免孤兒資料；
 * - 圖片庫僅寫入本次匯入模組引用的圖片並清理失效孤圖。
 */
export async function applySelectedBackupData(
  data: Record<string, unknown>,
  modules: BackupModule[]
): Promise<BackupModule[]> {
  const validation = validateBackupData(data);
  if (!validation.ok) {
    throw new Error(validation.error);
  }

  const availableSet = new Set(
    inspectBackupModules(data)
      .filter((m) => m.available)
      .map((m) => m.id)
  );
  const applied = new Set<BackupModule>();
  for (const mod of modules) {
    if (availableSet.has(mod)) applied.add(mod);
  }

  if (applied.size === 0) {
    throw new Error('請至少勾選一個備份檔內包含的模組。');
  }

  for (const mod of applied) {
    for (const key of BACKUP_MODULE_STORAGE_KEYS[mod]) {
      if (Object.prototype.hasOwnProperty.call(data, key)) {
        localStorage.setItem('pe-pm:' + key, JSON.stringify(data[key]));
      } else {
        localStorage.removeItem('pe-pm:' + key);
      }
    }
  }

  // 跨模組引用修復：僅匯入其中一側時，將無法對應現有專案／主控的任務或樣品安全歸位
  if (applied.has('projects') !== applied.has('tasks')) {
    reconcileTasksWithStoredProjects();
  }
  if (applied.has('projects') !== applied.has('samples')) {
    reconcileSamplesWithStoredProjects();
  }

  // 圖片庫局部同步：僅在匯入知識庫或專案備忘時處理 IndexedDB
  if (applied.has('knowledge') || applied.has('projects')) {
    const importedImageIds = new Set<string>();
    if (applied.has('knowledge')) {
      for (const id of collectReferencedImageIdsFromArray(data.knowledgeNotes)) importedImageIds.add(id);
    }
    if (applied.has('projects')) {
      for (const id of collectReferencedImageIdsFromArray(data.notes)) importedImageIds.add(id);
    }

    if (isPlainObject(data._images) && importedImageIds.size > 0) {
      const subset: Record<string, StoredImage> = {};
      for (const id of importedImageIds) {
        const entry = (data._images as Record<string, unknown>)[id];
        if (isPlainObject(entry)) {
          subset[id] = entry as unknown as StoredImage;
        }
      }
      if (Object.keys(subset).length > 0) {
        await importImagesMap(subset);
      }
    }

    const remainingData = collectBackupData();
    const keepIds = collectReferencedImageIdsFromData(remainingData);
    await pruneUnreferencedImages(keepIds);
  }

  return Array.from(applied);
}

function triggerJsonDownload(payload: Record<string, unknown>, filename: string): void {
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export async function exportBackup(): Promise<void> {
  const fullData = await collectFullBackupData();
  triggerJsonDownload(fullData, `pe-pm-backup-${localTodayIso()}.json`);
  recordManualBackupNow();
}

/** 匯出模板包（僅含範本與分類、專案總表分頁與欄位，不含任何專案／待辦／樣品／知識庫業務資料）。 */
export async function exportTemplatePack(): Promise<void> {
  const pack = await collectSelectedBackupData(TEMPLATE_PACK_MODULES, { exportKind: 'template-pack' });
  triggerJsonDownload(pack, `pe-pm-template-pack-${localTodayIso()}.json`);
}

/** 依使用者勾選的模組匯出局部或完整備份檔。 */
export async function exportSelectedBackup(modules: BackupModule[]): Promise<void> {
  const unique = Array.from(new Set(modules));
  if (unique.length === 0) {
    throw new Error('請至少勾選一個要匯出的模組。');
  }
  const isFull = ALL_BACKUP_MODULES.every((m) => unique.includes(m));
  const isTemplatePack =
    unique.length === TEMPLATE_PACK_MODULES.length &&
    TEMPLATE_PACK_MODULES.every((m) => unique.includes(m));

  if (isFull) {
    await exportBackup();
    return;
  }
  if (isTemplatePack) {
    await exportTemplatePack();
    return;
  }
  const partialData = await collectSelectedBackupData(unique, { exportKind: 'custom' });
  triggerJsonDownload(partialData, `pe-pm-partial-backup-${localTodayIso()}.json`);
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
