import { useState } from 'react';
import { CheckCircle2, ChevronDown, ChevronRight, FileUp, Search, X } from 'lucide-react';
import type { useTasks } from '../hooks/useTasks';
import type { useProjects } from '../hooks/useProjects';
import type { usePrograms } from '../hooks/usePrograms';
import { DEFAULT_PROJECT_ID } from '../hooks/useProjects';
import type { Task, TaskHorizon } from '../types';
import { flattenTaskLeaves, getEffectiveDueDate, getEffectiveStatus } from '../services/taskUtils';
import {
  extractProgramIdFromTaskProjectId,
  formatProjectFullLabel,
  resolveTaskScopeLabel,
  toProgramTaskProjectId,
} from '../services/projectUtils';
import {
  countTaskLeaves,
  getTasksForTab,
  mergeFilteredTaskUpdate,
  type TaskPageTab,
} from '../services/taskSelectors';
import { addCalendarDaysIso, localTodayIso, startOfWeekIso } from '../services/dateUtils';
import { formatExternalRefBadge } from '../services/workMemoImport';
import TaskRow from '../components/tasks/TaskRow';
import NewTaskForm from '../components/tasks/NewTaskForm';
import ImportMemoModal, { type MemoImportSummary } from '../components/tasks/ImportMemoModal';

interface TasksProps {
  tasksApi: ReturnType<typeof useTasks>;
  projectsApi: ReturnType<typeof useProjects>;
  programsApi: ReturnType<typeof usePrograms>;
}

type Bucket = 'overdue' | 'today' | 'week' | 'actionMe' | 'waitingOther' | 'longTerm' | 'done';
type HorizonFilter = 'all' | TaskHorizon;

const TABS: TaskPageTab[] = ['全部', '待我處理', '等對方', '進行中', '延遲', '已完成'];
const BUCKET_ORDER: Bucket[] = ['overdue', 'today', 'week', 'actionMe', 'waitingOther', 'longTerm', 'done'];
const BUCKET_META: Record<Bucket, { label: string; color: string }> = {
  overdue: { label: '延遲', color: 'text-danger' },
  today: { label: '今天', color: 'text-warning' },
  week: { label: '本週', color: 'text-info' },
  actionMe: { label: '待我處理', color: 'text-accent' },
  waitingOther: { label: '等對方回覆', color: 'text-warning' },
  longTerm: { label: '長期追蹤', color: 'text-info' },
  done: { label: '已完成', color: 'text-success' },
};

function getBucket(task: Task, today: string, weekEnd: string): Bucket {
  if (getEffectiveStatus(task) === '已完成') return 'done';
  const dueDate = getEffectiveDueDate(task);
  if (dueDate) {
    if (dueDate < today) return 'overdue';
    if (dueDate === today) return 'today';
    if (dueDate <= weekEnd) return 'week';
  }
  if (task.horizon === 'long') return 'longTerm';
  if (task.waitingOn === 'other') return 'waitingOther';
  return 'actionMe';
}

function matchesHorizon(task: Task, horizonFilter: HorizonFilter): boolean {
  if (horizonFilter === 'all') return true;
  return (task.horizon ?? 'short') === horizonFilter;
}

function taskMatchesQuery(task: Task, query: string, scopeLabel: string): boolean {
  const q = query.toLowerCase();
  const refBadge = formatExternalRefBadge(task.externalRef)?.toLowerCase() ?? '';
  if (
    task.title.toLowerCase().includes(q) ||
    (task.notes?.toLowerCase().includes(q) ?? false) ||
    (task.blocker?.toLowerCase().includes(q) ?? false) ||
    (task.source?.toLowerCase().includes(q) ?? false) ||
    (task.externalRef?.toLowerCase().includes(q) ?? false) ||
    refBadge.includes(q) ||
    scopeLabel.toLowerCase().includes(q)
  ) {
    return true;
  }
  return (task.subTasks ?? []).some((sub) => taskMatchesQuery(sub, query, scopeLabel));
}

function countBucketDisplayItems(tasks: Task[], bucket: Bucket): number {
  const leaves = flattenTaskLeaves(tasks);
  if (bucket === 'done') return leaves.length;
  return leaves.filter((leaf) => getEffectiveStatus(leaf) !== '已完成').length;
}

export default function Tasks({ tasksApi, projectsApi, programsApi }: TasksProps) {
  const { tasks, addTask, updateTask, postponeTask, addSubTask, deleteTask, syncMemoTasks } = tasksApi;
  const programs = programsApi.programs;
  const [activeTab, setActiveTab] = useState<TaskPageTab>('全部');
  const [horizonFilter, setHorizonFilter] = useState<HorizonFilter>('all');
  const [filterProjectId, setFilterProjectId] = useState<string>('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [doneExpandedInAll, setDoneExpandedInAll] = useState(false);
  const [importModalOpen, setImportModalOpen] = useState(false);
  const [importNotice, setImportNotice] = useState<MemoImportSummary | null>(null);

  const today = localTodayIso();
  const weekEnd = addCalendarDaysIso(startOfWeekIso(today), 6) ?? today;
  const filterProgramId = extractProgramIdFromTaskProjectId(filterProjectId);
  const projectScopedTasks = filterProjectId === 'ALL'
    ? tasks
    : filterProgramId
      ? tasks.filter((task) => {
          if (task.projectId === filterProjectId) return true;
          const proj = projectsApi.projects.find((p) => p.id === task.projectId);
          return proj?.programId === filterProgramId;
        })
      : tasks.filter((task) => task.projectId === filterProjectId);

  const horizonScopedTasks = horizonFilter === 'all'
    ? projectScopedTasks
    : projectScopedTasks.filter((task) => matchesHorizon(task, horizonFilter));

  const trimmedQuery = searchQuery.trim();
  const filteredTasks = trimmedQuery
    ? horizonScopedTasks.filter((task) =>
        taskMatchesQuery(task, trimmedQuery, resolveTaskScopeLabel(task.projectId, projectsApi.projects, programs))
      )
    : horizonScopedTasks;

  const visibleTasks = getTasksForTab(filteredTasks, activeTab, today)
    .sort((a, b) => (getEffectiveDueDate(a) ?? '9999-99-99').localeCompare(getEffectiveDueDate(b) ?? '9999-99-99'));
  const buckets: Record<Bucket, Task[]> = {
    overdue: [],
    today: [],
    week: [],
    actionMe: [],
    waitingOther: [],
    longTerm: [],
    done: [],
  };
  const selectableProjects = projectsApi.projects.filter((p) => p.id !== DEFAULT_PROJECT_ID);

  for (const task of visibleTasks) {
    buckets[getBucket(task, today, weekEnd)].push(task);
  }

  return (
    <div>
      <div className="mb-4 flex items-center justify-between gap-3 flex-wrap">
        <h1 className="text-2xl font-semibold">待辦事項</h1>
        <div className="flex items-center gap-2.5 flex-wrap">
          <div className="flex items-center gap-1.5 rounded-lg border border-edge bg-surface px-2.5 py-1.5">
            <Search size={13} className="text-ink-faint shrink-0" aria-hidden="true" />
            <input
              aria-label="篩選待辦關鍵字"
              className="w-56 bg-transparent text-xs text-ink placeholder:text-ink-faint outline-none"
              placeholder="篩選關鍵字（廠商/來源/#編號）..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
            />
            {searchQuery && (
              <button type="button" aria-label="清除關鍵字" onClick={() => setSearchQuery('')} className="text-ink-faint hover:text-ink">
                <X size={12} />
              </button>
            )}
          </div>
          <label className="flex items-center gap-2 text-xs text-ink-muted">
            專案／主控篩選
            <select
              aria-label="依專案篩選任務"
              value={filterProjectId}
              onChange={(e) => setFilterProjectId(e.target.value)}
              className="bg-surface border border-edge rounded-lg px-2.5 py-1.5 text-xs text-ink outline-none"
            >
              <option value="ALL">全部</option>
              <option value={DEFAULT_PROJECT_ID}>日常行政/雜項</option>
              {programs.length > 0 && (
                <optgroup label="主控/Other（含旗下專案）">
                  {programs.map((pg) => (
                    <option key={pg.id} value={toProgramTaskProjectId(pg.id)}>主控：{pg.name}</option>
                  ))}
                </optgroup>
              )}
              <optgroup label="個別專案">
                {selectableProjects.map((p) => (
                  <option key={p.id} value={p.id}>{formatProjectFullLabel(p, programs)}</option>
                ))}
              </optgroup>
            </select>
          </label>
          <button
            type="button"
            onClick={() => setImportModalOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-accent/40 bg-accent/10 px-3 py-1.5 text-xs font-medium text-accent transition-colors hover:bg-accent/20"
          >
            <FileUp size={13} aria-hidden="true" />
            匯入 MD
          </button>
        </div>
      </div>

      {importNotice && (
        <div className="mb-4 flex items-center justify-between gap-3 rounded-lg border border-success/35 bg-success/10 px-3.5 py-2 text-xs text-success">
          <div className="flex items-center gap-2">
            <CheckCircle2 size={14} className="shrink-0" />
            <span>
              已完成工作備忘同步：新增 {importNotice.created} 筆
              {importNotice.updated > 0 ? `、更新 ${importNotice.updated} 筆` : ''}
              {importNotice.completed > 0 ? `、標記完成 ${importNotice.completed} 筆` : ''}
              {importNotice.unchanged > 0 ? `（${importNotice.unchanged} 筆無變動）` : ''}。
            </span>
          </div>
          <button
            type="button"
            aria-label="關閉同步通知"
            onClick={() => setImportNotice(null)}
            className="text-success/80 hover:text-success"
          >
            <X size={13} />
          </button>
        </div>
      )}

      <NewTaskForm projects={projectsApi.projects} programs={programs} onCreate={addTask} />

      <div className="mt-5 flex flex-wrap items-center justify-between gap-2 border-b border-edge pb-3">
        <div className="flex flex-wrap gap-2" role="tablist" aria-label="任務篩選">
          {TABS.map((tab) => {
            const active = activeTab === tab;
            return (
              <button
                key={tab}
                type="button"
                role="tab"
                id={`task-tab-${tab}`}
                aria-controls="task-tab-panel"
                aria-selected={active}
                onClick={() => setActiveTab(tab)}
                className={`rounded-md px-3 py-1.5 text-sm transition-colors ${active
                  ? 'bg-accent/20 text-accent'
                  : 'text-ink-muted hover:bg-surface hover:text-ink'} focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-canvas`}
              >
                {tab}
                <span className="ml-1.5 text-xs text-ink-faint">
                  {countTaskLeaves(getTasksForTab(filteredTasks, tab, today))}
                </span>
              </button>
            );
          })}
        </div>

        <div className="inline-flex items-center rounded-lg border border-edge bg-surface p-0.5 text-xs" role="group" aria-label="週期篩選">
          {(
            [
              ['all', '全部週期'],
              ['short', '短期'],
              ['long', '長期'],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setHorizonFilter(id)}
              className={`rounded-md px-2.5 py-1 transition-colors ${
                horizonFilter === id
                  ? 'bg-panel text-ink font-medium shadow-xs'
                  : 'text-ink-muted hover:text-ink'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {visibleTasks.length === 0 && <p className="mt-4 text-sm text-ink-faint">目前沒有符合此篩選條件的任務。</p>}

      <div id="task-tab-panel" role="tabpanel" aria-labelledby={`task-tab-${activeTab}`} className="mt-4 space-y-6">
        {BUCKET_ORDER.filter((bucket) => buckets[bucket].length > 0).map((bucket) => {
          const isCollapsibleDone = bucket === 'done' && activeTab === '全部' && !trimmedQuery;
          const isBucketCollapsed = isCollapsibleDone && !doneExpandedInAll;
          const bucketCount = countBucketDisplayItems(buckets[bucket], bucket);
          return (
            <section key={bucket}>
              {isCollapsibleDone ? (
                <button
                  type="button"
                  onClick={() => setDoneExpandedInAll((v) => !v)}
                  className="mb-3 flex w-full items-center gap-2 text-left group"
                >
                  {isBucketCollapsed ? (
                    <ChevronRight size={14} className="text-ink-muted group-hover:text-ink" />
                  ) : (
                    <ChevronDown size={14} className="text-ink-muted group-hover:text-ink" />
                  )}
                  <span className={`text-xs font-semibold ${BUCKET_META[bucket].color}`}>{BUCKET_META[bucket].label}</span>
                  <span className="text-xs text-ink-faint">{bucketCount} 項</span>
                  <span className="text-[11px] text-ink-faint group-hover:text-ink-muted">
                    {isBucketCollapsed ? '（點擊展開）' : '（點擊收合）'}
                  </span>
                  <div className="h-px flex-1 bg-surface" />
                </button>
              ) : (
                <div className="mb-3 flex items-center gap-3">
                  <span className={`text-xs font-semibold ${BUCKET_META[bucket].color}`}>{BUCKET_META[bucket].label}</span>
                  <span className="text-xs text-ink-faint">{bucketCount} 項</span>
                  <div className="h-px flex-1 bg-surface" />
                </div>
              )}
              {!isBucketCollapsed && (
                <div className="space-y-2.5">
                  {buckets[bucket].map((task) => {
                    const sourceTask = tasks.find((t) => t.id === task.id);
                    const subTaskSummary = sourceTask?.subTasks?.length
                      ? {
                          total: sourceTask.subTasks.length,
                          done: sourceTask.subTasks.filter((s) => getEffectiveStatus(s) === '已完成').length,
                          visible: task.subTasks?.length ?? 0,
                        }
                      : undefined;
                    const isAssignedScope = task.projectId !== DEFAULT_PROJECT_ID;
                    const inlineScopeControl = (
                      <select
                        aria-label={`調整 ${task.title} 所屬專案`}
                        title="點擊直接調整所屬專案／主控"
                        value={task.projectId}
                        onChange={(e) => updateTask(task.id, { projectId: e.target.value })}
                        className={`h-6 max-w-[14rem] cursor-pointer truncate rounded border px-1.5 text-[11px] outline-none transition-colors ${
                          isAssignedScope
                            ? 'border-accent/30 bg-accent/10 text-accent hover:border-accent/60'
                            : 'border-edge/70 bg-surface/60 text-ink-faint hover:border-edge hover:text-ink-muted'
                        }`}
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
                    );
                    return (
                      <TaskRow
                        key={task.id}
                        task={task}
                        inlineScopeControl={inlineScopeControl}
                        subTaskSummary={subTaskSummary}
                        onChange={(updated) => {
                          const source = tasks.find((t) => t.id === updated.id);
                          updateTask(updated.id, source ? mergeFilteredTaskUpdate(source, updated) : updated);
                        }}
                        onPostpone={postponeTask}
                        onAddSubTask={addSubTask}
                        onDelete={deleteTask}
                      />
                    );
                  })}
                </div>
              )}
            </section>
          );
        })}
      </div>

      <ImportMemoModal
        open={importModalOpen}
        existingTasks={tasks}
        projects={projectsApi.projects}
        programs={programs}
        onClose={() => setImportModalOpen(false)}
        onApply={(batch, summary) => {
          syncMemoTasks(batch);
          setImportNotice(summary);
        }}
      />
    </div>
  );
}
