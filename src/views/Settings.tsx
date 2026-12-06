import { useEffect, useRef, useState } from 'react';
import { Download, FolderCheck, FolderOpen, History, Upload } from 'lucide-react';
import {
  applyBackupData,
  countRealProjects,
  exportBackup,
  parseBackupFile,
  type BackupCountSummary,
} from '../services/backup';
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
  const [importStatus, setImportStatus] = useState<'idle' | 'ok' | 'error'>('idle');
  const [importError, setImportError] = useState('');
  const [pendingImport, setPendingImport] = useState<PendingImport | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [folderStatus, setFolderStatus] = useState<FolderBackupStatus | null>(null);
  const [backupMessage, setBackupMessage] = useState<{ text: string; tone: 'success' | 'error' } | null>(null);
  const [snapshots, setSnapshots] = useState<SnapshotInfo[]>([]);
  const [confirmRestoreDate, setConfirmRestoreDate] = useState<string | null>(null);

  async function refreshFolderStatus() {
    setFolderStatus(await getFolderBackupStatus());
  }

  useEffect(() => {
    void refreshFolderStatus();
    setSnapshots(getSnapshots());
  }, []);

  const stats = [
    { label: '專案', value: countRealProjects(readStoredArray(STORAGE_KEYS.projects)) },
    { label: '待辦事項', value: getCount(STORAGE_KEYS.tasks) },
    { label: '知識庫筆記', value: getCount(STORAGE_KEYS.knowledgeNotes) },
  ];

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

  function handleConfirmImport() {
    if (!pendingImport) return;
    try {
      saveSafetySnapshotNow();
      applyBackupData(pendingImport.data);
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
    setBackupMessage(ok
      ? { text: '備份完成。', tone: 'success' }
      : { text: '備份失敗，請確認資料夾授權。', tone: 'error' });
    await refreshFolderStatus();
  }

  async function handleReauthorize() {
    const ok = await reauthorizeFolder();
    setBackupMessage(ok
      ? { text: '已重新授權並完成備份。', tone: 'success' }
      : { text: '授權未完成。', tone: 'error' });
    await refreshFolderStatus();
  }

  async function handleDisable() {
    await disableFolderBackup();
    setBackupMessage({ text: '已停用自動備份。', tone: 'success' });
    await refreshFolderStatus();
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

  return (
    <div>
      <h1 className="text-2xl font-semibold mb-2">設定</h1>
      <p className="text-ink-muted mb-6 text-sm">應用程式設定與資料管理。</p>

      {/* 關於 */}
      <section className="p-4 bg-panel/60 border border-edge rounded-xl max-w-lg mb-4">
        <h2 className="text-sm font-semibold text-ink-subtle mb-3">關於</h2>
        <div className="flex items-baseline gap-2 mb-3">
          <span className="text-ink font-medium">PE Project Manager</span>
          <span className="text-xs text-ink-faint font-mono">v1.6</span>
        </div>
        <div className="grid grid-cols-3 gap-3">
          {stats.map((s) => (
            <div key={s.label} className="text-center bg-surface/60 rounded-lg py-2 px-1">
              <div className="text-xl font-semibold text-ink">{s.value}</div>
              <div className="text-[11px] text-ink-faint mt-0.5">{s.label}</div>
            </div>
          ))}
        </div>
      </section>

      {/* 自動備份 */}
      <section className="p-4 bg-panel/60 border border-edge rounded-xl max-w-lg mb-4">
        <h2 className="text-sm font-semibold text-ink-subtle mb-1">自動備份</h2>
        {!isFolderBackupSupported() && (
          <p className="text-xs text-ink-faint">此瀏覽器不支援自動備份資料夾（需要 Chrome 或 Edge）。</p>
        )}
        {isFolderBackupSupported() && folderStatus && !folderStatus.folderName && (
          <>
            <p className="text-xs text-ink-faint mb-4">
              選擇一個備份資料夾後，資料有變動就會自動寫入當日備份檔（保留最近 14 天），不用再手動匯出。
            </p>
            <button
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
                  onClick={handleReauthorize}
                  className="px-3 py-1.5 bg-warning/20 border border-warning/40 text-warning rounded-lg text-xs hover:bg-warning/30 transition-colors"
                >
                  重新授權
                </button>
              ) : (
                <button
                  onClick={handleBackupNow}
                  className="px-3 py-1.5 bg-surface border border-edge text-ink-subtle rounded-lg text-xs hover:bg-raised transition-colors"
                >
                  立即備份
                </button>
              )}
              <button
                onClick={handleDisable}
                className="px-3 py-1.5 text-ink-faint hover:text-ink-subtle text-xs transition-colors"
              >
                停用自動備份
              </button>
            </div>
          </div>
        )}
        {backupMessage && (
          <p className={`text-xs mt-3 ${backupMessage.tone === 'error' ? 'text-danger' : 'text-success'}`}>
            {backupMessage.text}
          </p>
        )}
      </section>

      {/* 資料快照 */}
      <section className="p-4 bg-panel/60 border border-edge rounded-xl max-w-lg mb-4">
        <h2 className="text-sm font-semibold text-ink-subtle mb-1">資料快照</h2>
        <p className="text-xs text-ink-faint mb-3">
          每天第一次打開 App 自動保留一份當時的資料（最多 5 份），誤刪或改壞資料時可以還原回那一天的狀態。
        </p>
        {snapshots.length === 0 && <p className="text-xs text-ink-faint">還沒有快照。</p>}
        <div className="space-y-2">
          {snapshots.map((s) => (
            <div key={s.date} className="flex items-center justify-between bg-surface/50 rounded-lg px-3 py-2">
              <div className="flex items-center gap-2 min-w-0">
                <History size={14} className="text-ink-faint shrink-0" />
                <div className="min-w-0">
                  <div className="text-sm text-ink-subtle">{s.date}</div>
                  <div className="text-[11px] text-ink-faint truncate">
                    {s.counts.map((c) => `${c.label} ${c.value}`).join('　·　')}
                  </div>
                </div>
              </div>
              <button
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

      {/* 資料備份 */}
      <section className="p-4 bg-panel/60 border border-edge rounded-xl max-w-lg">
        <h2 className="text-sm font-semibold text-ink-subtle mb-1">手動備份</h2>
        <p className="text-xs text-ink-faint mb-4">
          所有資料存在瀏覽器本機。匯出的 JSON 可以在其他電腦或瀏覽器匯入還原。
        </p>
        <div className="flex items-center gap-3 flex-wrap">
          <button
            onClick={exportBackup}
            className="flex items-center gap-2 px-4 py-2 bg-accent/20 border border-accent/40 text-accent rounded-lg text-sm hover:bg-accent/30 transition-colors"
          >
            <Download size={15} />
            匯出備份 JSON
          </button>
          <button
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
          <div className="mt-4 p-3 rounded-lg bg-warning/10 border border-warning/30 space-y-2">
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
                onClick={handleConfirmImport}
                className="px-3 py-1 rounded-lg text-xs bg-danger/20 border border-danger/40 text-danger hover:bg-danger/30 transition-colors"
              >
                確認覆蓋還原
              </button>
              <button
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
  );
}
