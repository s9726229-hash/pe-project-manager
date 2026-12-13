import { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Camera,
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  Database,
  Download,
  FileStack,
  FileText,
  FolderCheck,
  FolderOpen,
  HardDrive,
  History,
  Moon,
  SlidersHorizontal,
  Sun,
  Trash2,
  Upload,
} from 'lucide-react';
import {
  ALL_BACKUP_MODULES,
  applySelectedBackupData,
  BACKUP_META_CHANGE_EVENT,
  clearSelectedData,
  countRealProjects,
  exportBackup,
  exportSelectedBackup,
  exportTemplatePack,
  extractBackupMeta,
  getLatestBackupTimestamp,
  inspectBackupModules,
  isTemplatePackBackup,
  measureLocalStorageBytes,
  parseBackupFile,
  TEMPLATE_PACK_MODULES,
  type BackupMeta,
  type BackupModule,
  type BackupModuleInfo,
  type ClearDataModule,
} from '../services/backup';
import { APP_VERSION } from '../services/appMeta';
import { getImageStorageStats } from '../services/imageStore';
import { STORAGE_KEYS } from '../services/storage';
import {
  chooseBackupFolder,
  disableFolderBackup,
  getFolderBackupStatus,
  getSnapshots,
  isFolderBackupSupported,
  reauthorizeFolder,
  restoreSnapshot,
  saveSafetySnapshotNow,
  writeFolderBackup,
  type FolderBackupStatus,
  type SnapshotInfo,
} from '../services/autoBackup';
import { useTheme } from '../theme/useTheme';

const WORK_MEMO_AI_SPEC = `請維持「每日異動（Delta）」Markdown 格式產出，不需要 # 編號欄（可有可無），規則如下：
1. 頂部資訊（選填）：> **產出時間**：YYYY-MM-DD HH:mm
2. 固定三個區段標題（本日無異動可省略）：
   - ## 今日新增
   - ## 項目進展（狀態更新）
   - ## 已移除（結案）
3. 表格欄位（順序不限，儲存格內若有 | 請改全形 ｜ 或 \\|）：
   - 今日新增：| 項目 | 分類 | 來源 | 記錄日期 | 期限 | 狀態 |（必填：項目、分類，其餘無則填 —）
   - 項目進展（狀態更新）：| 項目 | 分類 | 最新狀態 |（若有改期限可加「期限」欄）
   - 已移除（結案）：| 項目 | 原分類 | 結案依據 |
4. 同步規則：
   - 「分類」固定寫：短期・待我處理 / 短期・等對方回覆 / 長期・待我處理 / 長期・等對方回覆（球權變動可在括號補充，如：短期・待我處理（自「等對方回覆」移入））
   - 同一筆任務在「項目進展」與「已移除」時，請保持原本的「項目」標題文字不變，新進度寫在「最新狀態」
   - 日期統一用 YYYY-MM-DD，無期限填 —
   - 項目或狀態中保留 PCB 板號／料號前綴／主控名稱（如 E28、S12、X2），以利自動歸類專案`;

const ALL_CLEAR_MODULES: ClearDataModule[] = [
  'projects',
  'tasks',
  'samples',
  'knowledge',
  'templates',
  'specMatrix',
  'snapshots',
];

const BUSINESS_CLEAR_MODULES: ClearDataModule[] = ['projects', 'tasks', 'samples', 'knowledge'];

function readStoredArray(key: string): unknown[] {
  try {
    const parsed = JSON.parse(localStorage.getItem('pe-pm:' + key) ?? '[]');
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function getCount(key: string): number {
  return readStoredArray(key).length;
}

function formatBytes(bytes: number): string {
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

function formatDateTime(iso: string): string {
  const d = new Date(iso);
  return `${d.getFullYear()}/${String(d.getMonth() + 1).padStart(2, '0')}/${String(d.getDate()).padStart(2, '0')} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

interface PendingImport {
  fileName: string;
  data: Record<string, unknown>;
  modules: BackupModuleInfo[];
  isTemplatePack: boolean;
  meta: BackupMeta | null;
}

export default function Settings() {
  const { theme, setTheme } = useTheme();
  const [importStatus, setImportStatus] = useState<'idle' | 'ok' | 'error'>('idle');
  const [importError, setImportError] = useState('');
  const [pendingImport, setPendingImport] = useState<PendingImport | null>(null);
  const [selectedImportModules, setSelectedImportModules] = useState<Set<BackupModule>>(() => new Set());
  const [showCustomExport, setShowCustomExport] = useState(false);
  const [selectedExportModules, setSelectedExportModules] = useState<Set<BackupModule>>(
    () => new Set(TEMPLATE_PACK_MODULES)
  );
  const [exportMessage, setExportMessage] = useState<{ text: string; tone: 'success' | 'error' } | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [folderStatus, setFolderStatus] = useState<FolderBackupStatus | null>(null);
  const [backupMessage, setBackupMessage] = useState<{ text: string; tone: 'success' | 'error' } | null>(null);
  const [snapshots, setSnapshots] = useState<SnapshotInfo[]>([]);
  const [snapshotMessage, setSnapshotMessage] = useState<string | null>(null);
  const [confirmRestoreDate, setConfirmRestoreDate] = useState<string | null>(null);
  const [storageUsage, setStorageUsage] = useState(() => measureLocalStorageBytes());
  const [latestBackupAt, setLatestBackupAt] = useState<string | undefined>(() => getLatestBackupTimestamp());
  const [imageStats, setImageStats] = useState<{ count: number; totalBytes: number }>({ count: 0, totalBytes: 0 });
  const [copiedMdSpec, setCopiedMdSpec] = useState(false);
  const [showMdPrompt, setShowMdPrompt] = useState(false);
  const copyTimerRef = useRef<number | null>(null);

  // 移除 DATA 狀態
  const [selectedClearModules, setSelectedClearModules] = useState<Set<ClearDataModule>>(() => new Set());
  const [confirmingClear, setConfirmingClear] = useState(false);
  const [clearStatus, setClearStatus] = useState<{ text: string; tone: 'success' | 'error' } | null>(null);

  async function refreshFolderStatus() {
    setFolderStatus(await getFolderBackupStatus());
  }

  function refreshSnapshotsAndUsage() {
    setSnapshots(getSnapshots());
    setStorageUsage(measureLocalStorageBytes());
    setLatestBackupAt(getLatestBackupTimestamp());
    void getImageStorageStats().then(setImageStats);
  }

  useEffect(() => {
    void refreshFolderStatus();
    refreshSnapshotsAndUsage();
    const onMetaChange = () => setLatestBackupAt(getLatestBackupTimestamp());
    window.addEventListener(BACKUP_META_CHANGE_EVENT, onMetaChange);
    return () => {
      window.removeEventListener(BACKUP_META_CHANGE_EVENT, onMetaChange);
      if (copyTimerRef.current !== null) window.clearTimeout(copyTimerRef.current);
    };
  }, []);

  async function handleCopyMdSpec() {
    try {
      await navigator.clipboard.writeText(WORK_MEMO_AI_SPEC);
    } catch {
      const textarea = document.createElement('textarea');
      textarea.value = WORK_MEMO_AI_SPEC;
      textarea.style.position = 'fixed';
      textarea.style.opacity = '0';
      document.body.appendChild(textarea);
      textarea.select();
      document.execCommand('copy');
      document.body.removeChild(textarea);
    }
    setCopiedMdSpec(true);
    if (copyTimerRef.current !== null) window.clearTimeout(copyTimerRef.current);
    copyTimerRef.current = window.setTimeout(() => {
      setCopiedMdSpec(false);
      copyTimerRef.current = null;
    }, 2000);
  }

  const projectCount = countRealProjects(readStoredArray(STORAGE_KEYS.projects));
  const taskCount = getCount(STORAGE_KEYS.tasks);
  const sampleCount = getCount(STORAGE_KEYS.samples);
  const knowledgeCount = getCount(STORAGE_KEYS.knowledgeNotes);
  const programCount = getCount(STORAGE_KEYS.programs);
  const noteCount = getCount(STORAGE_KEYS.notes);
  const templateCount = getCount(STORAGE_KEYS.templates);
  const templateCatCount = getCount(STORAGE_KEYS.templateCategories);
  const specSheetCount = getCount(STORAGE_KEYS.specSheets);
  const specFieldCount = getCount(STORAGE_KEYS.specFields);

  const exportModuleOptions: Array<{
    id: BackupModule;
    label: string;
    detail: string;
  }> = [
    { id: 'templates', label: '範本與分類', detail: `${templateCount} 份範本 · ${templateCatCount} 分類` },
    {
      id: 'specMatrix',
      label: '總表分頁與欄位',
      detail: specSheetCount > 0 ? `${specSheetCount} 分頁 · ${specFieldCount} 欄` : `${specFieldCount} 欄`,
    },
    {
      id: 'projects',
      label: '專案、主控與備忘',
      detail: `${projectCount} 案 · ${programCount} 主控${noteCount > 0 ? ` · ${noteCount} 備忘` : ''}`,
    },
    { id: 'tasks', label: '待辦事項', detail: `${taskCount} 筆任務` },
    { id: 'samples', label: '樣品與驗證紀錄', detail: `${sampleCount} 批樣品` },
    {
      id: 'knowledge',
      label: '知識庫與圖片',
      detail: `${knowledgeCount} 則${imageStats.count > 0 ? ` · ${imageStats.count} 張圖` : ''}`,
    },
  ];

  const stats = [
    { label: '專案', value: projectCount },
    { label: '待辦事項', value: taskCount },
    { label: '樣品批次', value: sampleCount },
    { label: '知識庫筆記', value: knowledgeCount },
    { label: '主控/Other', value: programCount },
    { label: '範本', value: templateCount },
    { label: '規格欄位', value: specFieldCount },
  ];

  const clearModuleOptions: Array<{
    id: ClearDataModule;
    label: string;
    detail: string;
  }> = [
    { id: 'projects', label: '專案、主控與備忘', detail: `${projectCount} 案 · ${programCount} 主控` },
    { id: 'tasks', label: '待辦事項', detail: `${taskCount} 筆任務` },
    { id: 'samples', label: '樣品與驗證紀錄', detail: `${sampleCount} 批樣品` },
    { id: 'knowledge', label: '知識庫與圖片', detail: `${knowledgeCount} 則 · ${imageStats.count} 張圖` },
    { id: 'templates', label: '範本與分類', detail: `${templateCount} 份（恢復預設）` },
    { id: 'specMatrix', label: '總表分頁與欄位', detail: `${specFieldCount} 欄（恢復預設）` },
    { id: 'snapshots', label: '本機每日快照', detail: `${snapshots.length} 份還原點` },
  ];

  const { totalBytes, usagePct } = storageUsage;
  const usageBarColor = usagePct >= 80 ? 'bg-danger' : usagePct >= 60 ? 'bg-warning' : 'bg-info';

  const currentCountByLabel: Record<string, number> = {
    專案: projectCount,
    待辦: taskCount,
    知識庫: knowledgeCount,
    樣品: sampleCount,
  };

  async function handleExportFullBackup() {
    setExportMessage(null);
    try {
      await exportBackup();
      setExportMessage({ text: '已匯出完整備份 JSON。', tone: 'success' });
    } catch {
      setExportMessage({ text: '匯出備份失敗，請重試。', tone: 'error' });
    }
  }

  async function handleExportTemplatePack() {
    setExportMessage(null);
    try {
      await exportTemplatePack();
      setExportMessage({ text: '已匯出模板包（範本與分類＋總表分頁與欄位）。', tone: 'success' });
    } catch {
      setExportMessage({ text: '匯出模板包失敗，請重試。', tone: 'error' });
    }
  }

  async function handleExportSelected() {
    const list = Array.from(selectedExportModules);
    if (list.length === 0) return;
    setExportMessage(null);
    try {
      await exportSelectedBackup(list);
      setExportMessage({ text: `已匯出所選 ${list.length} 個模組的備份檔。`, tone: 'success' });
      setShowCustomExport(false);
    } catch (err) {
      setExportMessage({
        text: err instanceof Error ? err.message : '匯出失敗，請重試。',
        tone: 'error',
      });
    }
  }

  function toggleExportModule(id: BackupModule) {
    setExportMessage(null);
    setSelectedExportModules((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function toggleImportModule(id: BackupModule) {
    setSelectedImportModules((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  async function handleImport(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setImportStatus('idle');
    setImportError('');
    setExportMessage(null);
    try {
      const { data } = await parseBackupFile(file);
      const modules = inspectBackupModules(data);
      const availableIds = modules.filter((m) => m.available).map((m) => m.id);
      setPendingImport({
        fileName: file.name,
        data,
        modules,
        isTemplatePack: isTemplatePackBackup(data),
        meta: extractBackupMeta(data),
      });
      setSelectedImportModules(new Set(availableIds));
      setShowCustomExport(false);
    } catch (err) {
      setPendingImport(null);
      setSelectedImportModules(new Set());
      setImportStatus('error');
      setImportError(err instanceof Error ? err.message : '檔案格式錯誤，請確認是正確的備份檔。');
    }
    e.target.value = '';
  }

  async function handleConfirmImport() {
    if (!pendingImport || selectedImportModules.size === 0) return;
    try {
      saveSafetySnapshotNow();
      await applySelectedBackupData(pendingImport.data, Array.from(selectedImportModules));
      setPendingImport(null);
      setSelectedImportModules(new Set());
      setImportStatus('ok');
      setTimeout(() => window.location.reload(), 800);
    } catch (err) {
      setPendingImport(null);
      setSelectedImportModules(new Set());
      setImportStatus('error');
      setImportError(err instanceof Error ? err.message : '匯入失敗，請確認備份檔內容。');
    }
  }

  async function handleChooseFolder() {
    const name = await chooseBackupFolder();
    if (name) setBackupMessage({ text: `已設定備份資料夾「${name}」，並完成第一次備份。`, tone: 'success' });
    await refreshFolderStatus();
  }

  async function handleBackupNow() {
    const ok = await writeFolderBackup();
    setBackupMessage(
      ok
        ? { text: '備份完成。', tone: 'success' }
        : { text: '備份失敗，請確認資料夾授權。', tone: 'error' },
    );
    await refreshFolderStatus();
  }

  async function handleReauthorize() {
    const ok = await reauthorizeFolder();
    setBackupMessage(
      ok
        ? { text: '已重新授權並完成備份。', tone: 'success' }
        : { text: '授權未完成。', tone: 'error' },
    );
    await refreshFolderStatus();
  }

  async function handleDisable() {
    await disableFolderBackup();
    setBackupMessage({ text: '已停用自動備份。', tone: 'success' });
    await refreshFolderStatus();
  }

  function handleSaveSnapshotNow() {
    saveSafetySnapshotNow();
    refreshSnapshotsAndUsage();
    setSnapshotMessage('已更新今日還原點快照。');
  }

  function handleConfirmRestoreSnapshot(date: string) {
    if (restoreSnapshot(date)) {
      window.location.reload();
    } else {
      setBackupMessage({ text: '還原失敗。', tone: 'error' });
      setConfirmRestoreDate(null);
    }
  }

  function toggleClearModule(id: ClearDataModule) {
    setConfirmingClear(false);
    setClearStatus(null);
    setSelectedClearModules((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function applyClearPreset(modules: ClearDataModule[]) {
    setConfirmingClear(false);
    setClearStatus(null);
    setSelectedClearModules(new Set(modules));
  }

  async function handleConfirmClearData() {
    const list = Array.from(selectedClearModules);
    if (list.length === 0) return;
    try {
      const onlySnapshots = list.length === 1 && list[0] === 'snapshots';
      // 只要沒有同時勾選刪除快照，清除前先自動留存今日快照供反悔
      if (!selectedClearModules.has('snapshots')) {
        saveSafetySnapshotNow();
      }
      await clearSelectedData(list);
      setConfirmingClear(false);
      setSelectedClearModules(new Set());
      if (onlySnapshots) {
        refreshSnapshotsAndUsage();
        setClearStatus({ text: '已清除所有本機每日快照。', tone: 'success' });
      } else {
        setClearStatus({ text: '已清除指定資料，正在重新載入...', tone: 'success' });
        setTimeout(() => window.location.reload(), 600);
      }
    } catch {
      setConfirmingClear(false);
      setClearStatus({ text: '清除資料時發生錯誤，請重試。', tone: 'error' });
    }
  }

  const folderStatusBadge = !isFolderBackupSupported()
    ? { label: '瀏覽器不支援', style: 'text-ink-faint bg-surface border-edge' }
    : !folderStatus?.folderName
      ? { label: '未設定', style: 'text-ink-muted bg-surface border-edge' }
      : folderStatus.permission === 'granted'
        ? { label: '運作中', style: 'text-success bg-success/10 border-success/30' }
        : { label: '需重新授權', style: 'text-warning bg-warning/10 border-warning/30' };

  const selectedClearLabels = clearModuleOptions
    .filter((m) => selectedClearModules.has(m.id))
    .map((m) => m.label);

  const availableImportIds = pendingImport
    ? pendingImport.modules.filter((m) => m.available).map((m) => m.id)
    : [];
  const availableImportTemplateIds = TEMPLATE_PACK_MODULES.filter((id) =>
    availableImportIds.includes(id)
  );
  const isFullSelectedImport =
    availableImportIds.length > 0 &&
    availableImportIds.length === ALL_BACKUP_MODULES.length &&
    availableImportIds.every((id) => selectedImportModules.has(id));
  const hasImportCrossModuleWarning =
    (selectedImportModules.has('projects') && !selectedImportModules.has('tasks') && taskCount > 0) ||
    (!selectedImportModules.has('projects') && selectedImportModules.has('tasks')) ||
    (selectedImportModules.has('projects') && !selectedImportModules.has('samples') && sampleCount > 0) ||
    (!selectedImportModules.has('projects') && selectedImportModules.has('samples'));

  return (
    <div className="max-w-5xl space-y-5">
      {/* 頂部標題列 ＋ 外觀主題快速切換 */}
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <div>
          <h1 className="text-2xl font-semibold">設定</h1>
          <p className="text-ink-muted mt-1 text-sm">本機資料與空間總覽、備份還原、MD 匯入規格與資料清理。</p>
        </div>

        <div className="inline-flex items-center gap-1 rounded-xl border border-edge bg-surface/80 p-1" role="group" aria-label="外觀主題切換">
          <button
            type="button"
            aria-pressed={theme === 'dark'}
            onClick={() => setTheme('dark')}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition-colors ${
              theme === 'dark'
                ? 'bg-panel text-accent shadow-sm ring-1 ring-accent/35'
                : 'text-ink-muted hover:text-ink'
            }`}
          >
            <Moon size={13} aria-hidden="true" />
            深夜暗色
          </button>
          <button
            type="button"
            aria-pressed={theme === 'warm-light'}
            onClick={() => setTheme('warm-light')}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition-colors ${
              theme === 'warm-light'
                ? 'bg-panel text-accent shadow-sm ring-1 ring-accent/35'
                : 'text-ink-muted hover:text-ink'
            }`}
          >
            <Sun size={13} aria-hidden="true" />
            暖色亮白
          </button>
        </div>
      </div>

      {/* 頂部全寬總覽橫幅：6 項統計 ＋ 本機空間與圖片庫用量 */}
      <section className="p-4 sm:p-5 bg-panel/60 border border-edge rounded-xl space-y-4">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <div className="flex items-center gap-2 text-sm font-semibold text-ink-subtle">
            <Database size={15} className="text-accent" aria-hidden="true" />
            <span>本機資料與空間總覽</span>
            <span className="text-xs text-accent font-mono bg-accent/10 border border-accent/25 px-2 py-0.5 rounded">
              {APP_VERSION}
            </span>
          </div>
          <span className="text-xs text-ink-faint">
            最近備份：{latestBackupAt ? <span className="font-mono text-ink-subtle">{formatDateTime(latestBackupAt)}</span> : <span className="text-warning">尚未備份</span>}
          </span>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2.5">
          {stats.map((s) => (
            <div key={s.label} className="text-center bg-surface/60 border border-edge/50 rounded-lg py-2 px-1">
              <div className="text-lg font-semibold text-ink tabular-nums">{s.value}</div>
              <div className="text-[11px] text-ink-faint mt-0.5">{s.label}</div>
            </div>
          ))}
        </div>

        <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-center pt-3 border-t border-edge/60 text-xs">
          <div className="md:col-span-7 space-y-1.5">
            <div className="flex items-center justify-between">
              <span className="flex items-center gap-1.5 text-ink-muted">
                <HardDrive size={13} className="text-ink-faint" aria-hidden="true" />
                瀏覽器本機空間（主資料 {formatBytes(storageUsage.appBytes)} · 快照 {formatBytes(storageUsage.snapshotBytes)}）
              </span>
              <span className="font-mono text-ink-subtle tabular-nums shrink-0 ml-2">
                {formatBytes(totalBytes)} / 5 MB ({usagePct}%)
              </span>
            </div>
            <div className="h-1.5 bg-surface rounded-full overflow-hidden">
              <div className={`h-full rounded-full transition-all ${usageBarColor}`} style={{ width: `${Math.max(usagePct, 2)}%` }} />
            </div>
          </div>

          <div className="md:col-span-5 flex items-center justify-between md:justify-end gap-2 md:border-l md:border-edge/60 md:pl-4 text-[11px] text-ink-faint">
            <span>圖片庫（IndexedDB）</span>
            <span className="font-mono text-ink-subtle">
              {imageStats.count > 0
                ? `${imageStats.count} 張 · ${formatBytes(imageStats.totalBytes)}`
                : '0 張'}
            </span>
            <span className="hidden sm:inline text-ink-faint/80">（不佔 5 MB）</span>
          </div>
        </div>
      </section>

      {/* 對稱 6:6 雙欄佈局：左欄（備份與還原）｜右欄（MD 匯入規格 ＋ 清除本機資料） */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* 左欄：備份與還原 */}
        <div className="lg:col-span-6 space-y-5">
          {/* 手動備份與還原 */}
          <section className="p-5 bg-panel/60 border border-edge rounded-xl space-y-3">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <div className="flex items-center gap-2 text-sm font-semibold text-ink-subtle">
                <Download size={15} className="text-accent" aria-hidden="true" />
                <span>手動備份與還原</span>
              </div>
              <button
                type="button"
                aria-expanded={showCustomExport}
                onClick={() => {
                  setShowCustomExport((v) => !v);
                  setExportMessage(null);
                }}
                className="inline-flex items-center gap-1 text-xs text-ink-muted hover:text-accent transition-colors"
              >
                <SlidersHorizontal size={12} aria-hidden="true" />
                <span>自訂匯出</span>
                {showCustomExport ? <ChevronUp size={12} /> : <ChevronDown size={12} />}
              </button>
            </div>
            <p className="text-xs text-ink-faint">
              支援匯出完整 JSON、一鍵匯出模板包（範本＋總表欄位）與自訂模組匯出；匯入還原時可預覽並勾選指定模組，未勾選的現有資料保留不覆蓋。
            </p>
            <div className="flex items-center gap-2 flex-wrap">
              <button
                type="button"
                onClick={() => void handleExportFullBackup()}
                className="flex items-center gap-1.5 px-3 py-2 bg-accent/20 border border-accent/40 text-accent rounded-lg text-xs font-medium hover:bg-accent/30 transition-colors"
              >
                <Download size={14} />
                匯出完整備份
              </button>
              <button
                type="button"
                onClick={() => void handleExportTemplatePack()}
                title="僅匯出「範本與分類」與「專案總表分頁與欄位」，不含專案、待辦、樣品與知識庫資料"
                className="flex items-center gap-1.5 px-3 py-2 bg-surface border border-edge text-ink-subtle rounded-lg text-xs font-medium hover:border-accent/40 hover:text-accent transition-colors"
              >
                <FileStack size={14} />
                匯出模板包
              </button>
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="flex items-center gap-1.5 px-3 py-2 bg-surface border border-edge text-ink-subtle rounded-lg text-xs font-medium hover:bg-raised transition-colors"
              >
                <Upload size={14} />
                匯入還原
              </button>
              <input ref={fileInputRef} type="file" accept=".json" className="hidden" onChange={handleImport} />
            </div>

            {exportMessage && (
              <p className={`text-xs ${exportMessage.tone === 'error' ? 'text-danger' : 'text-success'}`}>
                {exportMessage.text}
              </p>
            )}
            {importStatus === 'ok' && <p className="text-xs text-success">匯入成功，重新載入中...</p>}
            {importStatus === 'error' && (
              <p className="text-xs text-danger">{importError || '檔案格式錯誤，請確認是正確的備份檔。'}</p>
            )}

            {/* 自訂匯出模組面板 */}
            {showCustomExport && (
              <div className="p-3 rounded-lg bg-surface/55 border border-edge space-y-2.5">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <span className="text-xs font-medium text-ink">勾選要匯出的模組</span>
                  <div className="flex items-center gap-1.5 text-[11px]">
                    <button
                      type="button"
                      onClick={() => setSelectedExportModules(new Set(TEMPLATE_PACK_MODULES))}
                      className="rounded-md border border-accent/35 bg-accent/10 px-2 py-0.5 text-accent hover:bg-accent/20 transition-colors"
                    >
                      僅模板包
                    </button>
                    <button
                      type="button"
                      onClick={() => setSelectedExportModules(new Set(ALL_BACKUP_MODULES))}
                      className="rounded-md border border-edge bg-panel px-2 py-0.5 text-ink-muted hover:text-ink transition-colors"
                    >
                      全選
                    </button>
                    {selectedExportModules.size > 0 && (
                      <button
                        type="button"
                        onClick={() => setSelectedExportModules(new Set())}
                        className="px-1.5 py-0.5 text-ink-faint hover:text-ink"
                      >
                        取消勾選
                      </button>
                    )}
                  </div>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                  {exportModuleOptions.map((opt) => {
                    const checked = selectedExportModules.has(opt.id);
                    return (
                      <label
                        key={opt.id}
                        className={`flex items-start gap-2 rounded-lg border px-2.5 py-1.5 cursor-pointer transition-colors ${
                          checked
                            ? 'border-accent/50 bg-accent/10'
                            : 'border-edge/70 bg-panel/50 hover:bg-panel'
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleExportModule(opt.id)}
                          className="mt-0.5 h-3.5 w-3.5 shrink-0 accent-accent"
                        />
                        <div className="min-w-0">
                          <div className="text-xs font-medium text-ink">{opt.label}</div>
                          <div className="text-[11px] text-ink-faint truncate">{opt.detail}</div>
                        </div>
                      </label>
                    );
                  })}
                </div>
                <div className="flex items-center justify-end gap-2 pt-0.5">
                  <button
                    type="button"
                    onClick={() => setShowCustomExport(false)}
                    className="px-2.5 py-1 rounded-lg text-xs bg-panel border border-edge text-ink-muted hover:text-ink transition-colors"
                  >
                    收合
                  </button>
                  <button
                    type="button"
                    disabled={selectedExportModules.size === 0}
                    onClick={() => void handleExportSelected()}
                    className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg text-xs font-medium bg-accent/20 border border-accent/40 text-accent hover:bg-accent/30 disabled:opacity-40 transition-colors"
                  >
                    <Download size={12} aria-hidden="true" />
                    匯出已勾選{selectedExportModules.size > 0 ? `（${selectedExportModules.size} 項）` : ''}
                  </button>
                </div>
              </div>
            )}

            {/* 匯入預覽與模組勾選 */}
            {pendingImport && (
              <div className="mt-2 p-3.5 rounded-lg bg-warning/10 border border-warning/35 space-y-2.5">
                <div className="flex items-start justify-between gap-2 flex-wrap">
                  <div className="min-w-0 space-y-0.5">
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="text-xs text-ink font-semibold truncate">
                        預覽匯入「{pendingImport.fileName}」
                      </span>
                      {pendingImport.isTemplatePack && (
                        <span className="shrink-0 text-[10px] font-medium px-1.5 py-0.5 rounded bg-accent/15 border border-accent/35 text-accent">
                          模板包
                        </span>
                      )}
                    </div>
                    {pendingImport.meta && (
                      <div className="text-[11px] text-ink-faint font-mono">
                        版本 {pendingImport.meta.appVersion} · 匯出於 {formatDateTime(pendingImport.meta.exportedAt)}
                      </div>
                    )}
                  </div>
                  <div className="flex items-center gap-1.5 text-[11px]">
                    <button
                      type="button"
                      disabled={availableImportTemplateIds.length === 0}
                      onClick={() => setSelectedImportModules(new Set(availableImportTemplateIds))}
                      className="rounded-md border border-accent/35 bg-accent/10 px-2 py-0.5 text-accent hover:bg-accent/20 disabled:opacity-40 transition-colors"
                    >
                      僅匯入模板
                    </button>
                    <button
                      type="button"
                      onClick={() => setSelectedImportModules(new Set(availableImportIds))}
                      className="rounded-md border border-edge bg-surface px-2 py-0.5 text-ink-muted hover:text-ink transition-colors"
                    >
                      全選可匯入
                    </button>
                    {selectedImportModules.size > 0 && (
                      <button
                        type="button"
                        onClick={() => setSelectedImportModules(new Set())}
                        className="px-1.5 py-0.5 text-ink-faint hover:text-ink"
                      >
                        取消勾選
                      </button>
                    )}
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                  {pendingImport.modules.map((mod) => {
                    const checked = mod.available && selectedImportModules.has(mod.id);
                    return (
                      <label
                        key={mod.id}
                        className={`flex items-start gap-2 rounded-lg border px-2.5 py-1.5 transition-colors ${
                          !mod.available
                            ? 'border-edge/40 bg-surface/25 opacity-55 cursor-not-allowed'
                            : checked
                              ? 'border-accent/55 bg-panel cursor-pointer'
                              : 'border-edge/70 bg-surface/50 hover:bg-surface/85 cursor-pointer'
                        }`}
                      >
                        <input
                          type="checkbox"
                          disabled={!mod.available}
                          checked={checked}
                          onChange={() => toggleImportModule(mod.id)}
                          className="mt-0.5 h-3.5 w-3.5 shrink-0 accent-accent"
                        />
                        <div className="min-w-0">
                          <div className="text-xs font-medium text-ink">{mod.label}</div>
                          <div className="text-[11px] text-ink-faint truncate">{mod.detail}</div>
                        </div>
                      </label>
                    );
                  })}
                </div>

                <div className="space-y-1 text-[11px] text-ink-muted leading-relaxed">
                  <div>
                    {selectedImportModules.size === 0
                      ? '請勾選至少一個要匯入的模組。'
                      : isFullSelectedImport
                        ? '將覆蓋全部已勾選模組（系統會先自動把現在的資料存成今日快照供反悔）。'
                        : `僅覆蓋已勾選的 ${selectedImportModules.size} 個模組，其餘現有資料保留不覆蓋；匯入前會自動留存今日快照供反悔。`}
                  </div>
                  {hasImportCrossModuleWarning && (
                    <div className="text-warning">
                      跨模組提醒：未同步匯入專案時，無法對應的待辦將自動歸入「日常行政/雜項」，樣品保留板號並解除舊專案連結。
                    </div>
                  )}
                </div>

                <div className="flex items-center gap-2 pt-0.5">
                  <button
                    type="button"
                    disabled={selectedImportModules.size === 0}
                    onClick={() => void handleConfirmImport()}
                    className="px-3 py-1 rounded-lg text-xs font-medium bg-danger/20 border border-danger/40 text-danger hover:bg-danger/30 disabled:opacity-40 transition-colors"
                  >
                    確認匯入{selectedImportModules.size > 0 ? `（${selectedImportModules.size} 項）` : ''}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setPendingImport(null);
                      setSelectedImportModules(new Set());
                    }}
                    className="px-3 py-1 rounded-lg text-xs bg-surface border border-edge text-ink-muted hover:text-ink transition-colors"
                  >
                    取消
                  </button>
                </div>
              </div>
            )}
          </section>

          {/* 自動備份資料夾 */}
          <section className="p-5 bg-panel/60 border border-edge rounded-xl space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-sm font-semibold text-ink-subtle">
                <FolderCheck size={15} className="text-accent" aria-hidden="true" />
                <span>自動備份資料夾</span>
              </div>
              <span className={`text-[11px] px-2 py-0.5 rounded-full border font-medium ${folderStatusBadge.style}`}>
                {folderStatusBadge.label}
              </span>
            </div>

            {!isFolderBackupSupported() && (
              <p className="text-xs text-ink-faint">此瀏覽器不支援自動備份資料夾（需要 Chrome 或 Edge）。</p>
            )}
            {isFolderBackupSupported() && folderStatus && !folderStatus.folderName && (
              <>
                <p className="text-xs text-ink-faint">
                  選定本機資料夾後，資料異動 30 秒後自動寫入當日完整備份（保留最近 14 天）。
                </p>
                <button
                  type="button"
                  onClick={handleChooseFolder}
                  className="flex items-center gap-2 px-3.5 py-2 bg-surface border border-edge text-ink-subtle rounded-lg text-xs font-medium hover:border-accent/40 hover:text-accent transition-colors"
                >
                  <FolderOpen size={14} />
                  選擇備份資料夾
                </button>
              </>
            )}
            {isFolderBackupSupported() && folderStatus?.folderName && (
              <div className="space-y-2.5">
                <div className="flex items-center gap-2 text-xs text-ink-subtle">
                  <FolderCheck size={14} className="text-success shrink-0" />
                  <span>備份資料夾：<span className="font-medium text-ink">{folderStatus.folderName}</span></span>
                </div>
                <div className="text-[11px] text-ink-faint">
                  上次備份：{folderStatus.lastBackupAt ? formatDateTime(folderStatus.lastBackupAt) : '尚未備份'}
                </div>
                {folderStatus.permission !== 'granted' && (
                  <div className="text-xs text-warning">
                    瀏覽器已收回資料夾權限，請重新授權以繼續自動備份。
                  </div>
                )}
                <div className="flex items-center gap-2.5 flex-wrap">
                  {folderStatus.permission !== 'granted' ? (
                    <button
                      type="button"
                      onClick={handleReauthorize}
                      className="px-3 py-1.5 bg-warning/20 border border-warning/40 text-warning rounded-lg text-xs hover:bg-warning/30 transition-colors"
                    >
                      重新授權
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={handleBackupNow}
                      className="px-3 py-1.5 bg-surface border border-edge text-ink-subtle rounded-lg text-xs hover:bg-raised transition-colors"
                    >
                      立即備份
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={handleDisable}
                    className="px-2.5 py-1.5 text-ink-faint hover:text-ink-subtle text-xs transition-colors"
                  >
                    停用自動備份
                  </button>
                </div>
              </div>
            )}
            {backupMessage && (
              <p className={`text-xs ${backupMessage.tone === 'error' ? 'text-danger' : 'text-success'}`}>
                {backupMessage.text}
              </p>
            )}
          </section>

          {/* 本機每日快照 */}
          <section className="p-5 bg-panel/60 border border-edge rounded-xl space-y-3">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <div className="flex items-center gap-2 text-sm font-semibold text-ink-subtle">
                <History size={15} className="text-accent" aria-hidden="true" />
                <span>本機每日快照</span>
                <span className="text-xs font-normal text-ink-faint">（保留 5 份）</span>
              </div>
              <button
                type="button"
                onClick={handleSaveSnapshotNow}
                className="flex items-center gap-1.5 text-xs px-2.5 py-1 rounded-lg bg-surface border border-edge text-ink-subtle hover:border-accent/40 hover:text-accent transition-colors"
              >
                <Camera size={13} aria-hidden="true" />
                立即留存快照
              </button>
            </div>
            <p className="text-xs text-ink-faint">
              每天首次開啟自動保留一份還原點，大改資料或匯入前也會自動留存。
            </p>
            {snapshotMessage && <p className="text-xs text-success">{snapshotMessage}</p>}
            {snapshots.length === 0 && <p className="text-xs text-ink-faint">還沒有快照。</p>}
            <div className="space-y-1.5">
              {snapshots.map((s) => {
                const isConfirming = confirmRestoreDate === s.date;
                return (
                  <div key={s.date} className="bg-surface/50 border border-edge/50 rounded-lg overflow-hidden">
                    <div className="flex items-center justify-between px-3 py-2">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <History size={13} className="text-ink-faint shrink-0" />
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <span className="text-xs font-mono text-ink-subtle">{s.date}</span>
                            <span className="text-[10px] font-mono text-ink-faint/80">
                              {formatDateTime(s.savedAt).slice(11)}
                            </span>
                          </div>
                          <div className="text-[11px] text-ink-faint truncate">
                            {s.counts.map((c) => `${c.label} ${c.value}`).join(' · ')}
                          </div>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => setConfirmRestoreDate(isConfirming ? null : s.date)}
                        className={`text-xs px-2.5 py-1 rounded-lg shrink-0 ml-3 transition-colors ${
                          isConfirming
                            ? 'bg-warning/20 border border-warning/40 text-warning'
                            : 'bg-surface border border-edge text-ink-muted hover:text-ink'
                        }`}
                      >
                        {isConfirming ? '收合預覽' : '還原'}
                      </button>
                    </div>

                    {isConfirming && (
                      <div className="border-t border-warning/35 bg-warning/10 px-3 py-2.5 space-y-2">
                        <div className="text-xs font-medium text-ink">
                          確認以 {s.date} 快照完全取代目前本機資料？
                        </div>
                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                          {s.counts.map((c) => {
                            const currVal = currentCountByLabel[c.label] ?? 0;
                            const changed = currVal !== c.value;
                            return (
                              <div
                                key={c.label}
                                className={`rounded-md border px-2 py-1 text-[11px] ${
                                  changed
                                    ? 'border-warning/45 bg-panel/85 text-ink'
                                    : 'border-edge/60 bg-panel/50 text-ink-muted'
                                }`}
                              >
                                <div className="text-[10px] text-ink-faint">{c.label}</div>
                                <div className="font-mono tabular-nums">
                                  <span className="text-ink-faint">{currVal}</span>
                                  <span className="mx-1 text-ink-faint/70">→</span>
                                  <span className={changed ? 'font-semibold text-warning' : 'text-ink-subtle'}>
                                    {c.value}
                                  </span>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                        <p className="text-[11px] text-ink-faint">
                          還原前會先將目前資料蓋存為今日快照，若結果不符可再次還原。
                        </p>
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => handleConfirmRestoreSnapshot(s.date)}
                            className="px-2.5 py-1 rounded-lg text-xs font-medium bg-danger/20 border border-danger/40 text-danger hover:bg-danger/30 transition-colors"
                          >
                            確認覆蓋還原
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmRestoreDate(null)}
                            className="px-2.5 py-1 rounded-lg text-xs bg-surface border border-edge text-ink-muted hover:text-ink transition-colors"
                          >
                            取消
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </section>
        </div>

        {/* 右欄：MD 匯入規格 ＋ 清除本機資料 */}
        <div className="lg:col-span-6 space-y-5">
          {/* 待辦 MD 匯入格式規格（給公司 AI 用） */}
          <section className="p-5 bg-panel/60 border border-edge rounded-xl space-y-3">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <div className="flex items-center gap-2 text-sm font-semibold text-ink-subtle">
                <FileText size={15} className="text-accent" aria-hidden="true" />
                <span>待辦 MD 匯入規格</span>
              </div>
              <button
                type="button"
                onClick={() => void handleCopyMdSpec()}
                className={`flex items-center gap-1.5 text-xs px-2.5 py-1 rounded-lg border transition-colors ${
                  copiedMdSpec
                    ? 'bg-success/15 border-success/40 text-success'
                    : 'bg-accent/15 border-accent/35 text-accent hover:bg-accent/25'
                }`}
              >
                {copiedMdSpec ? <Check size={13} aria-hidden="true" /> : <Copy size={13} aria-hidden="true" />}
                {copiedMdSpec ? '已複製規範' : '複製給公司 AI'}
              </button>
            </div>

            <p className="text-xs text-ink-faint">
              待辦頁「匯入 MD」相容<span className="text-ink-subtle">每日異動（Delta）</span>與<span className="text-ink-subtle">完整四象限清單</span>，欄序與同義名稱皆具容錯。
            </p>

            <div className="rounded-lg bg-surface/55 border border-edge/60 p-3 space-y-1.5 text-xs text-ink-muted">
              <div>
                <span className="font-semibold text-ink-subtle">區段標題：</span>
                <span className="font-mono text-[11px]">## 今日新增</span>、
                <span className="font-mono text-[11px]">## 項目進展（狀態更新）</span>、
                <span className="font-mono text-[11px]">## 已移除（結案）</span>
              </div>
              <div>
                <span className="font-semibold text-ink-subtle">必填欄位：</span>
                <span className="text-ink">項目、分類</span>
                <span className="text-ink-faint">（進展加「最新狀態」；移除用「原分類＋結案依據」）</span>
              </div>
              <div>
                <span className="font-semibold text-ink-subtle">選填欄位：</span>
                <span className="text-ink-subtle"># 編號（可有可無）、來源、記錄日期、期限（YYYY-MM-DD）、狀態</span>
              </div>
              <div>
                <span className="font-semibold text-ink-subtle">分類寫法：</span>
                <span className="font-mono text-[11px]">短期・待我處理</span> / <span className="font-mono text-[11px]">短期・等對方回覆</span> / <span className="font-mono text-[11px]">長期・待我處理</span> / <span className="font-mono text-[11px]">長期・等對方回覆</span>
              </div>
              <div className="pt-1 border-t border-edge/50 text-[11px] text-ink-faint leading-relaxed">
                不放 <span className="font-mono">#</span> 編號時，同一筆任務更新或結案請保持原「項目」標題不變，新進展寫在「最新狀態」。
              </div>
            </div>

            <div>
              <button
                type="button"
                onClick={() => setShowMdPrompt((v) => !v)}
                aria-expanded={showMdPrompt}
                className="flex items-center gap-1 text-xs text-ink-muted hover:text-ink transition-colors"
              >
                {showMdPrompt ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
                {showMdPrompt ? '收合給公司 AI 的提示詞全文' : '查看給公司 AI 的提示詞全文'}
              </button>
              {showMdPrompt && (
                <pre className="mt-2 rounded-lg bg-surface border border-edge p-3 text-[11px] leading-relaxed text-ink-subtle whitespace-pre-wrap break-words font-mono">
                  {WORK_MEMO_AI_SPEC}
                </pre>
              )}
            </div>
          </section>

          {/* 清除本機資料（移除 DATA） */}
          <section className="p-5 bg-panel/60 border border-danger/30 rounded-xl space-y-3">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <div className="flex items-center gap-2 text-sm font-semibold text-danger">
                <Trash2 size={15} aria-hidden="true" />
                <span>清除本機資料</span>
              </div>
              <div className="flex items-center gap-1.5 text-[11px]">
                <button
                  type="button"
                  onClick={() => applyClearPreset(BUSINESS_CLEAR_MODULES)}
                  className="rounded-md border border-edge bg-surface px-2 py-0.5 text-ink-muted hover:text-ink transition-colors"
                >
                  僅清業務資料
                </button>
                <button
                  type="button"
                  onClick={() => applyClearPreset(ALL_CLEAR_MODULES)}
                  className="rounded-md border border-danger/35 bg-danger/10 px-2 py-0.5 text-danger hover:bg-danger/20 transition-colors"
                >
                  全選重置
                </button>
                {selectedClearModules.size > 0 && (
                  <button
                    type="button"
                    onClick={() => applyClearPreset([])}
                    className="px-1.5 py-0.5 text-ink-faint hover:text-ink"
                  >
                    取消勾選
                  </button>
                )}
              </div>
            </div>

            <p className="text-xs text-ink-faint">
              可勾選要移除的模組（例如清空測試專案／待辦但保留自訂範本與總表欄位），或全選恢復初始狀態。
            </p>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {clearModuleOptions.map((opt) => {
                const checked = selectedClearModules.has(opt.id);
                return (
                  <label
                    key={opt.id}
                    className={`flex items-start gap-2.5 rounded-lg border px-3 py-2 cursor-pointer transition-colors ${
                      checked
                        ? 'border-danger/50 bg-danger/10'
                        : 'border-edge/70 bg-surface/45 hover:bg-surface/80'
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => toggleClearModule(opt.id)}
                      className="mt-0.5 h-3.5 w-3.5 shrink-0 accent-danger"
                    />
                    <div className="min-w-0">
                      <div className="text-xs font-medium text-ink">{opt.label}</div>
                      <div className="text-[11px] text-ink-faint truncate">{opt.detail}</div>
                    </div>
                  </label>
                );
              })}
            </div>

            {clearStatus && (
              <p className={`text-xs ${clearStatus.tone === 'error' ? 'text-danger' : 'text-success'}`}>
                {clearStatus.text}
              </p>
            )}

            {!confirmingClear ? (
              <div className="flex items-center justify-between gap-2 pt-1 flex-wrap">
                <button
                  type="button"
                  onClick={() => void exportBackup()}
                  className="text-xs text-accent hover:underline"
                >
                  清除前先匯出備份 JSON
                </button>
                <button
                  type="button"
                  disabled={selectedClearModules.size === 0}
                  onClick={() => setConfirmingClear(true)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-danger/45 bg-danger/15 px-3 py-1.5 text-xs font-medium text-danger hover:bg-danger/25 disabled:opacity-40 transition-colors"
                >
                  <Trash2 size={13} aria-hidden="true" />
                  清除已勾選{selectedClearModules.size > 0 ? `（${selectedClearModules.size} 項）` : ''}
                </button>
              </div>
            ) : (
              <div className="rounded-lg border border-danger/45 bg-danger/10 p-3 space-y-2">
                <div className="flex items-start gap-2 text-xs text-danger font-medium">
                  <AlertTriangle size={14} className="shrink-0 mt-0.5" aria-hidden="true" />
                  <span>確定要永久清除：{selectedClearLabels.join('、')}？</span>
                </div>
                <p className="text-[11px] text-ink-muted">
                  {selectedClearModules.has('snapshots')
                    ? '已勾選移除「本機每日快照」，清除後無法從快照復原，建議先匯出 JSON 備份。'
                    : '未勾選「本機每日快照」，系統會在清除前先自動存一份今日快照供反悔。'}
                </p>
                <div className="flex items-center gap-2 pt-0.5">
                  <button
                    type="button"
                    onClick={() => void handleConfirmClearData()}
                    className="rounded-lg bg-danger px-3 py-1 text-xs font-medium text-canvas hover:bg-danger/85 transition-colors"
                  >
                    確認永久清除
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmingClear(false)}
                    className="rounded-lg border border-edge bg-surface px-3 py-1 text-xs text-ink-muted hover:text-ink transition-colors"
                  >
                    取消
                  </button>
                </div>
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
