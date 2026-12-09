import { useMemo, useRef, useState } from 'react';
import { CheckCircle2, ClipboardPaste, FileText, RefreshCw, Sparkles, Upload, X } from 'lucide-react';
import type { Program, Project, Task } from '../../types';
import type { SyncMemoBatch } from '../../hooks/useTasks';
import { DEFAULT_PROJECT_ID } from '../../hooks/useProjects';
import { formatProjectFullLabel, resolveTaskScopeLabel, toProgramTaskProjectId } from '../../services/projectUtils';
import { saveSafetySnapshotNow } from '../../services/autoBackup';
import {
  buildMemoImportPlan,
  buildSyncMemoBatch,
  parseWorkMemoMarkdown,
  type MemoImportPlan,
} from '../../services/workMemoImport';

export interface MemoImportSummary {
  created: number;
  updated: number;
  completed: number;
  unchanged: number;
}

interface ImportMemoModalProps {
  open: boolean;
  existingTasks: Task[];
  projects: Project[];
  programs: Program[];
  onClose: () => void;
  onApply: (batch: SyncMemoBatch, summary: MemoImportSummary) => void;
}

export default function ImportMemoModal({
  open,
  existingTasks,
  projects,
  programs,
  onClose,
  onApply,
}: ImportMemoModalProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [inputMode, setInputMode] = useState<'file' | 'paste'>('file');
  const [rawMarkdown, setRawMarkdown] = useState('');
  const [sourceLabel, setSourceLabel] = useState<string>('');
  const [lastUpdated, setLastUpdated] = useState<string | undefined>(undefined);
  const [parseError, setParseError] = useState<string | null>(null);
  const [plan, setPlan] = useState<MemoImportPlan | null>(null);
  const [filterQuadrant, setFilterQuadrant] = useState<'all' | 'me' | 'other' | 'long' | 'unassigned'>('all');

  const selectableProjects = useMemo(
    () => projects.filter((p) => p.id !== DEFAULT_PROJECT_ID && p.status !== '取消'),
    [projects]
  );

  if (!open) return null;

  function resetAll() {
    setRawMarkdown('');
    setSourceLabel('');
    setLastUpdated(undefined);
    setParseError(null);
    setPlan(null);
    setFilterQuadrant('all');
  }

  function handleClose() {
    resetAll();
    onClose();
  }

  function parseAndPreview(markdown: string, label: string) {
    setParseError(null);
    const parsed = parseWorkMemoMarkdown(markdown);
    if (parsed.items.length === 0 && parsed.removedItems.length === 0) {
      if (parsed.sectionCount > 0) {
        setParseError('這份 Markdown 檔案內沒有包含任何新增、更新或移除項目。');
      } else {
        setParseError(
          '找不到可解析的待辦表格。請確認內容包含完整清單（「## 短期｜待我處理」等）或每日異動（「## 今日新增」、「## 項目進展（狀態更新）」、「## 已移除（結案）」）與 Markdown 表格。'
        );
      }
      return;
    }
    const nextPlan = buildMemoImportPlan(parsed.items, existingTasks, projects, programs, {
      mode: parsed.mode,
      removedItems: parsed.removedItems,
    });
    setSourceLabel(label);
    setLastUpdated(parsed.lastUpdated);
    setPlan(nextPlan);
  }

  function handleFileChange(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const content = typeof reader.result === 'string' ? reader.result : '';
      setRawMarkdown(content);
      parseAndPreview(content, file.name);
    };
    reader.onerror = () => {
      setParseError('讀取檔案失敗，請重試或改用貼上 Markdown 內容。');
    };
    reader.readAsText(file, 'utf-8');
  }

  function toggleCreateSelection(key: string) {
    setPlan((prev) =>
      prev
        ? {
            ...prev,
            createItems: prev.createItems.map((d) => (d.key === key ? { ...d, selected: !d.selected } : d)),
          }
        : prev
    );
  }

  function updateCreateProject(key: string, projectId: string) {
    setPlan((prev) =>
      prev
        ? {
            ...prev,
            createItems: prev.createItems.map((d) =>
              d.key === key ? { ...d, projectId, matchReason: undefined } : d
            ),
          }
        : prev
    );
  }

  function setAllCreateSelected(selected: boolean) {
    setPlan((prev) =>
      prev
        ? {
            ...prev,
            createItems: prev.createItems.map((d) => ({ ...d, selected })),
          }
        : prev
    );
  }

  function toggleUpdateSelection(key: string) {
    setPlan((prev) =>
      prev
        ? {
            ...prev,
            updateItems: prev.updateItems.map((d) => (d.key === key ? { ...d, selected: !d.selected } : d)),
          }
        : prev
    );
  }

  function updateExistingProject(key: string, projectId: string) {
    setPlan((prev) =>
      prev
        ? {
            ...prev,
            updateItems: prev.updateItems.map((d) => (d.key === key ? { ...d, projectId } : d)),
          }
        : prev
    );
  }

  function toggleMissingSelection(taskId: string) {
    setPlan((prev) =>
      prev
        ? {
            ...prev,
            missingTasks: prev.missingTasks.map((d) => (d.taskId === taskId ? { ...d, selected: !d.selected } : d)),
          }
        : prev
    );
  }

  function handleConfirm() {
    if (!plan) return;
    const batch = buildSyncMemoBatch(plan);
    saveSafetySnapshotNow();
    onApply(batch, {
      created: batch.toCreate.length,
      updated: batch.toUpdate.length,
      completed: batch.toCompleteIds.length,
      unchanged: plan.unchangedCount,
    });
    handleClose();
  }

  const selectedCreateCount = plan ? plan.createItems.filter((d) => d.selected).length : 0;
  const selectedUpdateCount = plan ? plan.updateItems.filter((d) => d.selected).length : 0;
  const selectedCompleteCount = plan ? plan.missingTasks.filter((d) => d.selected).length : 0;
  const totalSelectedActions = selectedCreateCount + selectedUpdateCount + selectedCompleteCount;

  const unassignedCreateCount = plan
    ? plan.createItems.filter((d) => d.projectId === DEFAULT_PROJECT_ID).length
    : 0;

  const visibleCreateItems = plan
    ? plan.createItems.filter((d) => {
        if (filterQuadrant === 'me') return d.item.waitingOn === 'me';
        if (filterQuadrant === 'other') return d.item.waitingOn === 'other';
        if (filterQuadrant === 'long') return d.item.horizon === 'long';
        if (filterQuadrant === 'unassigned') return d.projectId === DEFAULT_PROJECT_ID;
        return true;
      })
    : [];

  const renderProjectSelect = (
    ariaLabel: string,
    value: string,
    onChange: (nextProjectId: string) => void
  ) => (
    <select
      aria-label={ariaLabel}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      className="w-48 max-w-full rounded-md border border-edge bg-surface px-2 py-1 text-xs text-ink outline-none focus:border-accent"
    >
      <option value={DEFAULT_PROJECT_ID}>日常行政/雜項</option>
      {programs.length > 0 && (
        <optgroup label="主控/Other（平台級）">
          {programs.map((pg) => (
            <option key={pg.id} value={toProgramTaskProjectId(pg.id)}>
              主控：{pg.name}
            </option>
          ))}
        </optgroup>
      )}
      <optgroup label="個別專案">
        {selectableProjects.map((p) => (
          <option key={p.id} value={p.id}>
            {formatProjectFullLabel(p, programs)}
          </option>
        ))}
      </optgroup>
    </select>
  );

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-canvas/80 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label="匯入工作備忘 Markdown"
      onClick={(e) => {
        if (e.target === e.currentTarget) handleClose();
      }}
    >
      <div className="flex max-h-[88vh] w-full max-w-5xl flex-col overflow-hidden rounded-xl border border-edge bg-panel shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between gap-3 border-b border-edge px-5 py-3.5">
          <div className="min-w-0">
            <h2 className="flex items-center gap-2 text-base font-semibold text-ink">
              <FileText size={16} className="text-accent shrink-0" />
              匯入工作備忘 Markdown
            </h2>
            <p className="mt-0.5 text-xs text-ink-faint">
              自動解析「短期／長期」與「待我處理／等對方回覆」，預覽並調整專案分類後再增量同步。
            </p>
          </div>
          <button
            type="button"
            aria-label="關閉匯入視窗"
            onClick={handleClose}
            className="rounded-md p-1.5 text-ink-muted hover:bg-surface hover:text-ink"
          >
            <X size={16} />
          </button>
        </div>

        {/* Body */}
        {!plan ? (
          <div className="space-y-4 overflow-y-auto p-5">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  setInputMode('file');
                  setParseError(null);
                }}
                className={`flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors ${
                  inputMode === 'file'
                    ? 'border-accent/50 bg-accent/15 text-accent'
                    : 'border-edge bg-surface text-ink-muted hover:text-ink'
                }`}
              >
                <Upload size={13} /> 上傳 .md 檔案
              </button>
              <button
                type="button"
                onClick={() => {
                  setInputMode('paste');
                  setParseError(null);
                }}
                className={`flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors ${
                  inputMode === 'paste'
                    ? 'border-accent/50 bg-accent/15 text-accent'
                    : 'border-edge bg-surface text-ink-muted hover:text-ink'
                }`}
              >
                <ClipboardPaste size={13} /> 貼上 Markdown 內容
              </button>
            </div>

            {inputMode === 'file' ? (
              <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-edge bg-surface/40 px-6 py-10 text-center">
                <Upload size={28} className="mb-3 text-accent/80" />
                <p className="text-sm font-medium text-ink">選擇公司下載的待辦備忘 `.md` 檔案</p>
                <p className="mt-1 text-xs text-ink-faint">
                  支援完整四分區清單與「每日異動（今日新增／項目進展／已移除）」格式，重複匯入會依編號增量更新、不產生重複項。
                </p>
                <input
                  ref={fileInputRef}
                  aria-label="選擇 Markdown 檔案"
                  type="file"
                  accept=".md,.markdown,.txt,text/markdown,text/plain"
                  onChange={handleFileChange}
                  className="hidden"
                />
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="mt-4 inline-flex items-center gap-1.5 rounded-lg bg-accent px-4 py-2 text-xs font-medium text-canvas hover:bg-accent/85"
                >
                  <Upload size={14} /> 選擇 .md 檔案
                </button>
              </div>
            ) : (
              <div className="space-y-3">
                <textarea
                  aria-label="貼上 Markdown 備忘內容"
                  rows={12}
                  value={rawMarkdown}
                  onChange={(e) => setRawMarkdown(e.target.value)}
                  placeholder="直接貼上 work_memo_*.md 全文內容..."
                  className="w-full rounded-lg border border-edge bg-surface px-3 py-2.5 font-mono text-xs text-ink outline-none focus:border-accent"
                />
                <div className="flex justify-end">
                  <button
                    type="button"
                    disabled={!rawMarkdown.trim()}
                    onClick={() => parseAndPreview(rawMarkdown, '貼上內容')}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-accent px-4 py-2 text-xs font-medium text-canvas hover:bg-accent/85 disabled:opacity-40"
                  >
                    解析並預覽
                  </button>
                </div>
              </div>
            )}

            {parseError && (
              <div className="rounded-lg border border-danger/30 bg-danger/10 px-3.5 py-2.5 text-xs text-danger">
                {parseError}
              </div>
            )}
          </div>
        ) : (
          <div className="flex min-h-0 flex-1 flex-col">
            {/* Summary toolbar */}
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-edge bg-surface/40 px-5 py-2.5">
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <span className="font-medium text-ink">{sourceLabel}</span>
                {plan.mode === 'delta' && (
                  <span className="rounded-full border border-accent/35 bg-accent/10 px-2 py-0.5 text-[11px] text-accent">
                    每日異動
                  </span>
                )}
                {lastUpdated && <span className="font-mono text-ink-faint">MD 更新：{lastUpdated}</span>}
                <span className="rounded-full border border-accent/30 bg-accent/10 px-2 py-0.5 text-accent">
                  新增 {selectedCreateCount}/{plan.createItems.length}
                </span>
                <span className="rounded-full border border-info/30 bg-info/10 px-2 py-0.5 text-info">
                  更新 {selectedUpdateCount}/{plan.updateItems.length}
                </span>
                <span className="rounded-full border border-edge bg-panel px-2 py-0.5 text-ink-muted">
                  無變動 {plan.unchangedCount}
                </span>
                {plan.missingTasks.length > 0 && (
                  <span className="rounded-full border border-warning/30 bg-warning/10 px-2 py-0.5 text-warning">
                    MD 已移除 {plan.missingTasks.length}
                  </span>
                )}
              </div>
              <button
                type="button"
                onClick={resetAll}
                className="inline-flex items-center gap-1 rounded-md border border-edge bg-panel px-2.5 py-1 text-xs text-ink-muted hover:text-ink"
              >
                <RefreshCw size={12} /> 重新選檔
              </button>
            </div>

            {/* Preview lists */}
            <div className="min-h-0 flex-1 space-y-5 overflow-y-auto px-5 py-4">
              {plan.createItems.length === 0 && plan.updateItems.length === 0 && plan.missingTasks.length === 0 && (
                <div className="flex flex-col items-center justify-center py-12 text-center">
                  <CheckCircle2 size={28} className="mb-2 text-success" />
                  <p className="text-sm font-medium text-ink">資料已完全同步</p>
                  <p className="mt-1 text-xs text-ink-faint">
                    這份 Markdown 的 {plan.unchangedCount} 筆項目皆已存在且無內容變動。
                  </p>
                </div>
              )}

              {/* 1) New items */}
              {plan.createItems.length > 0 && (
                <section className="space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <h3 className="text-xs font-semibold text-accent">將新增的待辦（{plan.createItems.length} 筆）</h3>
                      <div className="flex flex-wrap items-center gap-1 rounded-md border border-edge bg-surface p-0.5 text-[11px]">
                        {(
                          [
                            ['all', '全部'],
                            ['me', '待我處理'],
                            ['other', '等對方'],
                            ['long', '長期'],
                            ['unassigned', `未分類 ${unassignedCreateCount}`],
                          ] as const
                        ).map(([id, label]) => (
                          <button
                            key={id}
                            type="button"
                            onClick={() => setFilterQuadrant(id)}
                            className={`rounded px-2 py-0.5 transition-colors ${
                              filterQuadrant === id ? 'bg-accent/20 text-accent' : 'text-ink-muted hover:text-ink'
                            }`}
                          >
                            {label}
                          </button>
                        ))}
                      </div>
                    </div>
                    <div className="flex items-center gap-2 text-xs">
                      <button
                        type="button"
                        onClick={() => setAllCreateSelected(true)}
                        className="text-accent hover:underline"
                      >
                        全選
                      </button>
                      <span className="text-ink-faint">/</span>
                      <button
                        type="button"
                        onClick={() => setAllCreateSelected(false)}
                        className="text-ink-muted hover:text-ink"
                      >
                        取消全選
                      </button>
                    </div>
                  </div>

                  <div className="divide-y divide-edge/60 rounded-lg border border-edge bg-surface/25">
                    {visibleCreateItems.map((draft) => (
                      <div
                        key={draft.key}
                        className={`flex flex-col gap-2 px-3 py-2.5 sm:flex-row sm:items-start ${
                          draft.selected ? '' : 'opacity-45'
                        }`}
                      >
                        <div className="flex min-w-0 flex-1 items-start gap-2.5">
                          <input
                            type="checkbox"
                            aria-label={`勾選匯入 ${draft.item.title}`}
                            checked={draft.selected}
                            onChange={() => toggleCreateSelection(draft.key)}
                            className="mt-1 h-3.5 w-3.5 shrink-0 accent-accent"
                          />
                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="rounded bg-surface px-1.5 py-0.5 font-mono text-[11px] text-ink-muted">
                                {draft.item.displayRef}
                              </span>
                              <span
                                className={`rounded border px-1.5 py-0.5 text-[11px] ${
                                  draft.item.waitingOn === 'other'
                                    ? 'border-warning/35 bg-warning/10 text-warning'
                                    : 'border-accent/35 bg-accent/10 text-accent'
                                }`}
                              >
                                {draft.item.waitingOn === 'other' ? '等對方' : '待我處理'}
                              </span>
                              {draft.item.horizon === 'long' && (
                                <span className="rounded border border-info/35 bg-info/10 px-1.5 py-0.5 text-[11px] text-info">
                                  長期
                                </span>
                              )}
                              {draft.item.dueDate && (
                                <span className="font-mono text-[11px] text-warning">期限 {draft.item.dueDate}</span>
                              )}
                              {draft.item.source && (
                                <span className="text-[11px] text-ink-faint">來源：{draft.item.source}</span>
                              )}
                              {draft.item.suggestClose && (
                                <span className="rounded border border-success/40 bg-success/10 px-1.5 py-0.5 text-[11px] text-success">
                                  建議結案
                                </span>
                              )}
                            </div>
                            <p className="mt-1 text-xs font-medium text-ink">{draft.item.title}</p>
                            {draft.item.notes && (
                              <p className="mt-0.5 line-clamp-2 text-[11px] text-ink-muted">{draft.item.notes}</p>
                            )}
                          </div>
                        </div>

                        <div className="flex shrink-0 flex-col items-end gap-1 pl-6 sm:pl-0">
                          {renderProjectSelect(
                            `選擇 ${draft.item.title} 的專案分類`,
                            draft.projectId,
                            (nextId) => updateCreateProject(draft.key, nextId)
                          )}
                          {draft.matchReason && (
                            <span className="inline-flex items-center gap-1 text-[10px] text-accent/90">
                              <Sparkles size={10} /> {draft.matchReason}
                            </span>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                </section>
              )}

              {/* 2) Updated items */}
              {plan.updateItems.length > 0 && (
                <section className="space-y-2">
                  <h3 className="text-xs font-semibold text-info">將更新的既有待辦（{plan.updateItems.length} 筆）</h3>
                  <div className="divide-y divide-edge/60 rounded-lg border border-edge bg-surface/25">
                    {plan.updateItems.map((draft) => (
                      <div
                        key={draft.key}
                        className={`flex flex-col gap-2 px-3 py-2.5 sm:flex-row sm:items-start ${
                          draft.selected ? '' : 'opacity-45'
                        }`}
                      >
                        <div className="flex min-w-0 flex-1 items-start gap-2.5">
                          <input
                            type="checkbox"
                            aria-label={`勾選更新 ${draft.item.title}`}
                            checked={draft.selected}
                            onChange={() => toggleUpdateSelection(draft.key)}
                            className="mt-1 h-3.5 w-3.5 shrink-0 accent-accent"
                          />
                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="rounded bg-surface px-1.5 py-0.5 font-mono text-[11px] text-ink-muted">
                                {draft.item.displayRef}
                              </span>
                              {draft.changes.map((chg) => (
                                <span
                                  key={chg}
                                  className="rounded border border-info/35 bg-info/10 px-1.5 py-0.5 text-[11px] text-info"
                                >
                                  {chg}
                                </span>
                              ))}
                            </div>
                            <p className="mt-1 text-xs font-medium text-ink">{draft.item.title}</p>
                            {draft.patch.notes && (
                              <p className="mt-0.5 line-clamp-2 text-[11px] text-ink-muted">{draft.patch.notes}</p>
                            )}
                          </div>
                        </div>
                        <div className="shrink-0 pl-6 sm:pl-0">
                          {renderProjectSelect(
                            `調整 ${draft.item.title} 的專案分類`,
                            draft.projectId,
                            (nextId) => updateExistingProject(draft.key, nextId)
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                </section>
              )}

              {/* 3) Missing / removed from new MD */}
              {plan.missingTasks.length > 0 && (
                <section className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-xs font-semibold text-warning">
                      {plan.mode === 'delta'
                        ? `MD 標記已移除／結案的進行中項目（${plan.missingTasks.length} 筆）`
                        : `新 MD 已移除的進行中項目（${plan.missingTasks.length} 筆）`}
                    </h3>
                    <span className="text-[11px] text-ink-faint">勾選可一併標記為「已完成」</span>
                  </div>
                  <div className="divide-y divide-edge/60 rounded-lg border border-warning/30 bg-warning/5">
                    {plan.missingTasks.map((draft) => (
                      <label
                        key={draft.taskId}
                        className="flex cursor-pointer items-center justify-between gap-3 px-3 py-2 text-xs"
                      >
                        <div className="flex min-w-0 items-center gap-2.5">
                          <input
                            type="checkbox"
                            checked={draft.selected}
                            onChange={() => toggleMissingSelection(draft.taskId)}
                            className="h-3.5 w-3.5 shrink-0 accent-accent"
                          />
                          {draft.displayRef && (
                            <span className="shrink-0 rounded bg-surface px-1.5 py-0.5 font-mono text-[11px] text-ink-muted">
                              {draft.displayRef}
                            </span>
                          )}
                          <div className="min-w-0">
                            <span className="block truncate text-ink">{draft.task.title}</span>
                            {draft.reason && (
                              <span className="block truncate text-[11px] text-ink-muted">
                                結案依據：{draft.reason}
                              </span>
                            )}
                          </div>
                        </div>
                        <span className="shrink-0 text-[11px] text-ink-faint">
                          {resolveTaskScopeLabel(draft.task.projectId, projects, programs)}
                        </span>
                      </label>
                    ))}
                  </div>
                </section>
              )}
            </div>
          </div>
        )}

        {/* Footer */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-edge bg-surface/40 px-5 py-3">
          <span className="text-[11px] text-ink-faint">
            匯入前會自動保留一筆今日快照，隨時可至「設定」還原。
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleClose}
              className="rounded-lg border border-edge bg-panel px-3.5 py-1.5 text-xs text-ink-muted hover:text-ink"
            >
              取消
            </button>
            {plan && (
              <button
                type="button"
                disabled={totalSelectedActions === 0}
                onClick={handleConfirm}
                className="rounded-lg bg-accent px-4 py-1.5 text-xs font-medium text-canvas hover:bg-accent/85 disabled:opacity-40"
              >
                確認匯入
                {totalSelectedActions > 0 &&
                  `（新增 ${selectedCreateCount}${selectedUpdateCount > 0 ? ` · 更新 ${selectedUpdateCount}` : ''}${selectedCompleteCount > 0 ? ` · 結案 ${selectedCompleteCount}` : ''}）`}
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
