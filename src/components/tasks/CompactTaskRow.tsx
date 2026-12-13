import { useState, type ReactNode } from 'react';
import { AlertTriangle, ChevronDown, ChevronRight, Flame, MessageSquareText } from 'lucide-react';
import type { Program, Project, Task, TaskStatus } from '../../types';
import { DEFAULT_PROJECT_ID } from '../../hooks/useProjects';
import { formatProjectFullLabel, toProgramTaskProjectId } from '../../services/projectUtils';
import {
  getEffectiveDueDate,
  getEffectiveStatus,
  getTaskOverdueDays,
  isParentTask,
  isTaskUrgent,
} from '../../services/taskUtils';

// 統一的 7 欄固定網格：展開槽 | 狀態燈 | 標題＋摘要 | 專案歸屬 | 球權燈 | 到期日 | 狀態標記
// 個別專案內可省略「專案歸屬」欄（6 欄），確保表頭、單一任務、父任務、子任務完全垂直對齊。
export const TASK_LIST_GRID =
  'grid grid-cols-[1.125rem_4.75rem_minmax(0,1fr)_10.5rem_4.5rem_7.75rem_4.5rem] items-center gap-2.5';
export const TASK_LIST_GRID_COMPACT =
  'grid grid-cols-[1.125rem_4.75rem_minmax(0,1fr)_4.5rem_7.75rem_4.5rem] items-center gap-2.5';

const STATUS_PILL_STYLE: Record<TaskStatus, string> = {
  待辦: 'border-edge bg-surface/80 text-ink-muted',
  進行中: 'border-warning/40 bg-warning/15 text-warning',
  已完成: 'border-success/40 bg-success/15 text-success',
};

interface CompactTaskRowProps {
  task: Task;
  scopeLabel?: string;
  isAssignedScope?: boolean;
  hideScope?: boolean;
  projects?: Project[];
  programs?: Program[];
  inlineAction?: ReactNode;
  today: string;
  selected?: boolean;
  subTaskSummary?: { total: number; done: number; visible: number };
  onSelect: (taskId: string) => void;
  onChange: (updated: Task) => void;
  onPostpone?: (id: string, newDate: string) => void;
}

export function TaskListHeader({ hideScope = false }: { hideScope?: boolean } = {}) {
  return (
    <div
      className={`${hideScope ? TASK_LIST_GRID_COMPACT : TASK_LIST_GRID} bg-surface/65 border-b border-edge px-3 py-1.5 text-[11px] font-medium text-ink-faint select-none`}
    >
      <span aria-hidden="true" />
      <span className="text-center">狀態</span>
      <span>待辦事項</span>
      {!hideScope && <span>專案／主控</span>}
      <span className="text-center">球權</span>
      <span className="text-right">到期日</span>
      <span className="text-right">標記</span>
    </div>
  );
}

export default function CompactTaskRow({
  task,
  scopeLabel = '',
  isAssignedScope = false,
  hideScope = false,
  projects,
  programs = [],
  inlineAction,
  today,
  selected = false,
  subTaskSummary,
  onSelect,
  onChange,
  onPostpone,
}: CompactTaskRowProps) {
  const [collapsed, setCollapsed] = useState(false);

  const gridClass = hideScope ? TASK_LIST_GRID_COMPACT : TASK_LIST_GRID;
  const selectableProjects = projects
    ? projects.filter((p) => p.id !== DEFAULT_PROJECT_ID)
    : null;
  const canEditScopeInline = !hideScope && selectableProjects !== null;
  const isParent = isParentTask(task);
  const effectiveStatus: TaskStatus = getEffectiveStatus(task) ?? '待辦';
  const effectiveDueDate = getEffectiveDueDate(task);
  const overdueDays = getTaskOverdueDays(task, today);
  const urgent = isTaskUrgent(task);
  const done = effectiveStatus === '已完成';
  const isWaitingOther = task.waitingOn === 'other';
  const isLongTerm = task.horizon === 'long';
  const trimmedBlocker = task.blocker?.trim() ?? '';
  const trimmedNote = task.notes?.trim() ?? '';
  const postponeCount = task.postponeHistory?.length ?? 0;

  const subs = task.subTasks ?? [];
  const totalSubs = subTaskSummary?.total ?? subs.length;
  const doneSubs = subTaskSummary?.done ?? subs.filter((s) => getEffectiveStatus(s) === '已完成').length;

  function updateField(patch: Partial<Task>) {
    onChange({ ...task, ...patch });
  }

  function updateSubStatus(subId: string, status: TaskStatus) {
    onChange({
      ...task,
      subTasks: subs.map((s) => (s.id === subId ? { ...s, status } : s)),
    });
  }

  function handleDueDateChange(targetId: string, nextDate: string, isSub = false) {
    if (onPostpone) {
      onPostpone(targetId, nextDate);
      return;
    }
    const normalized = nextDate.trim() || undefined;
    if (isSub) {
      onChange({
        ...task,
        subTasks: subs.map((s) => (s.id === targetId ? { ...s, dueDate: normalized } : s)),
      });
    } else {
      updateField({ dueDate: normalized });
    }
  }

  // 右側「標記」欄優先順序：延遲 > 長期 > 順延（維持單一對齊膠囊，不堆疊）
  function renderTagBadge(itemOverdue: number, itemLongTerm: boolean, itemPostponeCount: number) {
    if (itemOverdue > 0) {
      return (
        <span className="inline-block w-full text-center rounded border border-danger/35 bg-danger/10 px-1.5 py-0.5 text-[11px] font-medium text-danger whitespace-nowrap tabular-nums">
          延遲 {itemOverdue}天
        </span>
      );
    }
    if (itemLongTerm) {
      return (
        <span className="inline-block w-full text-center rounded border border-info/35 bg-info/10 px-1.5 py-0.5 text-[11px] text-info whitespace-nowrap">
          長期
        </span>
      );
    }
    if (itemPostponeCount > 0) {
      return (
        <span className="inline-block w-full text-center rounded border border-edge bg-surface/70 px-1.5 py-0.5 text-[11px] text-ink-faint whitespace-nowrap tabular-nums">
          順延{itemPostponeCount}
        </span>
      );
    }
    return null;
  }

  const parentAccentBar = !isParent
    ? ''
    : done
      ? 'border-l-4 border-l-success/80'
      : overdueDays > 0
        ? 'border-l-4 border-l-danger/85'
        : 'border-l-4 border-l-accent';

  return (
    <div className={parentAccentBar}>
      {/* 主任務列 */}
      <div
        role="button"
        tabIndex={0}
        onClick={() => onSelect(task.id)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            onSelect(task.id);
          }
        }}
        className={`${gridClass} px-3 py-2 cursor-pointer transition-colors ${
          selected
            ? 'bg-accent/15'
            : isParent
              ? 'bg-surface/90 hover:bg-surface'
              : done
                ? 'opacity-65 hover:opacity-100 hover:bg-surface/50'
                : 'hover:bg-surface/50'
        }`}
      >
        {/* Col 1: 展開箭頭槽（父任務顯示明顯切換框） */}
        <div className="flex items-center justify-center">
          {isParent ? (
            <button
              type="button"
              aria-label={collapsed ? `展開子任務 ${task.title}` : `收合子任務 ${task.title}`}
              title={collapsed ? '展開子任務' : '收合子任務'}
              onClick={(e) => {
                e.stopPropagation();
                setCollapsed((v) => !v);
              }}
              className="flex h-5 w-5 items-center justify-center rounded border border-accent/60 bg-accent/15 text-accent hover:bg-accent/25 transition-colors"
            >
              {collapsed ? <ChevronRight size={13} /> : <ChevronDown size={13} />}
            </button>
          ) : null}
        </div>

        {/* Col 2: 狀態燈（固定寬度完全對齊） */}
        <div onClick={(e) => e.stopPropagation()}>
          {isParent ? (
            <span
              className={`flex h-6 w-full items-center justify-center rounded-md border text-xs font-medium ${STATUS_PILL_STYLE[effectiveStatus]}`}
            >
              {effectiveStatus}
            </span>
          ) : (
            <select
              aria-label={`變更 ${task.title} 狀態`}
              value={task.status ?? '待辦'}
              onChange={(e) => updateField({ status: e.target.value as TaskStatus })}
              className={`h-6 w-full cursor-pointer rounded-md border px-1 text-center text-xs font-medium outline-none transition-colors ${STATUS_PILL_STYLE[effectiveStatus]}`}
            >
              <option value="待辦" className="bg-panel text-ink">待辦</option>
              <option value="進行中" className="bg-panel text-ink">進行中</option>
              <option value="已完成" className="bg-panel text-ink">已完成</option>
            </select>
          )}
        </div>

        {/* Col 3: 標題＋極簡一行摘要 */}
        <div className="min-w-0">
          <div className="flex items-start gap-1.5 min-w-0">
            {urgent && <Flame size={13} className="mt-0.5 text-danger shrink-0" aria-label="急件" />}
            <span
              className={`text-sm leading-snug line-clamp-2 ${
                isParent ? 'font-semibold' : 'font-medium'
              } ${done ? 'line-through text-ink-muted' : 'text-ink'}`}
              title={task.title}
            >
              {task.title}
            </span>
            {isParent && (
              <span
                className="shrink-0 rounded-full bg-accent/15 border border-accent/35 px-2 py-0.5 font-mono text-[10px] font-medium text-accent tabular-nums"
                title={`共 ${totalSubs} 項子任務，已完成 ${doneSubs} 項`}
              >
                子項 {doneSubs}/{totalSubs}
              </span>
            )}
            {inlineAction && (
              <div className="shrink-0" onClick={(e) => e.stopPropagation()}>
                {inlineAction}
              </div>
            )}
          </div>
          {(trimmedBlocker || trimmedNote) && (
            <div className="mt-0.5 flex items-center gap-2 text-[11px] text-ink-faint min-w-0">
              {trimmedBlocker && (
                <span className="inline-flex items-center gap-1 text-warning truncate max-w-[14rem]">
                  <AlertTriangle size={10} className="shrink-0" />
                  <span className="truncate">{trimmedBlocker}</span>
                </span>
              )}
              {trimmedNote && (
                <span className="inline-flex items-center gap-1 truncate min-w-0">
                  <MessageSquareText size={10} className="shrink-0 opacity-70" />
                  <span className="truncate">{trimmedNote}</span>
                </span>
              )}
            </div>
          )}
        </div>

        {/* Col 4: 所屬專案／主控（支援原地直接切換；單一專案檢視時隱藏） */}
        {!hideScope && (
          <div className="min-w-0" onClick={(e) => e.stopPropagation()}>
            {canEditScopeInline ? (
              <select
                aria-label={`變更 ${task.title} 專案歸屬`}
                title={scopeLabel}
                value={task.projectId}
                onChange={(e) => updateField({ projectId: e.target.value })}
                className={`h-6 w-full cursor-pointer truncate rounded border border-transparent px-1.5 text-[11px] outline-none transition-colors hover:border-edge focus:border-accent ${
                  isAssignedScope
                    ? 'bg-accent/10 text-accent font-medium hover:bg-accent/15'
                    : 'bg-transparent text-ink-faint hover:bg-surface/60'
                }`}
              >
                <option value={DEFAULT_PROJECT_ID} className="bg-panel text-ink">
                  日常行政/雜項
                </option>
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
                  {selectableProjects!.map((p) => (
                    <option key={p.id} value={p.id} className="bg-panel text-ink">
                      {formatProjectFullLabel(p, programs)}
                    </option>
                  ))}
                </optgroup>
              </select>
            ) : (
              <span
                title={scopeLabel}
                className={`block truncate rounded px-1.5 py-0.5 text-[11px] ${
                  isAssignedScope
                    ? 'bg-accent/10 text-accent'
                    : 'text-ink-faint'
                }`}
              >
                {scopeLabel}
              </span>
            )}
          </div>
        )}

        {/* Col 5: 球權狀態燈（固定寬度對齊，一鍵切換） */}
        <div onClick={(e) => e.stopPropagation()}>
          <button
            type="button"
            title={isWaitingOther ? '目前等對方，點擊切換回待我處理' : '目前待我處理，點擊切換為等對方'}
            onClick={() => updateField({ waitingOn: isWaitingOther ? 'me' : 'other' })}
            className={`h-6 w-full rounded-md border text-[11px] font-medium transition-colors ${
              isWaitingOther
                ? 'border-warning/40 bg-warning/15 text-warning hover:bg-warning/25'
                : 'border-edge/70 bg-surface/50 text-ink-muted hover:border-accent/50 hover:text-accent'
            }`}
          >
            {isWaitingOther ? '等對方' : '待我'}
          </button>
        </div>

        {/* Col 6: 到期日（葉任務支援原地直改；父任務顯示子項最早到期日） */}
        <div
          onClick={(e) => {
            if (!isParent) e.stopPropagation();
          }}
          className="flex justify-end"
        >
          {isParent ? (
            <span
              title="父任務到期日由子任務最早到期日自動推算"
              className={`px-1 font-mono text-xs tabular-nums whitespace-nowrap ${
                overdueDays > 0 ? 'text-danger font-medium' : 'text-ink-muted'
              }`}
            >
              {effectiveDueDate ?? '—'}
            </span>
          ) : (
            <input
              type="date"
              aria-label={`變更 ${task.title} 到期日`}
              title={task.dueDate ? `到期日 ${task.dueDate}（點擊直接修改）` : '尚未設定到期日（點擊設定）'}
              value={task.dueDate ?? ''}
              onChange={(e) => handleDueDateChange(task.id, e.target.value, false)}
              className={`h-6 w-full cursor-pointer rounded border border-transparent bg-transparent px-1 text-right font-mono text-[11px] tabular-nums outline-none transition-colors hover:border-edge hover:bg-surface/60 focus:border-accent ${
                overdueDays > 0
                  ? 'text-danger font-medium'
                  : task.dueDate
                    ? 'text-ink-muted'
                    : 'text-ink-faint/60'
              }`}
            />
          )}
        </div>

        {/* 狀態標記（延遲 / 長期 / 順延） */}
        <div className="flex justify-end">
          {renderTagBadge(overdueDays, isLongTerm, postponeCount)}
        </div>
      </div>

      {/* 子任務列（使用完全相同的固定網格對齊，並加上左側樹狀引導線與內凹底色） */}
      {isParent && !collapsed && subs.length > 0 && (
        <div className="divide-y divide-edge/60 border-t border-edge bg-canvas/85">
          {subs.map((sub, subIdx) => {
            const subStatus: TaskStatus = getEffectiveStatus(sub) ?? '待辦';
            const subDone = subStatus === '已完成';
            const subOverdue = getTaskOverdueDays(sub, today);
            const isLastSub = subIdx === subs.length - 1;
            return (
              <div
                key={sub.id}
                onClick={() => onSelect(task.id)}
                className={`${gridClass} px-3 py-1.5 cursor-pointer hover:bg-surface/55 transition-colors ${
                  subDone ? 'opacity-70' : ''
                }`}
              >
                {/* 樹狀連線槽 */}
                <div className="relative flex h-full items-center justify-center" aria-hidden="true">
                  <span
                    className={`w-0.5 bg-accent/65 ${isLastSub ? 'h-1/2 self-start' : 'h-full'}`}
                  />
                  <span className="absolute left-1/2 top-1/2 h-0.5 w-2.5 bg-accent/65" />
                </div>

                <div onClick={(e) => e.stopPropagation()}>
                  <select
                    aria-label={`變更子任務 ${sub.title} 狀態`}
                    value={sub.status ?? '待辦'}
                    onChange={(e) => updateSubStatus(sub.id, e.target.value as TaskStatus)}
                    className={`h-5 w-full cursor-pointer rounded border px-1 text-center text-[11px] font-medium outline-none ${STATUS_PILL_STYLE[subStatus]}`}
                  >
                    <option value="待辦" className="bg-panel text-ink">待辦</option>
                    <option value="進行中" className="bg-panel text-ink">進行中</option>
                    <option value="已完成" className="bg-panel text-ink">已完成</option>
                  </select>
                </div>

                <div className="min-w-0 flex items-center gap-1.5 pl-3">
                  <span className="h-1.5 w-1.5 rounded-full bg-accent shrink-0" aria-hidden="true" />
                  <span
                    className={`text-xs truncate ${subDone ? 'line-through text-ink-muted' : 'text-ink-subtle font-medium'}`}
                    title={sub.title}
                  >
                    {sub.title}
                  </span>
                </div>

                {!hideScope && <span aria-hidden="true" />}
                <span aria-hidden="true" />

                <div onClick={(e) => e.stopPropagation()} className="flex justify-end">
                  <input
                    type="date"
                    aria-label={`變更子任務 ${sub.title} 到期日`}
                    title={sub.dueDate ? `到期日 ${sub.dueDate}（點擊直接修改）` : '點擊設定子任務到期日'}
                    value={sub.dueDate ?? ''}
                    onChange={(e) => handleDueDateChange(sub.id, e.target.value, true)}
                    className={`h-5 w-full cursor-pointer rounded border border-transparent bg-transparent px-1 text-right font-mono text-[11px] tabular-nums outline-none transition-colors hover:border-edge hover:bg-surface/60 focus:border-accent ${
                      subOverdue > 0
                        ? 'text-danger font-medium'
                        : sub.dueDate
                          ? 'text-ink-faint'
                          : 'text-ink-faint/55'
                    }`}
                  />
                </div>

                <div className="flex justify-end">
                  {renderTagBadge(subOverdue, false, sub.postponeHistory?.length ?? 0)}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
