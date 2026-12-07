import { useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { CalendarDays, ChevronDown, ChevronRight, Flame, MessageSquareText, Plus, Trash2 } from 'lucide-react';
import type { Task, TaskHorizon, TaskWaitingOn } from '../../types';
import { getEffectiveDueDate, getEffectiveStatus, getTaskOverdueDays, isParentTask, isTaskUrgent } from '../../services/taskUtils';
import { localTodayIso } from '../../services/dateUtils';
import { formatExternalRefBadge } from '../../services/workMemoImport';

interface TaskRowProps {
  task: Task;
  onChange: (task: Task) => void;
  onPostpone: (id: string, newDate: string) => void;
  onAddSubTask: (parentId: string, title: string, dueDate?: string) => void;
  onDelete: (id: string) => void;
  depth?: number;
  scopeBadge?: string;
  inlineScopeControl?: ReactNode;
  scopeControl?: ReactNode;
  subTaskSummary?: { total: number; done: number; visible: number };
}

const STATUS_COLOR: Record<string, string> = {
  待辦: 'text-ink-muted bg-surface border-edge',
  進行中: 'text-warning bg-warning/10 border-warning/30',
  已完成: 'text-success bg-success/10 border-success/30'
};

const STATE_BUTTON_BASE = 'h-7 w-full rounded-md border px-1.5 text-xs font-medium whitespace-nowrap transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent';
const TOOL_BUTTON_BASE = 'flex h-7 w-7 items-center justify-center rounded-md border border-edge/70 bg-transparent text-ink-faint transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent';
const ACTION_GRID_CLASS = 'grid w-[17.25rem] shrink-0 grid-cols-[2.75rem_3.75rem_2.75rem_2.75rem_1.75rem_1.75rem] items-center gap-1';

function AutoGrowTitle({
  value,
  className,
  onChange,
  onClick,
}: {
  value: string;
  className: string;
  onChange: (next: string) => void;
  onClick?: (e: React.MouseEvent<HTMLTextAreaElement>) => void;
}) {
  const ref = useRef<HTMLTextAreaElement>(null);

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const syncHeight = () => {
      el.style.height = 'auto';
      if (el.scrollHeight > 0) {
        el.style.height = `${el.scrollHeight}px`;
      }
    };
    syncHeight();
    window.addEventListener('resize', syncHeight);
    return () => window.removeEventListener('resize', syncHeight);
  }, [value]);

  return (
    <textarea
      ref={ref}
      rows={1}
      value={value}
      title={value}
      onClick={onClick}
      onChange={(e) => onChange(e.target.value)}
      onKeyDown={(e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          e.currentTarget.blur();
        }
      }}
      className={`block w-full resize-none overflow-hidden bg-transparent leading-snug outline-none ${className}`}
    />
  );
}

export default function TaskRow({
  task,
  onChange,
  onPostpone,
  onAddSubTask,
  onDelete,
  depth = 0,
  scopeBadge,
  inlineScopeControl,
  scopeControl,
  subTaskSummary,
}: TaskRowProps) {
  const [addingSub, setAddingSub] = useState(false);
  const [newSubTitle, setNewSubTitle] = useState('');
  const [newSubDate, setNewSubDate] = useState('');
  const [notesOpen, setNotesOpen] = useState(false);
  const [blockerOpen, setBlockerOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  const [showDoneSubs, setShowDoneSubs] = useState(false);
  const [confirmDeleteParent, setConfirmDeleteParent] = useState(false);

  const isParent = isParentTask(task);
  const effectiveStatus = getEffectiveStatus(task);
  const effectiveDueDate = getEffectiveDueDate(task);
  const urgent = isTaskUrgent(task);
  const done = effectiveStatus === '已完成';
  const overdueDays = getTaskOverdueDays(task, localTodayIso());
  const postponeHistory = task.postponeHistory ?? [];
  const postponeTooltip = postponeHistory.map((p) => `${p.oldDate} → ${p.newDate}${p.reason ? ` (${p.reason})` : ''}`).join('\n');
  const trimmedNote = task.notes?.trim() ?? '';
  const trimmedBlocker = task.blocker?.trim() ?? '';
  const trimmedSource = task.source?.trim() ?? '';
  const refBadge = formatExternalRefBadge(task.externalRef);
  const isWaitingOther = task.waitingOn === 'other';
  const isLongTerm = task.horizon === 'long';
  const showInlineSummaries = !notesOpen && !blockerOpen;

  function updateField(patch: Partial<Task>) { onChange({ ...task, ...patch }); }

  function submitSubTask() {
    if (!newSubTitle.trim()) return;
    onAddSubTask(task.id, newSubTitle.trim(), newSubDate || undefined);
    setNewSubTitle('');
    setNewSubDate('');
    setAddingSub(false);
  }

  // ── Parent task: container style ──
  if (isParent && depth === 0) {
    const allSubs = task.subTasks ?? [];
    const doneInTask = allSubs.filter((s) => getEffectiveStatus(s) === '已完成').length;
    const totalSubs = subTaskSummary?.total ?? allSubs.length;
    const doneSubsTotal = subTaskSummary?.done ?? doneInTask;
    const visibleSubsCount = subTaskSummary?.visible ?? allSubs.length;
    const isSubFiltered = visibleSubsCount < totalSubs;
    const parentAccentBar = done
      ? 'border-l-success/60'
      : overdueDays > 0
        ? 'border-l-danger/70'
        : effectiveStatus === '進行中'
          ? 'border-l-warning/75'
          : 'border-l-accent/70';

    return (
      <div className={`rounded-lg overflow-hidden border border-raised/90 border-l-[3px] ${parentAccentBar} shadow-sm`}>
        {/* Header: unified column grid matching standalone & sub-task rows */}
        <div
          className="flex items-start gap-2.5 bg-surface px-3 py-2.5 group/hdr cursor-pointer select-none"
          onClick={() => setCollapsed((v) => !v)}
        >
          <div className="mt-0.5 flex shrink-0 items-center gap-1.5">
            <button
              type="button"
              className="flex h-6 w-4 items-center justify-center text-ink-muted hover:text-ink"
              onClick={(e) => { e.stopPropagation(); setCollapsed((v) => !v); }}
            >
              {collapsed ? <ChevronRight size={14} /> : <ChevronDown size={14} />}
            </button>
            <div className="flex w-[4.5rem] items-center gap-1">
              {urgent && <Flame size={13} className="text-danger shrink-0" />}
              <span className={`inline-flex items-center justify-center text-xs px-2 py-0.5 rounded-full border shrink-0 font-medium ${STATUS_COLOR[effectiveStatus ?? '待辦']}`}>
                {effectiveStatus ?? '待辦'}
              </span>
            </div>
          </div>

          <div className="min-w-0 flex-1 space-y-1.5 pt-0.5">
            <AutoGrowTitle
              value={task.title}
              className={`font-semibold text-sm cursor-text ${done ? 'line-through text-ink-muted/75' : 'text-ink'}`}
              onClick={(e) => e.stopPropagation()}
              onChange={(title) => updateField({ title })}
            />
            <div
              className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs"
              onClick={(e) => e.stopPropagation()}
            >
              {refBadge && (
                <span className="shrink-0 rounded bg-panel/80 border border-edge px-1.5 py-0.5 font-mono text-[11px] text-ink-faint">
                  {refBadge}
                </span>
              )}
              <span
                className="whitespace-nowrap shrink-0 rounded-full border border-raised bg-panel/70 px-2 py-0.5 text-[11px] font-mono text-ink-muted"
                title={`共 ${totalSubs} 項子任務，已完成 ${doneSubsTotal} 項`}
              >
                {isSubFiltered ? `篩選 ${visibleSubsCount}/${totalSubs} 項` : `子任務 ${doneSubsTotal}/${totalSubs}`}
              </span>
              {inlineScopeControl ?? (
                scopeBadge && (
                  <span
                    className="max-w-[14rem] truncate rounded bg-accent/10 border border-accent/25 px-1.5 py-0.5 text-[11px] text-accent shrink-0"
                    title={scopeBadge}
                  >
                    {scopeBadge}
                  </span>
                )
              )}
              {isLongTerm && (
                <span className="shrink-0 rounded border border-info/35 bg-info/10 px-1.5 py-0.5 text-[11px] text-info">
                  長期
                </span>
              )}
              {showInlineSummaries && trimmedBlocker && (
                <button type="button" onClick={() => setBlockerOpen(true)} className="text-[11px] text-warning font-medium hover:underline truncate max-w-full">
                  受阻：{trimmedBlocker}
                </button>
              )}
              {showInlineSummaries && trimmedSource && (
                <span className="shrink-0 text-[11px] text-ink-faint">來源：{trimmedSource}</span>
              )}
              {showInlineSummaries && task.recordedDate && (
                <span className="shrink-0 font-mono text-[11px] text-ink-faint">記錄 {task.recordedDate}</span>
              )}
              {showInlineSummaries && task.followUpDate && (
                <button type="button" onClick={() => setNotesOpen(true)} className="text-ink-muted hover:text-ink shrink-0 text-[11px]">
                  追蹤 {task.followUpDate}
                </button>
              )}
              {showInlineSummaries && trimmedNote && (
                <button type="button" onClick={() => setNotesOpen(true)} className="flex items-center gap-1 text-ink-muted hover:text-ink min-w-0 max-w-full text-[11px]">
                  <MessageSquareText size={11} className="shrink-0 text-ink-faint" aria-hidden="true" />
                  <span className="truncate">{trimmedNote}</span>
                </button>
              )}
            </div>
          </div>

          {/* Aligned due-date column */}
          <div
            data-testid="task-due-slot"
            aria-label="推算到期日"
            className="flex h-7 w-[7.75rem] shrink-0 items-center gap-1.5 rounded border border-edge/50 bg-panel/35 px-2 font-mono text-xs text-ink-faint"
            onClick={(e) => e.stopPropagation()}
          >
            <span>{effectiveDueDate ?? '—'}</span>
            <CalendarDays size={12} className="ml-auto shrink-0 text-ink-faint/80" />
          </div>

          {/* Aligned overdue column */}
          <div className="flex h-7 w-[5.25rem] shrink-0 items-center">
            {overdueDays > 0 && (
              <span className="inline-flex whitespace-nowrap rounded border border-danger/25 bg-danger/5 px-1.5 py-0.5 text-[11px] font-medium text-danger/85">
                延遲 {overdueDays} 天
              </span>
            )}
          </div>

          {/* Aligned action slot */}
          <div
            data-testid="task-action-slot"
            className={`${ACTION_GRID_CLASS} transition-opacity ${done ? 'opacity-50 hover:opacity-100 focus-within:opacity-100' : ''}`}
            onClick={(e) => e.stopPropagation()}
          >
            <span aria-hidden="true" />
            <button
              type="button"
              onClick={() => updateField({ waitingOn: isWaitingOther ? 'me' : 'other' })}
              title={isWaitingOther ? '目前等對方回覆，點擊切換回待我處理' : '點擊標記為等對方回覆'}
              className={`${STATE_BUTTON_BASE} ${isWaitingOther ? 'border-warning/45 bg-warning/15 text-warning' : 'border-raised bg-panel/40 text-ink-muted hover:border-warning/40 hover:text-warning'}`}
            >
              等對方
            </button>
            <button
              type="button"
              onClick={() => setNotesOpen((v) => !v)}
              title="目前進度／備註"
              className={`${STATE_BUTTON_BASE} ${notesOpen || task.notes || task.followUpDate ? 'border-accent/40 bg-accent/10 text-accent' : 'border-raised bg-panel/40 text-ink-muted hover:border-accent/40 hover:text-ink'}`}
            >
              備註
            </button>
            <button
              type="button"
              onClick={() => setBlockerOpen((v) => !v)}
              className={`${STATE_BUTTON_BASE} ${task.blocker ? 'border-warning/40 bg-warning/15 text-warning' : 'border-raised bg-panel/40 text-ink-muted hover:border-warning/40 hover:text-warning'}`}
            >
              受阻
            </button>
            <button
              type="button"
              title="新增子任務"
              onClick={() => { setCollapsed(false); setAddingSub(true); }}
              className={`${TOOL_BUTTON_BASE} border-raised bg-panel/40 text-ink-muted hover:border-accent/40 hover:text-accent`}
            >
              <Plus size={13} />
            </button>
            <button
              type="button"
              title="刪除任務"
              onClick={() => setConfirmDeleteParent((v) => !v)}
              className={`${TOOL_BUTTON_BASE} border-raised bg-panel/40 text-ink-muted hover:border-danger/40 hover:text-danger`}
            >
              <Trash2 size={14} />
            </button>
          </div>
        </div>

        {confirmDeleteParent && (
          <div className="flex items-center justify-between gap-2 bg-danger/10 border-t border-danger/30 px-3 py-1.5 text-xs">
            <span className="text-danger">確認刪除此父任務與底下 {task.subTasks?.length ?? 0} 個子任務？</span>
            <div className="flex items-center gap-2 shrink-0">
              <button type="button" onClick={() => onDelete(task.id)} className="text-danger font-medium hover:underline">確認刪除</button>
              <button type="button" onClick={() => setConfirmDeleteParent(false)} className="text-ink-faint hover:text-ink-subtle">取消</button>
            </div>
          </div>
        )}

        {blockerOpen && (
          <div className="bg-warning/5 px-3 pt-2 border-t border-warning/20">
            <label className="flex items-center gap-1.5 pb-2 text-xs text-ink-faint">
              阻塞／等待原因
              <input
                autoFocus
                aria-label="阻塞／等待原因"
                className="min-w-0 flex-1 rounded border border-warning/30 bg-surface px-2 py-1 text-xs text-ink outline-none"
                placeholder="例如：等樣品到貨"
                value={task.blocker ?? ''}
                onChange={(e) => updateField({ blocker: e.target.value })}
              />
            </label>
          </div>
        )}

        {/* Notes */}
        {notesOpen && (
          <div className="px-3 pt-2 bg-surface/60 border-t border-edge/50 space-y-2">
            {scopeControl}
            <textarea
              autoFocus
              className="w-full bg-surface border border-edge rounded px-3 py-2 text-xs text-ink-subtle outline-none resize-none"
              rows={2}
              aria-label="目前進度／備註"
              placeholder="記錄目前情況、阻塞點或補充說明…"
              value={task.notes ?? ''}
              onChange={(e) => updateField({ notes: e.target.value })}
            />
            <div className="mt-2 flex flex-wrap items-center gap-3 pb-2">
              <label className="flex items-center gap-1.5 text-xs text-ink-faint">
                下次追蹤
                <input
                  aria-label="下次追蹤日"
                  type="date"
                  className="w-36 rounded border border-edge bg-surface px-2 py-1 text-xs text-ink outline-none"
                  value={task.followUpDate ?? ''}
                  onChange={(e) => updateField({ followUpDate: e.target.value })}
                />
              </label>
              <label className="flex items-center gap-1.5 text-xs text-ink-faint">
                週期
                <select
                  aria-label="任務週期"
                  value={task.horizon ?? 'short'}
                  onChange={(e) => updateField({ horizon: e.target.value as TaskHorizon })}
                  className="rounded border border-edge bg-surface px-2 py-1 text-xs text-ink outline-none"
                >
                  <option value="short">短期</option>
                  <option value="long">長期</option>
                </select>
              </label>
              <label className="flex items-center gap-1.5 text-xs text-ink-faint">
                球權
                <select
                  aria-label="任務球權"
                  value={task.waitingOn ?? 'me'}
                  onChange={(e) => updateField({ waitingOn: e.target.value as TaskWaitingOn })}
                  className="rounded border border-edge bg-surface px-2 py-1 text-xs text-ink outline-none"
                >
                  <option value="me">待我處理</option>
                  <option value="other">等對方回覆</option>
                </select>
              </label>
              {trimmedSource && <span className="text-xs text-ink-faint">來源：{trimmedSource}</span>}
              {task.recordedDate && <span className="text-xs font-mono text-ink-faint">記錄：{task.recordedDate}</span>}
            </div>
          </div>
        )}

        {/* Body: sub-tasks */}
        {!collapsed && (() => {
          const activeSubs = allSubs.filter((s) => getEffectiveStatus(s) !== '已完成');
          const doneSubs = allSubs.filter((s) => getEffectiveStatus(s) === '已完成');
          const hideDoneByDefault = !done && activeSubs.length > 0 && doneSubs.length > 0;
          const visibleSubs = hideDoneByDefault && !showDoneSubs ? activeSubs : [...activeSubs, ...doneSubs];

          return (
            <div className="relative bg-panel/45 border-t border-edge/60 divide-y divide-edge/50">
              {/* Vertical tree trunk */}
              <div
                aria-hidden="true"
                className="pointer-events-none absolute left-[1.25rem] top-0 bottom-0 w-px bg-raised/80"
              />
              {visibleSubs.map((sub) => (
                <TaskRow
                  key={sub.id}
                  task={sub}
                  depth={1}
                  onPostpone={onPostpone}
                  onAddSubTask={onAddSubTask}
                  onDelete={onDelete}
                  onChange={(updated) => {
                    onChange({ ...task, subTasks: allSubs.map((s) => (s.id === updated.id ? updated : s)) });
                  }}
                />
              ))}
              {hideDoneByDefault && (
                <button
                  type="button"
                  onClick={() => setShowDoneSubs((v) => !v)}
                  className="w-full flex items-center gap-1.5 pl-9 pr-4 py-1.5 text-xs text-ink-muted hover:text-ink hover:bg-surface/30 transition-colors"
                >
                  {showDoneSubs ? <ChevronDown size={13} aria-hidden="true" /> : <ChevronRight size={13} aria-hidden="true" />}
                  {showDoneSubs ? `隱藏 ${doneSubs.length} 項已完成子任務` : `顯示 ${doneSubs.length} 項已完成子任務`}
                </button>
              )}
              {addingSub && (
                <div className="flex items-center gap-2 pl-9 pr-4 py-2 flex-wrap">
                  <input
                    autoFocus
                    className="bg-surface rounded px-2 py-1 text-sm flex-1 min-w-[8rem] outline-none"
                    placeholder="子任務名稱"
                    value={newSubTitle}
                    onChange={(e) => setNewSubTitle(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') submitSubTask();
                      if (e.key === 'Escape') setAddingSub(false);
                    }}
                  />
                  <input
                    type="date"
                    className="bg-surface rounded px-2 py-1 text-xs w-36 outline-none"
                    value={newSubDate}
                    onChange={(e) => setNewSubDate(e.target.value)}
                  />
                  <button type="button" onClick={submitSubTask} className="text-sm text-accent hover:text-accent/80 px-2">新增</button>
                  <button type="button" onClick={() => setAddingSub(false)} className="text-sm text-ink-faint hover:text-ink-subtle px-1">取消</button>
                </div>
              )}
            </div>
          );
        })()}
      </div>
    );
  }

  // ── Sub-task row (depth > 0): single-row with exact column alignment to parent & standalone ──
  if (depth > 0) {
    const hasSubInlinePreview = showInlineSummaries && !!(trimmedBlocker || task.followUpDate || trimmedNote);
    return (
      <div className="relative hover:bg-surface/30 transition-colors group/row">
        {/* Horizontal branch arm connected cleanly to parent vertical trunk */}
        <span
          aria-hidden="true"
          className="pointer-events-none absolute left-[1.25rem] top-[1.35rem] h-px w-3.5 bg-raised/80"
        />
        <div className="flex items-start gap-2.5 pl-9 pr-3 py-2">
          <div className="w-[4.5rem] shrink-0">
            <select
              className={`h-7 w-full bg-surface rounded px-1.5 text-xs outline-none border ${STATUS_COLOR[task.status ?? '待辦']}`}
              value={task.status ?? '待辦'}
              onChange={(e) => updateField({ status: e.target.value as Task['status'] })}
            >
              <option value="待辦">待辦</option>
              <option value="進行中">進行中</option>
              <option value="已完成">已完成</option>
            </select>
          </div>

          <div className="min-w-0 flex-1 space-y-1 pt-1">
            <div className="flex items-start gap-1.5">
              {urgent && <Flame size={12} className="mt-0.5 shrink-0 text-danger" />}
              <AutoGrowTitle
                value={task.title}
                className={`text-[13px] ${done ? 'line-through text-ink-muted/75' : 'text-ink-subtle'}`}
                onChange={(title) => updateField({ title })}
              />
            </div>
            {(isLongTerm || postponeHistory.length > 0 || hasSubInlinePreview) && (
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px]">
                {isLongTerm && (
                  <span className="shrink-0 rounded border border-info/35 bg-info/10 px-1.5 py-0.5 text-info">
                    長期
                  </span>
                )}
                {postponeHistory.length > 0 && (
                  <span
                    className="whitespace-nowrap shrink-0 rounded border border-warning/30 bg-warning/10 px-1.5 py-0.5 text-warning"
                    title={`順延紀錄：\n${postponeTooltip}`}
                  >
                    順延 {postponeHistory.length} 次
                  </span>
                )}
                {hasSubInlinePreview && task.followUpDate && (
                  <button type="button" onClick={() => setNotesOpen(true)} className="text-ink-muted hover:text-ink shrink-0">
                    追蹤 {task.followUpDate}
                  </button>
                )}
                {hasSubInlinePreview && trimmedBlocker && (
                  <button type="button" onClick={() => setBlockerOpen(true)} className="text-warning font-medium hover:underline truncate max-w-full">
                    受阻：{trimmedBlocker}
                  </button>
                )}
                {hasSubInlinePreview && trimmedNote && (
                  <button type="button" onClick={() => setNotesOpen(true)} className="flex items-center gap-1 text-ink-muted hover:text-ink min-w-0 max-w-full">
                    <MessageSquareText size={11} className="shrink-0 text-ink-faint" aria-hidden="true" />
                    <span className="truncate">{trimmedNote}</span>
                  </button>
                )}
              </div>
            )}
          </div>

          {/* Aligned due-date column */}
          <div data-testid="task-due-slot" className="w-[7.75rem] shrink-0">
            <input
              type="date"
              aria-label="到期日"
              className={`h-7 w-full rounded border px-1.5 font-mono text-xs outline-none transition-colors ${
                task.dueDate
                  ? overdueDays > 0
                    ? 'border-danger/35 bg-danger/5 text-danger'
                    : 'border-edge/70 bg-surface text-ink-subtle'
                  : 'border-edge/40 bg-surface/40 text-ink-faint hover:border-edge'
              }`}
              value={task.dueDate ?? ''}
              onChange={(e) => onPostpone(task.id, e.target.value)}
            />
          </div>

          {/* Aligned overdue column */}
          <div className="flex h-7 w-[5.25rem] shrink-0 items-center">
            {overdueDays > 0 && (
              <span className="inline-flex whitespace-nowrap rounded border border-danger/30 bg-danger/10 px-1.5 py-0.5 text-[11px] font-medium text-danger">
                延遲 {overdueDays} 天
              </span>
            )}
          </div>

          {/* Aligned action slot */}
          <div
            data-testid="task-action-slot"
            className={`${ACTION_GRID_CLASS} transition-opacity ${done ? 'opacity-45 hover:opacity-100 focus-within:opacity-100' : ''}`}
          >
            <button
              type="button"
              onClick={() => updateField({ urgent: !task.urgent })}
              className={`${STATE_BUTTON_BASE} ${urgent ? 'border-danger/30 bg-danger/10 text-danger' : 'border-edge/70 bg-transparent text-ink-faint hover:border-danger/40 hover:text-danger'}`}
            >
              急件
            </button>
            <button
              type="button"
              onClick={() => updateField({ waitingOn: isWaitingOther ? 'me' : 'other' })}
              title={isWaitingOther ? '目前等對方回覆，點擊切換回待我處理' : '點擊標記為等對方回覆'}
              className={`${STATE_BUTTON_BASE} ${isWaitingOther ? 'border-warning/45 bg-warning/15 text-warning' : 'border-edge/70 bg-transparent text-ink-faint hover:border-warning/40 hover:text-warning'}`}
            >
              等對方
            </button>
            <button
              type="button"
              onClick={() => setNotesOpen((v) => !v)}
              title="目前進度／備註"
              className={`${STATE_BUTTON_BASE} ${notesOpen || task.notes || task.followUpDate ? 'border-accent/40 bg-accent/10 text-accent' : 'border-edge/70 bg-transparent text-ink-faint hover:border-accent/40 hover:text-ink-muted'}`}
            >
              備註
            </button>
            <button
              type="button"
              onClick={() => setBlockerOpen((v) => !v)}
              className={`${STATE_BUTTON_BASE} ${task.blocker ? 'border-warning/40 bg-warning/15 text-warning' : 'border-edge/70 bg-transparent text-ink-faint hover:border-warning/40 hover:text-warning'}`}
            >
              受阻
            </button>
            <span aria-hidden="true" />
            <button
              type="button"
              title="刪除任務"
              onClick={() => onDelete(task.id)}
              className={`${TOOL_BUTTON_BASE} hover:border-danger/40 hover:text-danger`}
            >
              <Trash2 size={14} />
            </button>
          </div>
        </div>

        {blockerOpen && (
          <div className="border-t border-warning/20 bg-warning/5 pl-9 pr-3 py-2">
            <label className="flex items-center gap-1.5 text-xs text-ink-faint">
              阻塞／等待原因
              <input
                autoFocus
                aria-label="阻塞／等待原因"
                className="min-w-0 flex-1 rounded border border-warning/30 bg-surface px-2 py-1 text-xs text-ink outline-none"
                placeholder="例如：等樣品到貨"
                value={task.blocker ?? ''}
                onChange={(e) => updateField({ blocker: e.target.value })}
              />
            </label>
          </div>
        )}

        {notesOpen && (
          <div className="border-t border-edge/50 bg-surface/35 pl-9 pr-3 py-2 space-y-2">
            <textarea
              autoFocus
              className="w-full bg-surface/80 border border-edge rounded px-3 py-2 text-xs text-ink-subtle outline-none resize-none"
              rows={2}
              aria-label="目前進度／備註"
              placeholder="記錄目前情況、阻塞點或補充說明…"
              value={task.notes ?? ''}
              onChange={(e) => updateField({ notes: e.target.value })}
            />
            <div className="mt-2 flex flex-wrap items-center gap-3">
              <label className="flex items-center gap-1.5 text-xs text-ink-faint">
                下次追蹤
                <input
                  aria-label="下次追蹤日"
                  type="date"
                  className="w-36 rounded border border-edge bg-surface px-2 py-1 text-xs text-ink outline-none"
                  value={task.followUpDate ?? ''}
                  onChange={(e) => updateField({ followUpDate: e.target.value })}
                />
              </label>
              <label className="flex items-center gap-1.5 text-xs text-ink-faint">
                球權
                <select
                  aria-label="任務球權"
                  value={task.waitingOn ?? 'me'}
                  onChange={(e) => updateField({ waitingOn: e.target.value as TaskWaitingOn })}
                  className="rounded border border-edge bg-surface px-2 py-1 text-xs text-ink outline-none"
                >
                  <option value="me">待我處理</option>
                  <option value="other">等對方回覆</option>
                </select>
              </label>
            </div>
          </div>
        )}
      </div>
    );
  }

  // ── Standalone leaf row (depth === 0): unified columns with wrapping title + Row 2 metadata ──
  const hasMetadataRow = !!(
    refBadge ||
    inlineScopeControl ||
    scopeBadge ||
    isLongTerm ||
    postponeHistory.length > 0 ||
    (showInlineSummaries && (trimmedSource || task.recordedDate || task.followUpDate || trimmedBlocker || trimmedNote))
  );

  return (
    <div className="rounded-lg border border-edge bg-panel/75 transition-colors hover:border-edge/90">
      <div className="flex items-start gap-2.5 px-3 py-2.5 group/row">
        <div className="w-[4.75rem] shrink-0">
          <select
            className={`h-7 w-full bg-surface rounded px-1.5 text-xs outline-none border ${STATUS_COLOR[task.status ?? '待辦']}`}
            value={task.status ?? '待辦'}
            onChange={(e) => updateField({ status: e.target.value as Task['status'] })}
          >
            <option value="待辦">待辦</option>
            <option value="進行中">進行中</option>
            <option value="已完成">已完成</option>
          </select>
        </div>

        {/* Center column: wrapping title + metadata row */}
        <div className="min-w-0 flex-1 space-y-1.5 pt-0.5">
          <div className="flex items-start gap-1.5">
            {urgent && <Flame size={13} className="mt-0.5 shrink-0 text-danger" />}
            <AutoGrowTitle
              value={task.title}
              className={`text-sm ${done ? 'line-through text-ink-muted/75' : 'text-ink'}`}
              onChange={(title) => updateField({ title })}
            />
          </div>

          {hasMetadataRow && (
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs">
              {refBadge && (
                <span className="shrink-0 rounded bg-surface border border-edge/80 px-1.5 py-0.5 font-mono text-[11px] text-ink-faint">
                  {refBadge}
                </span>
              )}
              {inlineScopeControl ?? (
                scopeBadge && (
                  <span
                    className="max-w-[14rem] truncate rounded bg-accent/10 border border-accent/25 px-1.5 py-0.5 text-[11px] text-accent shrink-0"
                    title={scopeBadge}
                  >
                    {scopeBadge}
                  </span>
                )
              )}
              {isLongTerm && (
                <span className="shrink-0 rounded border border-info/35 bg-info/10 px-1.5 py-0.5 text-[11px] text-info">
                  長期
                </span>
              )}
              {postponeHistory.length > 0 && (
                <span
                  className="whitespace-nowrap shrink-0 rounded border border-warning/30 bg-warning/10 px-1.5 py-0.5 text-[11px] text-warning"
                  title={`順延紀錄：\n${postponeTooltip}`}
                >
                  順延 {postponeHistory.length} 次
                </span>
              )}
              {showInlineSummaries && trimmedSource && (
                <span className="shrink-0 text-[11px] text-ink-faint">來源：{trimmedSource}</span>
              )}
              {showInlineSummaries && task.recordedDate && (
                <span className="shrink-0 font-mono text-[11px] text-ink-faint">記錄 {task.recordedDate}</span>
              )}
              {showInlineSummaries && task.followUpDate && (
                <button type="button" onClick={() => setNotesOpen(true)} className="text-[11px] text-ink-muted hover:text-ink shrink-0">
                  追蹤 {task.followUpDate}
                </button>
              )}
              {showInlineSummaries && trimmedBlocker && (
                <button type="button" onClick={() => setBlockerOpen(true)} className="text-[11px] text-warning font-medium hover:underline truncate max-w-full">
                  受阻：{trimmedBlocker}
                </button>
              )}
              {showInlineSummaries && trimmedNote && (
                <button type="button" onClick={() => setNotesOpen(true)} className="flex items-center gap-1 text-[11px] text-ink-muted hover:text-ink min-w-0 max-w-full">
                  <MessageSquareText size={11} className="shrink-0 text-ink-faint" aria-hidden="true" />
                  <span className="truncate">{trimmedNote}</span>
                </button>
              )}
            </div>
          )}
        </div>

        {/* Aligned due-date column */}
        <div data-testid="task-due-slot" className="w-[7.75rem] shrink-0">
          <input
            type="date"
            aria-label="到期日"
            className={`h-7 w-full rounded border px-1.5 font-mono text-xs outline-none transition-colors ${
              task.dueDate
                ? overdueDays > 0
                  ? 'border-danger/35 bg-danger/5 text-danger'
                  : 'border-edge/70 bg-surface text-ink-subtle'
                : 'border-edge/40 bg-surface/40 text-ink-faint hover:border-edge'
            }`}
            value={task.dueDate ?? ''}
            onChange={(e) => onPostpone(task.id, e.target.value)}
          />
        </div>

        {/* Aligned overdue column */}
        <div className="flex h-7 w-[5.25rem] shrink-0 items-center">
          {overdueDays > 0 && (
            <span className="inline-flex whitespace-nowrap rounded border border-danger/30 bg-danger/10 px-1.5 py-0.5 text-[11px] font-medium text-danger">
              延遲 {overdueDays} 天
            </span>
          )}
        </div>

        {/* Aligned action slot */}
        <div
          data-testid="task-action-slot"
          className={`${ACTION_GRID_CLASS} transition-opacity ${done ? 'opacity-45 hover:opacity-100 focus-within:opacity-100' : ''}`}
        >
          <button
            type="button"
            onClick={() => updateField({ urgent: !task.urgent })}
            className={`${STATE_BUTTON_BASE} ${urgent ? 'border-danger/30 bg-danger/10 text-danger' : 'border-edge/70 bg-transparent text-ink-faint hover:border-danger/40 hover:text-danger'}`}
          >
            急件
          </button>
          <button
            type="button"
            onClick={() => updateField({ waitingOn: isWaitingOther ? 'me' : 'other' })}
            title={isWaitingOther ? '目前等對方回覆，點擊切換回待我處理' : '點擊標記為等對方回覆'}
            className={`${STATE_BUTTON_BASE} ${isWaitingOther ? 'border-warning/45 bg-warning/15 text-warning' : 'border-edge/70 bg-transparent text-ink-faint hover:border-warning/40 hover:text-warning'}`}
          >
            等對方
          </button>
          <button
            type="button"
            onClick={() => setNotesOpen((v) => !v)}
            title="目前進度／備註"
            className={`${STATE_BUTTON_BASE} ${notesOpen || task.notes || task.followUpDate ? 'border-accent/40 bg-accent/10 text-accent' : 'border-edge/70 bg-transparent text-ink-faint hover:border-accent/40 hover:text-ink-muted'}`}
          >
            備註
          </button>
          <button
            type="button"
            onClick={() => setBlockerOpen((v) => !v)}
            className={`${STATE_BUTTON_BASE} ${task.blocker ? 'border-warning/40 bg-warning/15 text-warning' : 'border-edge/70 bg-transparent text-ink-faint hover:border-warning/40 hover:text-warning'}`}
          >
            受阻
          </button>
          <button
            type="button"
            onClick={() => setAddingSub(true)}
            className={`${TOOL_BUTTON_BASE} hover:border-accent/40 hover:text-accent`}
            title="新增子任務"
          >
            <Plus size={13} />
          </button>
          <button
            type="button"
            title="刪除任務"
            onClick={() => onDelete(task.id)}
            className={`${TOOL_BUTTON_BASE} hover:border-danger/40 hover:text-danger`}
          >
            <Trash2 size={14} />
          </button>
        </div>
      </div>

      {blockerOpen && (
        <div className="border-t border-warning/20 bg-warning/5 px-3 py-2">
          <label className="flex items-center gap-1.5 text-xs text-ink-faint">
            阻塞／等待原因
            <input
              autoFocus
              aria-label="阻塞／等待原因"
              className="min-w-0 flex-1 rounded border border-warning/30 bg-surface px-2 py-1 text-xs text-ink outline-none"
              placeholder="例如：等樣品到貨"
              value={task.blocker ?? ''}
              onChange={(e) => updateField({ blocker: e.target.value })}
            />
          </label>
        </div>
      )}

      {notesOpen && (
        <div className="border-t border-edge/50 bg-surface/35 px-3 py-2 space-y-2">
          {scopeControl}
          <textarea
            autoFocus
            className="w-full bg-surface/80 border border-edge rounded px-3 py-2 text-xs text-ink-subtle outline-none resize-none"
            rows={2}
            aria-label="目前進度／備註"
            placeholder="記錄目前情況、阻塞點或補充說明…"
            value={task.notes ?? ''}
            onChange={(e) => updateField({ notes: e.target.value })}
          />
          <div className="mt-2 flex flex-wrap items-center gap-3">
            <label className="flex items-center gap-1.5 text-xs text-ink-faint">
              下次追蹤
              <input
                aria-label="下次追蹤日"
                type="date"
                className="w-36 rounded border border-edge bg-surface px-2 py-1 text-xs text-ink outline-none"
                value={task.followUpDate ?? ''}
                onChange={(e) => updateField({ followUpDate: e.target.value })}
              />
            </label>
            <label className="flex items-center gap-1.5 text-xs text-ink-faint">
              週期
              <select
                aria-label="任務週期"
                value={task.horizon ?? 'short'}
                onChange={(e) => updateField({ horizon: e.target.value as TaskHorizon })}
                className="rounded border border-edge bg-surface px-2 py-1 text-xs text-ink outline-none"
              >
                <option value="short">短期</option>
                <option value="long">長期</option>
              </select>
            </label>
            <label className="flex items-center gap-1.5 text-xs text-ink-faint">
              球權
              <select
                aria-label="任務球權"
                value={task.waitingOn ?? 'me'}
                onChange={(e) => updateField({ waitingOn: e.target.value as TaskWaitingOn })}
                className="rounded border border-edge bg-surface px-2 py-1 text-xs text-ink outline-none"
              >
                <option value="me">待我處理</option>
                <option value="other">等對方回覆</option>
              </select>
            </label>
            {trimmedSource && <span className="text-xs text-ink-faint">來源：{trimmedSource}</span>}
            {task.recordedDate && <span className="text-xs font-mono text-ink-faint">記錄：{task.recordedDate}</span>}
          </div>
        </div>
      )}

      {addingSub && (
        <div className="flex items-center gap-2 px-3 pb-2 flex-wrap border-t border-edge pt-2">
          <input
            autoFocus
            className="bg-surface rounded px-2 py-1 text-sm flex-1 min-w-[8rem] outline-none"
            placeholder="子任務名稱"
            value={newSubTitle}
            onChange={(e) => setNewSubTitle(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && submitSubTask()}
          />
          <input
            type="date"
            className="bg-surface rounded px-2 py-1 text-xs w-36 outline-none"
            value={newSubDate}
            onChange={(e) => setNewSubDate(e.target.value)}
          />
          <button type="button" onClick={submitSubTask} className="text-sm text-accent hover:text-accent/80 px-2">新增</button>
          <button type="button" onClick={() => setAddingSub(false)} className="text-sm text-ink-faint hover:text-ink-subtle px-1">取消</button>
        </div>
      )}
    </div>
  );
}
