import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  CalendarDays,
  CheckSquare,
  Clock,
  Flame,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import type { Program, Project, Task, TaskHorizon, TaskStatus, TaskWaitingOn } from '../../types';
import { DEFAULT_PROJECT_ID } from '../../hooks/useProjects';
import { formatProjectFullLabel, toProgramTaskProjectId } from '../../services/projectUtils';
import {
  getEffectiveDueDate,
  getEffectiveStatus,
  getTaskOverdueDays,
  isParentTask,
} from '../../services/taskUtils';
import { addCalendarDaysIso, localTodayIso } from '../../services/dateUtils';
import { formatExternalRefBadge } from '../../services/workMemoImport';

interface TaskDetailDrawerProps {
  task: Task | null;
  projects: Project[];
  programs: Program[];
  onClose: () => void;
  onChange: (updated: Task) => void;
  onPostpone: (id: string, newDate: string) => void;
  onAddSubTask: (parentId: string, title: string, dueDate?: string) => void;
  onDelete: (id: string) => void;
}

const STATUS_OPTIONS: TaskStatus[] = ['待辦', '進行中', '已完成'];

const STATUS_ACTIVE_STYLE: Record<TaskStatus, string> = {
  待辦: 'bg-surface border-accent/50 text-ink font-medium',
  進行中: 'bg-warning/15 border-warning/45 text-warning font-medium',
  已完成: 'bg-success/15 border-success/45 text-success font-medium',
};

export default function TaskDetailDrawer({
  task,
  projects,
  programs,
  onClose,
  onChange,
  onPostpone,
  onAddSubTask,
  onDelete,
}: TaskDetailDrawerProps) {
  const [newSubTitle, setNewSubTitle] = useState('');
  const [newSubDate, setNewSubDate] = useState('');
  const [confirmDelete, setConfirmDelete] = useState(false);

  useEffect(() => {
    setConfirmDelete(false);
    setNewSubTitle('');
    setNewSubDate('');
  }, [task?.id]);

  useEffect(() => {
    if (!task) return;
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') onClose();
    }
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [task, onClose]);

  if (!task) return null;

  const today = localTodayIso();
  const isParent = isParentTask(task);
  const effectiveStatus = getEffectiveStatus(task);
  const effectiveDueDate = getEffectiveDueDate(task);
  const overdueDays = getTaskOverdueDays(task, today);
  const refBadge = formatExternalRefBadge(task.externalRef);
  const selectableProjects = projects.filter((p) => p.id !== DEFAULT_PROJECT_ID);
  const postponeHistory = task.postponeHistory ?? [];
  const followUpOverdue = !!task.followUpDate && task.followUpDate <= today && effectiveStatus !== '已完成';

  function updateField(patch: Partial<Task>) {
    onChange({ ...task!, ...patch });
  }

  function handleQuickPostpone(days: number) {
    const base = task!.dueDate && task!.dueDate > today ? task!.dueDate : today;
    const nextDate = addCalendarDaysIso(base, days);
    if (nextDate) onPostpone(task!.id, nextDate);
  }

  function handleAddSub() {
    if (!newSubTitle.trim()) return;
    onAddSubTask(task!.id, newSubTitle.trim(), newSubDate || undefined);
    setNewSubTitle('');
    setNewSubDate('');
  }

  function updateSubTask(subId: string, patch: Partial<Task>) {
    const subs = task!.subTasks ?? [];
    updateField({
      subTasks: subs.map((s) => (s.id === subId ? { ...s, ...patch } : s)),
    });
  }

  function removeSubTask(subId: string) {
    const subs = (task!.subTasks ?? []).filter((s) => s.id !== subId);
    updateField({ subTasks: subs.length > 0 ? subs : undefined });
  }

  return (
    <div className="fixed inset-0 z-50 flex justify-end" role="dialog" aria-modal="true" aria-label="任務詳情">
      <div className="fixed inset-0 bg-black/35 transition-opacity" onClick={onClose} aria-hidden="true" />

      <aside className="relative z-10 flex h-full w-full max-w-[32rem] flex-col border-l border-edge bg-panel shadow-2xl">
        {/* 頂部標題列 */}
        <div className="flex items-center justify-between gap-2 border-b border-edge px-4 py-3">
          <div className="flex items-center gap-2 min-w-0">
            <CheckSquare size={16} className="text-accent shrink-0" aria-hidden="true" />
            <h2 className="text-sm font-semibold text-ink">任務詳情</h2>
            {refBadge && (
              <span className="rounded bg-surface border border-edge px-1.5 py-0.5 font-mono text-[11px] text-ink-faint">
                {refBadge}
              </span>
            )}
          </div>
          <button
            type="button"
            aria-label="關閉任務詳情"
            onClick={onClose}
            className="text-ink-faint hover:text-ink p-1 rounded transition-colors"
          >
            <X size={16} />
          </button>
        </div>

        {/* 主表單區 */}
        <div className="flex-1 overflow-y-auto px-4 py-4 space-y-4">
          {/* 標題 */}
          <div className="space-y-1">
            <label className="text-[11px] font-medium text-ink-faint block">任務標題</label>
            <textarea
              aria-label="編輯任務標題"
              rows={2}
              value={task.title}
              onChange={(e) => updateField({ title: e.target.value })}
              className="w-full bg-surface border border-edge rounded-lg px-2.5 py-2 text-sm font-medium text-ink outline-none focus:border-accent resize-y leading-snug"
            />
          </div>

          {/* 狀態 ＋ 急件 */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1">
              <label className="text-[11px] font-medium text-ink-faint block">
                狀態{isParent ? '（由子任務推算）' : ''}
              </label>
              {isParent ? (
                <div className="h-8 flex items-center px-2.5 rounded-lg border border-edge bg-surface/60 text-xs text-ink-subtle">
                  {effectiveStatus}
                </div>
              ) : (
                <div className="grid grid-cols-3 gap-1">
                  {STATUS_OPTIONS.map((st) => {
                    const active = (task.status ?? '待辦') === st;
                    return (
                      <button
                        key={st}
                        type="button"
                        onClick={() => updateField({ status: st })}
                        className={`h-8 rounded-lg border text-xs transition-colors ${
                          active
                            ? STATUS_ACTIVE_STYLE[st]
                            : 'border-edge bg-surface/50 text-ink-muted hover:text-ink'
                        }`}
                      >
                        {st}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            <div className="space-y-1">
              <label className="text-[11px] font-medium text-ink-faint block">球權 / 週期 / 急件</label>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => updateField({ waitingOn: (task.waitingOn === 'other' ? 'me' : 'other') as TaskWaitingOn })}
                  className={`flex-1 h-8 rounded-lg border text-xs font-medium transition-colors ${
                    task.waitingOn === 'other'
                      ? 'border-warning/45 bg-warning/15 text-warning'
                      : 'border-accent/40 bg-accent/10 text-accent'
                  }`}
                >
                  {task.waitingOn === 'other' ? '等對方' : '待我處理'}
                </button>
                <button
                  type="button"
                  onClick={() => updateField({ horizon: (task.horizon === 'long' ? 'short' : 'long') as TaskHorizon })}
                  className={`h-8 px-2.5 rounded-lg border text-xs transition-colors ${
                    task.horizon === 'long'
                      ? 'border-info/45 bg-info/15 text-info font-medium'
                      : 'border-edge bg-surface/50 text-ink-muted hover:text-ink'
                  }`}
                >
                  {task.horizon === 'long' ? '長期' : '短期'}
                </button>
                {!isParent && (
                  <button
                    type="button"
                    onClick={() => updateField({ urgent: !task.urgent })}
                    title="標記急件"
                    className={`h-8 px-2 rounded-lg border text-xs inline-flex items-center gap-1 transition-colors ${
                      task.urgent
                        ? 'border-danger/45 bg-danger/15 text-danger font-medium'
                        : 'border-edge bg-surface/50 text-ink-faint hover:text-danger'
                    }`}
                  >
                    <Flame size={12} /> 急
                  </button>
                )}
              </div>
            </div>
          </div>

          {/* 所屬專案／主控 */}
          <div className="space-y-1">
            <label className="text-[11px] font-medium text-ink-faint block">所屬專案／主控</label>
            <select
              aria-label="詳情所屬專案"
              value={task.projectId}
              onChange={(e) => updateField({ projectId: e.target.value })}
              className="w-full h-8 bg-surface border border-edge rounded-lg px-2.5 text-xs text-ink outline-none focus:border-accent"
            >
              <option value={DEFAULT_PROJECT_ID} className="bg-panel text-ink">日常行政/雜項</option>
              {programs.length > 0 && (
                <optgroup label="主控/Other（平台級）">
                  {programs.map((pg) => (
                    <option key={pg.id} value={toProgramTaskProjectId(pg.id)} className="bg-panel text-ink">
                      主控：{pg.name}
                    </option>
                  ))}
                </optgroup>
              )}
              <optgroup label="個別專案">
                {selectableProjects.map((p) => (
                  <option key={p.id} value={p.id} className="bg-panel text-ink">
                    {formatProjectFullLabel(p, programs)}
                  </option>
                ))}
              </optgroup>
            </select>
          </div>

          {/* 到期日（含快捷順延）＋ 下次追蹤日 */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <label className="text-[11px] font-medium text-ink-faint flex items-center gap-1">
                  <CalendarDays size={11} /> 到期日{isParent ? '（推算）' : ''}
                </label>
                {overdueDays > 0 && (
                  <span className="text-[10px] font-medium text-danger">延遲 {overdueDays} 天</span>
                )}
              </div>
              {isParent ? (
                <div className="h-8 flex items-center px-2.5 rounded-lg border border-edge bg-surface/60 font-mono text-xs text-ink-subtle">
                  {effectiveDueDate ?? '—'}
                </div>
              ) : (
                <>
                  <input
                    type="date"
                    aria-label="詳情到期日"
                    value={task.dueDate ?? ''}
                    onChange={(e) => onPostpone(task.id, e.target.value)}
                    className="w-full h-8 bg-surface border border-edge rounded-lg px-2.5 font-mono text-xs text-ink outline-none focus:border-accent"
                  />
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => handleQuickPostpone(3)}
                      className="text-[11px] px-2 py-0.5 rounded border border-edge bg-surface/70 text-ink-muted hover:text-accent hover:border-accent/50"
                    >
                      +3天
                    </button>
                    <button
                      type="button"
                      onClick={() => handleQuickPostpone(7)}
                      className="text-[11px] px-2 py-0.5 rounded border border-edge bg-surface/70 text-ink-muted hover:text-accent hover:border-accent/50"
                    >
                      +1週
                    </button>
                    {task.dueDate && (
                      <button
                        type="button"
                        onClick={() => updateField({ dueDate: undefined })}
                        className="text-[11px] px-2 py-0.5 rounded text-ink-faint hover:text-ink ml-auto"
                      >
                        清除
                      </button>
                    )}
                  </div>
                </>
              )}
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <label className="text-[11px] font-medium text-ink-faint flex items-center gap-1">
                  <Clock size={11} /> 下次追蹤日
                </label>
                {followUpOverdue && (
                  <span className="text-[10px] font-medium text-danger">待追蹤</span>
                )}
              </div>
              <input
                type="date"
                aria-label="下次追蹤日"
                value={task.followUpDate ?? ''}
                onChange={(e) => updateField({ followUpDate: e.target.value || undefined })}
                className={`w-full h-8 bg-surface border rounded-lg px-2.5 font-mono text-xs text-ink outline-none focus:border-accent ${
                  followUpOverdue ? 'border-danger/60' : 'border-edge'
                }`}
              />
              {task.followUpDate && (
                <button
                  type="button"
                  onClick={() => updateField({ followUpDate: undefined })}
                  className="text-[11px] text-ink-faint hover:text-ink"
                >
                  清除追蹤日
                </button>
              )}
            </div>
          </div>

          {/* 順延紀錄 */}
          {postponeHistory.length > 0 && (
            <div className="rounded-lg border border-edge/60 bg-surface/40 px-3 py-2 text-[11px] text-ink-faint space-y-1">
              <div className="font-medium text-ink-muted">順延紀錄（共 {postponeHistory.length} 次）</div>
              <div className="flex flex-wrap gap-x-3 gap-y-0.5 font-mono">
                {postponeHistory.map((p, idx) => (
                  <span key={idx}>
                    {p.oldDate} → {p.newDate}
                  </span>
                ))}
              </div>
            </div>
          )}

          {/* 阻塞／等待原因 */}
          <div className="space-y-1">
            <label className="text-[11px] font-medium text-ink-faint flex items-center gap-1">
              <AlertTriangle size={11} className={task.blocker ? 'text-warning' : ''} /> 阻塞／等待原因
            </label>
            <input
              aria-label="阻塞／等待原因"
              placeholder="例如：等 FAE 回覆、等樣品到貨..."
              value={task.blocker ?? ''}
              onChange={(e) => updateField({ blocker: e.target.value })}
              className="w-full h-8 bg-surface border border-edge rounded-lg px-2.5 text-xs text-ink outline-none focus:border-accent"
            />
          </div>

          {/* 目前進度／備註 */}
          <div className="space-y-1">
            <label className="text-[11px] font-medium text-ink-faint block">目前進度／備註</label>
            <textarea
              aria-label="目前進度／備註"
              rows={4}
              placeholder="記錄目前情況、溝通紀錄或補充說明…"
              value={task.notes ?? ''}
              onChange={(e) => updateField({ notes: e.target.value })}
              className="w-full bg-surface border border-edge rounded-lg px-2.5 py-2 text-xs text-ink outline-none focus:border-accent resize-y leading-relaxed"
            />
          </div>

          {/* 子任務區塊 */}
          <div className="space-y-2 border-t border-edge/60 pt-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-ink-subtle">
                子任務 {(task.subTasks?.length ?? 0) > 0 ? `(${task.subTasks!.length})` : ''}
              </span>
            </div>
            {(task.subTasks ?? []).length > 0 && (
              <div className="space-y-1.5">
                {(task.subTasks ?? []).map((sub) => (
                  <div
                    key={sub.id}
                    className="flex items-center gap-1.5 rounded-lg border border-edge/60 bg-surface/50 px-2 py-1.5"
                  >
                    <select
                      aria-label={`子任務狀態 ${sub.title}`}
                      value={sub.status ?? '待辦'}
                      onChange={(e) => updateSubTask(sub.id, { status: e.target.value as TaskStatus })}
                      className="bg-panel border border-edge rounded px-1.5 py-0.5 text-[11px] text-ink outline-none shrink-0"
                    >
                      {STATUS_OPTIONS.map((st) => (
                        <option key={st} value={st} className="bg-panel text-ink">
                          {st}
                        </option>
                      ))}
                    </select>
                    <input
                      aria-label={`子任務名稱 ${sub.title}`}
                      value={sub.title}
                      onChange={(e) => updateSubTask(sub.id, { title: e.target.value })}
                      className={`flex-1 min-w-0 bg-transparent text-xs outline-none ${
                        sub.status === '已完成' ? 'line-through text-ink-faint' : 'text-ink'
                      }`}
                    />
                    <input
                      type="date"
                      aria-label={`子任務到期日 ${sub.title}`}
                      value={sub.dueDate ?? ''}
                      onChange={(e) => onPostpone(sub.id, e.target.value)}
                      className="w-[7.25rem] bg-panel border border-edge rounded px-1.5 py-0.5 font-mono text-[11px] text-ink-subtle outline-none shrink-0"
                    />
                    <button
                      type="button"
                      aria-label={`刪除子任務 ${sub.title}`}
                      onClick={() => removeSubTask(sub.id)}
                      className="text-ink-faint hover:text-danger p-0.5 shrink-0"
                    >
                      <Trash2 size={12} />
                    </button>
                  </div>
                ))}
              </div>
            )}

            {/* 新增子任務 */}
            <div className="flex items-center gap-1.5">
              <input
                aria-label="新增子任務標題"
                placeholder="新增子任務..."
                value={newSubTitle}
                onChange={(e) => setNewSubTitle(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && handleAddSub()}
                className="flex-1 min-w-0 bg-surface border border-edge rounded-lg px-2.5 py-1.5 text-xs text-ink outline-none focus:border-accent"
              />
              <input
                type="date"
                aria-label="新增子任務到期日"
                value={newSubDate}
                onChange={(e) => setNewSubDate(e.target.value)}
                className="w-[7.5rem] bg-surface border border-edge rounded-lg px-2 py-1.5 font-mono text-xs text-ink outline-none focus:border-accent"
              />
              <button
                type="button"
                disabled={!newSubTitle.trim()}
                onClick={handleAddSub}
                className="inline-flex items-center gap-1 text-xs px-2.5 py-1.5 rounded-lg bg-accent/20 border border-accent/40 text-accent hover:bg-accent/30 disabled:opacity-40 shrink-0"
              >
                <Plus size={12} /> 加入
              </button>
            </div>
          </div>

          {/* 來源與記錄資訊（次要欄位集中收斂在這裡） */}
          {(task.source || task.recordedDate || refBadge) && (
            <div className="rounded-lg border border-edge/50 bg-surface/35 px-3 py-2 text-[11px] text-ink-faint flex flex-wrap gap-x-4 gap-y-1">
              {task.source && <span>來源：{task.source}</span>}
              {task.recordedDate && <span className="font-mono">記錄：{task.recordedDate}</span>}
              {refBadge && <span className="font-mono">編號：{refBadge}</span>}
            </div>
          )}
        </div>

        {/* 底部刪除列 */}
        <div className="border-t border-edge bg-surface/50 px-4 py-2.5 flex items-center justify-between gap-2">
          {confirmDelete ? (
            <div className="flex items-center gap-2 text-xs">
              <span className="text-danger">確認刪除此任務？</span>
              <button
                type="button"
                onClick={() => {
                  onDelete(task.id);
                  onClose();
                }}
                className="text-danger font-medium hover:underline"
              >
                確認刪除
              </button>
              <button
                type="button"
                onClick={() => setConfirmDelete(false)}
                className="text-ink-faint hover:text-ink"
              >
                取消
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setConfirmDelete(true)}
              className="inline-flex items-center gap-1 text-xs text-ink-faint hover:text-danger transition-colors"
            >
              <Trash2 size={13} /> 刪除任務
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            className="text-xs px-3 py-1 rounded-lg bg-surface border border-edge text-ink-subtle hover:text-ink"
          >
            完成
          </button>
        </div>
      </aside>
    </div>
  );
}
