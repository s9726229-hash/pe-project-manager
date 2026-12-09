import { useEffect, useRef, useState } from 'react';
import {
  Camera,
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  Database,
  Download,
  FileText,
  FolderCheck,
  FolderOpen,
  HardDrive,
  History,
  Moon,
  Palette,
  Sun,
  Upload,
} from 'lucide-react';
import {
  applyFullBackupData,
  countRealProjects,
  exportBackup,
  parseBackupFile,
  type BackupCountSummary,
} from '../services/backup';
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

const STORAGE_QUOTA_BYTES = 5 * 1024 * 1024; // 瀏覽器 localStorage 常見上限約 5 MB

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

function measureStorageBytes(): { appBytes: number; snapshotBytes: number } {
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
  return { appBytes, snapshotBytes };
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
  summary: BackupCountSummary[];
}

export default function Settings() {
  const { theme, setTheme } = useTheme();
  const [importStatus, setImportStatus] = useState<'idle' | 'ok' | 'error'>('idle');
  const [importError, setImportError] = useState('');
  const [pendingImport, setPendingImport] = useState<PendingImport | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [folderStatus, setFolderStatus] = useState<FolderBackupStatus | null>(null);
  const [backupMessage, setBackupMessage] = useState<{ text: string; tone: 'success' | 'error' } | null>(null);
  const [snapshots, setSnapshots] = useState<SnapshotInfo[]>([]);
  const [snapshotMessage, setSnapshotMessage] = useState<string | null>(null);
  const [confirmRestoreDate, setConfirmRestoreDate] = useState<string | null>(null);
  const [storageUsage, setStorageUsage] = useState(() => measureStorageBytes());
  const [imageStats, setImageStats] = useState<{ count: number; totalBytes: number }>({ count: 0, totalBytes: 0 });
  const [copiedMdSpec, setCopiedMdSpec] = useState(false);
  const [showMdPrompt, setShowMdPrompt] = useState(false);
  const copyTimerRef = useRef<number | null>(null);

  async function refreshFolderStatus() {
    setFolderStatus(await getFolderBackupStatus());
  }

  function refreshSnapshotsAndUsage() {
    setSnapshots(getSnapshots());
    setStorageUsage(measureStorageBytes());
    void getImageStorageStats().then(setImageStats);
  }

  useEffect(() => {
    void refreshFolderStatus();
    refreshSnapshotsAndUsage();
    return () => {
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

  const stats = [
    { label: '專案', value: countRealProjects(readStoredArray(STORAGE_KEYS.projects)) },
    { label: '待辦事項', value: getCount(STORAGE_KEYS.tasks) },
    { label: '知識庫筆記', value: getCount(STORAGE_KEYS.knowledgeNotes) },
    { label: '主控/Other', value: getCount(STORAGE_KEYS.programs) },
    { label: '範本', value: getCount(STORAGE_KEYS.templates) },
    { label: '規格欄位', value: getCount(STORAGE_KEYS.specFields) },
  ];

  const totalBytes = storageUsage.appBytes + storageUsage.snapshotBytes;
  const usagePct = Math.min(100, Math.round((totalBytes / STORAGE_QUOTA_BYTES) * 100));
  const usageBarColor = usagePct >= 80 ? 'bg-danger' : usagePct >= 60 ? 'bg-warning' : 'bg-info';

  async function handleImport(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setImportStatus('idle');
    setImportError('');
    try {
      const { data, summary } = await parseBackupFile(file);
      setPendingImport({ fileName: file.name, data, summary });
    } catch (err) {
      setPendingImport(null);
      setImportStatus('error');
      setImportError(err instanceof Error ? err.message : '檔案格式錯誤，請確認是正確的備份檔。');
    }
    e.target.value = '';
  }

  async function handleConfirmImport() {
    if (!pendingImport) return;
    try {
      saveSafetySnapshotNow();
      await applyFullBackupData(pendingImport.data);
      setPendingImport(null);
      setImportStatus('ok');
      setTimeout(() => window.location.reload(), 800);
    } catch (err) {
      setPendingImport(null);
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

  function handleRestore(date: string) {
    if (confirmRestoreDate !== date) {
      setConfirmRestoreDate(date);
      return;
    }
    if (restoreSnapshot(date)) {
      window.location.reload();
    } else {
      setBackupMessage({ text: '還原失敗。', tone: 'error' });
      setConfirmRestoreDate(null);
    }
  }

  const folderStatusBadge = !isFolderBackupSupported()
    ? { label: '瀏覽器不支援', style: 'text-ink-faint bg-surface border-edge' }
    : !folderStatus?.folderName
      ? { label: '未設定', style: 'text-ink-muted bg-surface border-edge' }
      : folderStatus.permission === 'granted'
        ? { label: '運作中', style: 'text-success bg-success/10 border-success/30' }
        : { label: '需重新授權', style: 'text-warning bg-warning/10 border-warning/30' };

  return (
    <div className="max-w-5xl">
      <div className="mb-6">
        <h1 className="text-2xl font-semibold">設定</h1>
        <p className="text-ink-muted mt-1 text-sm">外觀主題、本機資料概覽、MD 匯入規格與雙層備份管理。</p>
      </div>

      {/* 雙欄平衡佈局：左欄（關於＋外觀）｜右欄（自動備份＋資料快照＋手動備份） */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* 左欄：5 欄 */}
        <div className="lg:col-span-5 space-y-5">
          {/* 關於與資料概覽 */}
          <section className="p-5 bg-panel/60 border border-edge rounded-xl space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-sm font-semibold text-ink-subtle">
                <Database size={15} className="text-accent" aria-hidden="true" />
                <span>關於與資料概覽</span>
              </div>
              <span className="text-xs text-accent font-mono bg-accent/10 border border-accent/25 px-2 py-0.5 rounded">
                v1.13
              </span>
            </div>

            <div className="text-xs text-ink-faint">PE Project Manager · 單人本機 NPI 工作台</div>

            <div className="grid grid-cols-3 gap-2.5">
              {stats.map((s) => (
                <div key={s.label} className="text-center bg-surface/60 border border-edge/50 rounded-lg py-2.5 px-1">
                  <div className="text-lg font-semibold text-ink tabular-nums">{s.value}</div>
                  <div className="text-[11px] text-ink-faint mt-0.5">{s.label}</div>
                </div>
              ))}
            </div>

            {/* 本機儲存空間監控 */}
            <div className="pt-3 border-t border-edge/70 space-y-1.5">
              <div className="flex items-center justify-between text-xs">
                <span className="flex items-center gap-1.5 text-ink-muted">
                  <HardDrive size={13} className="text-ink-faint" aria-hidden="true" />
                  瀏覽器本機空間
                </span>
                <span className="font-mono text-ink-subtle tabular-nums">
                  {formatBytes(totalBytes)} / 5 MB ({usagePct}%)
                </span>
              </div>
              <div className="h-1.5 bg-surface rounded-full overflow-hidden">
                <div className={`h-full rounded-full transition-all ${usageBarColor}`} style={{ width: `${Math.max(usagePct, 2)}%` }} />
              </div>
              <div className="flex items-center justify-between text-[11px] text-ink-faint font-mono">
                <span>主資料 {formatBytes(storageUsage.appBytes)}</span>
                <span>快照 {formatBytes(storageUsage.snapshotBytes)}</span>
              </div>
              <div className="flex items-center justify-between text-[11px] text-ink-faint pt-1 border-t border-edge/50">
                <span>圖片庫（IndexedDB）</span>
                <span className="font-mono text-ink-muted">
                  {imageStats.count > 0
                    ? `${imageStats.count} 張 · ${formatBytes(imageStats.totalBytes)}（不佔 5 MB 配額）`
                    : '0 張（不佔 5 MB 配額）'}
                </span>
              </div>
            </div>
          </section>

          {/* 外觀主題 */}
          <section className="p-5 bg-panel/60 border border-edge rounded-xl space-y-3">
            <div className="flex items-center gap-2 text-sm font-semibold text-ink-subtle">
              <Palette size={15} className="text-accent" aria-hidden="true" />
              <span>外觀主題</span>
            </div>
            <p className="text-xs text-ink-faint">設定會自動保存並隨備份檔一同匯出。</p>
            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                aria-pressed={theme === 'dark'}
                onClick={() => setTheme('dark')}
                className={`flex items-center gap-2.5 rounded-lg border px-3 py-2.5 text-left transition-colors ${
                  theme === 'dark'
                    ? 'border-accent/50 bg-accent/15 text-accent'
                    : 'border-edge bg-surface/50 text-ink-muted hover:text-ink'
                }`}
              >
                <Moon size={16} className="shrink-0" aria-hidden="true" />
                <div>
                  <div className="text-xs font-semibold">深夜暗色</div>
                  <div className="text-[10px] opacity-75">低眩光暗藍底</div>
                </div>
              </button>
              <button
                type="button"
                aria-pressed={theme === 'warm-light'}
                onClick={() => setTheme('warm-light')}
                className={`flex items-center gap-2.5 rounded-lg border px-3 py-2.5 text-left transition-colors ${
                  theme === 'warm-light'
                    ? 'border-accent/50 bg-accent/15 text-accent'
                    : 'border-edge bg-surface/50 text-ink-muted hover:text-ink'
                }`}
              >
                <Sun size={16} className="shrink-0" aria-hidden="true" />
                <div>
                  <div className="text-xs font-semibold">暖色亮白</div>
                  <div className="text-[10px] opacity-75">護眼紙感暖色</div>
                </div>
              </button>
            </div>
          </section>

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
              待辦頁「匯入 MD」同時相容<span className="text-ink-subtle">每日異動（Delta）</span>與<span className="text-ink-subtle">完整四象限清單</span>；欄位順序與同義名稱皆具容錯。
            </p>

            <div className="rounded-lg bg-surface/55 border border-edge/60 p-3 space-y-2 text-xs text-ink-muted">
              <div>
                <span className="font-semibold text-ink-subtle">區段標題：</span>
                <span className="font-mono text-[11px]">## 今日新增</span>、
                <span className="font-mono text-[11px]">## 項目進展（狀態更新）</span>、
                <span className="font-mono text-[11px]">## 已移除（結案）</span>
                <span className="text-ink-faint">（無異動可省）</span>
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
                同步提醒：不放 <span className="font-mono">#</span> 編號時，同一筆任務更新或結案請保持原「項目」標題不變，新進展寫在「最新狀態」；文中保留板號／主控名可自動歸類專案。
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
        </div>

        {/* 右欄：7 欄 */}
        <div className="lg:col-span-7 space-y-5">
          {/* 自動備份 */}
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
                  選擇一個本機資料夾後，資料有變動 30 秒後會自動寫入當日備份檔（保留最近 14 天），不用再手動匯出。
                </p>
                <button
                  type="button"
                  onClick={handleChooseFolder}
                  className="flex items-center gap-2 px-4 py-2 bg-accent/20 border border-accent/40 text-accent rounded-lg text-sm hover:bg-accent/30 transition-colors"
                >
                  <FolderOpen size={15} />
                  選擇備份資料夾
                </button>
              </>
            )}
            {isFolderBackupSupported() && folderStatus?.folderName && (
              <div className="space-y-3">
                <div className="flex items-center gap-2 text-sm text-ink-subtle">
                  <FolderCheck size={15} className="text-success" />
                  備份資料夾：<span className="font-medium">{folderStatus.folderName}</span>
                </div>
                <div className="text-xs text-ink-faint">
                  上次備份：{folderStatus.lastBackupAt ? formatDateTime(folderStatus.lastBackupAt) : '尚未備份'}
                </div>
                {folderStatus.permission !== 'granted' && (
                  <div className="text-xs text-warning">
                    瀏覽器已收回資料夾權限（隔一段時間會發生），請重新授權以繼續自動備份。
                  </div>
                )}
                <div className="flex items-center gap-3 flex-wrap">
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
                    className="px-3 py-1.5 text-ink-faint hover:text-ink-subtle text-xs transition-colors"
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

          {/* 資料快照 */}
          <section className="p-5 bg-panel/60 border border-edge rounded-xl space-y-3">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <div className="flex items-center gap-2 text-sm font-semibold text-ink-subtle">
                <History size={15} className="text-accent" aria-hidden="true" />
                <span>資料快照</span>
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
              每天第一次打開 App 自動保留一份當時的資料，大改排程前也可先手動留存還原點。
            </p>
            {snapshotMessage && <p className="text-xs text-success">{snapshotMessage}</p>}
            {snapshots.length === 0 && <p className="text-xs text-ink-faint">還沒有快照。</p>}
            <div className="space-y-2">
              {snapshots.map((s) => (
                <div key={s.date} className="flex items-center justify-between bg-surface/50 border border-edge/50 rounded-lg px-3 py-2">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <History size={14} className="text-ink-faint shrink-0" />
                    <div className="min-w-0">
                      <div className="text-sm font-mono text-ink-subtle">{s.date}</div>
                      <div className="text-[11px] text-ink-faint truncate">
                        {s.counts.map((c) => `${c.label} ${c.value}`).join(' · ')}
                      </div>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleRestore(s.date)}
                    onMouseLeave={() => { if (confirmRestoreDate === s.date) setConfirmRestoreDate(null); }}
                    className={`text-xs px-3 py-1 rounded-lg shrink-0 ml-3 transition-colors ${
                      confirmRestoreDate === s.date
                        ? 'bg-danger/20 border border-danger/40 text-danger'
                        : 'bg-surface border border-edge text-ink-muted hover:text-ink'
                    }`}
                  >
                    {confirmRestoreDate === s.date ? '確認還原?' : '還原'}
                  </button>
                </div>
              ))}
            </div>
          </section>

          {/* 手動備份 */}
          <section className="p-5 bg-panel/60 border border-edge rounded-xl space-y-3">
            <div className="flex items-center gap-2 text-sm font-semibold text-ink-subtle">
              <Download size={15} className="text-accent" aria-hidden="true" />
              <span>手動備份與還原</span>
            </div>
            <p className="text-xs text-ink-faint">
              所有資料存在瀏覽器本機。匯出的 JSON 可以在其他電腦或瀏覽器匯入還原。
            </p>
            <div className="flex items-center gap-3 flex-wrap">
              <button
                type="button"
                onClick={() => void exportBackup()}
                className="flex items-center gap-2 px-4 py-2 bg-accent/20 border border-accent/40 text-accent rounded-lg text-sm hover:bg-accent/30 transition-colors"
              >
                <Download size={15} />
                匯出備份 JSON
              </button>
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="flex items-center gap-2 px-4 py-2 bg-surface border border-edge text-ink-subtle rounded-lg text-sm hover:bg-raised transition-colors"
              >
                <Upload size={15} />
                匯入還原
              </button>
              <input ref={fileInputRef} type="file" accept=".json" className="hidden" onChange={handleImport} />
              {importStatus === 'ok' && <span className="text-xs text-success">匯入成功，重新載入中...</span>}
              {importStatus === 'error' && (
                <span className="text-xs text-danger">{importError || '檔案格式錯誤，請確認是正確的備份檔。'}</span>
              )}
            </div>
            {pendingImport && (
              <div className="mt-2 p-3 rounded-lg bg-warning/10 border border-warning/30 space-y-2">
                <div className="text-xs text-ink font-medium">
                  確認從「{pendingImport.fileName}」還原備份？
                </div>
                <div className="text-[11px] text-ink-muted">
                  內容摘要：{pendingImport.summary.map((c) => `${c.label} ${c.value}`).join(' · ')}
                </div>
                <div className="text-[11px] text-ink-faint">
                  匯入將會覆蓋目前全部資料（系統會先自動把現在的資料存成今日快照供反悔）。
                </div>
                <div className="flex items-center gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => void handleConfirmImport()}
                    className="px-3 py-1 rounded-lg text-xs bg-danger/20 border border-danger/40 text-danger hover:bg-danger/30 transition-colors"
                  >
                    確認覆蓋還原
                  </button>
                  <button
                    type="button"
                    onClick={() => setPendingImport(null)}
                    className="px-3 py-1 rounded-lg text-xs bg-surface border border-edge text-ink-muted hover:text-ink transition-colors"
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
