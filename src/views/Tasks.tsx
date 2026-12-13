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
import CompactTaskRow, { TaskListHeader } from '../components/tasks/CompactTaskRow';
import TaskDetailDrawer from '../components/tasks/TaskDetailDrawer';
import NewTaskForm from '../components/tasks/NewTaskForm';
import ImportMemoModal, { type MemoImportSummary } from '../components/tasks/ImportMemoModal';

interface TasksProps {
  tasksApi: ReturnType<typeof useTasks>;
  projectsApi: ReturnType<typeof useProjects>;
  programsApi: ReturnType<typeof usePrograms>;
}

type Bucket = 'overdue' | 'today' | 'week' | 'actionMe' | 'waitingOther' | 'longTerm' | 'done';
type HorizonFilter = 'all' | TaskHorizon;
type GroupMode = 'time' | 'program';

const TABS: TaskPageTab[] = ['全部', '待我處理', '等對方', '進行中', '延遲', '已完成'];
const BUCKET_ORDER: Bucket[] = ['overdue', 'today', 'week', 'actionMe', 'waitingOther', 'longTerm', 'done'];
const BUCKET_META: Record<Bucket, { label: string; color: string }> = {
  overdue: { label: '延遲', color: 'text-danger' },
  today: { label: '今天', color: 'text-warning' },
  week: { label: '本週', color: 'text-info' },
  actionMe: { label: '待我處理', color: 'text-accent' },
  waitingOther: { label: '等對方回覆', color: 'text-warning' },
  longTerm: { label: '長期項目', color: 'text-info' },
  done: { label: '已完成', color: 'text-success' },
};

function getBucket(task: Task, today: string, weekEnd: string): Bucket {
  if (getEffectiveStatus(task) === '已完成') return 'done';
  const dueDate = getEffectiveDueDate(task);
  if (dueDate && dueDate < today) return 'overdue';
  if (dueDate && dueDate === today) return 'today';
  if (dueDate && dueDate <= weekEnd) return 'week';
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

function countOpenLeaves(tasks: Task[]): number {
  return flattenTaskLeaves(tasks).filter((leaf) => getEffectiveStatus(leaf) !== '已完成').length;
}

interface TaskSectionGroup {
  id: string;
  label: string;
  color: string;
  tasks: Task[];
  isDoneSection?: boolean;
}

export default function Tasks({ tasksApi, projectsApi, programsApi }: TasksProps) {
  const { tasks, addTask, updateTask, postponeTask, addSubTask, deleteTask, syncMemoTasks } = tasksApi;
  const programs = programsApi.programs;

  const [activeTab, setActiveTab] = useState<TaskPageTab>('全部');
  const [horizonFilter, setHorizonFilter] = useState<HorizonFilter>('all');
  const [groupMode, setGroupMode] = useState<GroupMode>('time');
  const [filterProjectId, setFilterProjectId] = useState<string>('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [collapsedSections, setCollapsedSections] = useState<Set<string>>(() => new Set(['done']));
  const [selectedTaskId, setSelectedTaskId] = useState<string | null>(null);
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

  const selectableProjects = projectsApi.projects.filter((p) => p.id !== DEFAULT_PROJECT_ID);

  const doneTabLeafCount = countTaskLeaves(getTasksForTab(filteredTasks, '已完成', today));

  // 建立分組區段（依時間／球權 或 依主控專案）
  const sectionGroups: TaskSectionGroup[] = (() => {
    if (groupMode === 'time') {
      const buckets: Record<Bucket, Task[]> = {
        overdue: [],
        today: [],
        week: [],
        actionMe: [],
        waitingOther: [],
        longTerm: [],
        done: [],
      };
      for (const task of visibleTasks) {
        buckets[getBucket(task, today, weekEnd)].push(task);
      }
      return BUCKET_ORDER.filter((b) => buckets[b].length > 0).map((b) => ({
        id: b,
        label: BUCKET_META[b].label,
        color: BUCKET_META[b].color,
        tasks: buckets[b],
        isDoneSection: b === 'done',
      }));
    }

    // 依主控／專案分組（未完成按主控順序分組，已完成集中在最後「已完成」）
    const openTasks = visibleTasks.filter((t) => getEffectiveStatus(t) !== '已完成');
    const doneTasks = visibleTasks.filter((t) => getEffectiveStatus(t) === '已完成');
    const programById = new Map(programs.map((pg) => [pg.id, pg]));
    const projectById = new Map(projectsApi.projects.map((p) => [p.id, p]));
    const byKey = new Map<string, TaskSectionGroup>();

    for (const pg of programs) {
      byKey.set(`prog:${pg.id}`, { id: `prog:${pg.id}`, label: pg.name, color: 'text-accent', tasks: [] });
    }
    const miscGroup: TaskSectionGroup = { id: 'misc', label: '日常行政/雜項', color: 'text-ink-muted', tasks: [] };

    for (const task of openTasks) {
      const directProgId = extractProgramIdFromTaskProjectId(task.projectId);
      if (directProgId && programById.has(directProgId)) {
        byKey.get(`prog:${directProgId}`)!.tasks.push(task);
        continue;
      }
      const proj = projectById.get(task.projectId);
      if (proj && proj.id !== DEFAULT_PROJECT_ID) {
        if (proj.programId && programById.has(proj.programId)) {
          byKey.get(`prog:${proj.programId}`)!.tasks.push(task);
        } else {
          const key = `proj:${proj.id}`;
          if (!byKey.has(key)) {
            byKey.set(key, { id: key, label: proj.name, color: 'text-info', tasks: [] });
          }
          byKey.get(key)!.tasks.push(task);
        }
        continue;
      }
      miscGroup.tasks.push(task);
    }

    const result = Array.from(byKey.values()).filter((g) => g.tasks.length > 0);
    if (miscGroup.tasks.length > 0) result.push(miscGroup);
    if (doneTasks.length > 0) {
      result.push({ id: 'done', label: '已完成', color: 'text-success', tasks: doneTasks, isDoneSection: true });
    }
    return result;
  })();

  const selectedSourceTask = selectedTaskId ? (tasks.find((t) => t.id === selectedTaskId) ?? null) : null;

  function toggleSection(id: string) {
    setCollapsedSections((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function isSectionCollapsed(group: TaskSectionGroup): boolean {
    if (trimmedQuery) return false;
    if (group.isDoneSection && activeTab === '已完成') return false;
    return collapsedSections.has(group.id);
  }

  return (
    <div>
      {/* 頂部標題與工具列 */}
      <div className="mb-4 flex items-center justify-between gap-3 flex-wrap">
        <div className="flex items-baseline gap-2.5">
          <h1 className="text-2xl font-semibold">待辦事項</h1>
          <span className="text-xs text-ink-faint tabular-nums">
            {countOpenLeaves(filteredTasks)} 項未完成
          </span>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          <div className="flex items-center gap-1.5 rounded-lg border border-edge bg-surface px-2.5 py-1.5">
            <Search size={13} className="text-ink-faint shrink-0" aria-hidden="true" />
            <input
              aria-label="篩選待辦關鍵字"
              className="w-52 bg-transparent text-xs text-ink placeholder:text-ink-faint outline-none"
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

          <select
            aria-label="依專案篩選任務"
            value={filterProjectId}
            onChange={(e) => setFilterProjectId(e.target.value)}
            className="bg-surface border border-edge rounded-lg px-2.5 py-1.5 text-xs text-ink outline-none max-w-[11rem]"
          >
            <option value="ALL">全部專案／主控</option>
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

      {/* 頁籤＋右側檢視／週期切換 */}
      <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-b border-edge pb-3">
        <div className="flex flex-wrap gap-1.5" role="tablist" aria-label="任務篩選">
          {TABS.map((tab) => {
            const active = activeTab === tab;
            const tabTasks = getTasksForTab(filteredTasks, tab, today);
            // 「全部」頁籤計數顯示未完成項數，與預設收合「已完成」的畫面一致
            const badgeCount = tab === '全部' ? countOpenLeaves(tabTasks) : countTaskLeaves(tabTasks);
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
                  ? 'bg-accent/20 text-accent font-medium'
                  : 'text-ink-muted hover:bg-surface hover:text-ink'}`}
              >
                {tab}
                <span className="ml-1.5 text-xs text-ink-faint tabular-nums">{badgeCount}</span>
              </button>
            );
          })}
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <div className="inline-flex items-center rounded-lg border border-edge bg-surface p-0.5 text-xs" role="group" aria-label="分組檢視">
            {(
              [
                ['time', '依時間'],
                ['program', '依主控'],
              ] as const
            ).map(([mode, label]) => (
              <button
                key={mode}
                type="button"
                onClick={() => setGroupMode(mode)}
                className={`rounded-md px-2.5 py-1 transition-colors ${
                  groupMode === mode
                    ? 'bg-panel text-ink font-medium shadow-xs'
                    : 'text-ink-muted hover:text-ink'
                }`}
              >
                {label}
              </button>
            ))}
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
      </div>

      {visibleTasks.length === 0 && <p className="mt-4 text-sm text-ink-faint">目前沒有符合此篩選條件的任務。</p>}

      {/* 精簡對齊清單區塊 */}
      <div id="task-tab-panel" role="tabpanel" aria-labelledby={`task-tab-${activeTab}`} className="mt-4 space-y-5">
        {sectionGroups.map((group) => {
          const collapsed = isSectionCollapsed(group);
          const count = group.isDoneSection ? countTaskLeaves(group.tasks) : countOpenLeaves(group.tasks);
          const inOpenParentDoneCount =
            group.isDoneSection && activeTab === '全部' ? Math.max(0, doneTabLeafCount - count) : 0;
          return (
            <section key={group.id}>
              <button
                type="button"
                onClick={() => toggleSection(group.id)}
                aria-expanded={!collapsed}
                className="mb-2 flex w-full items-center gap-2 text-left group"
              >
                {collapsed ? (
                  <ChevronRight size={14} className="text-ink-muted group-hover:text-ink shrink-0" />
                ) : (
                  <ChevronDown size={14} className="text-ink-muted group-hover:text-ink shrink-0" />
                )}
                <span className={`text-xs font-semibold ${group.color}`}>{group.label}</span>
                <span className="text-xs text-ink-faint tabular-nums">
                  {count} 項{inOpenParentDoneCount > 0 ? `（另有 ${inOpenParentDoneCount} 子項在未結任務內）` : ''}
                </span>
                <div className="h-px flex-1 bg-surface" />
              </button>

              {!collapsed && (
                <div className="rounded-xl border border-edge bg-panel/60 overflow-x-auto">
                  <div className="min-w-[44rem]">
                    <TaskListHeader />
                    <div className="divide-y divide-edge/50">
                      {group.tasks.map((task) => {
                        const sourceTask = tasks.find((t) => t.id === task.id);
                        const subTaskSummary = sourceTask?.subTasks?.length
                          ? {
                              total: sourceTask.subTasks.length,
                              done: sourceTask.subTasks.filter((s) => getEffectiveStatus(s) === '已完成').length,
                              visible: task.subTasks?.length ?? 0,
                            }
                          : undefined;
                        const scopeLabel = resolveTaskScopeLabel(task.projectId, projectsApi.projects, programs);
                        return (
                          <CompactTaskRow
                            key={task.id}
                            task={task}
                            scopeLabel={scopeLabel}
                            isAssignedScope={task.projectId !== DEFAULT_PROJECT_ID}
                            projects={projectsApi.projects}
                            programs={programs}
                            today={today}
                            selected={selectedTaskId === task.id}
                            subTaskSummary={subTaskSummary}
                            onSelect={(id) => setSelectedTaskId(id)}
                            onPostpone={postponeTask}
                            onChange={(updated) => {
                              const source = tasks.find((t) => t.id === updated.id);
                              updateTask(updated.id, source ? mergeFilteredTaskUpdate(source, updated) : updated);
                            }}
                          />
                        );
                      })}
                    </div>
                  </div>
                </div>
              )}
            </section>
          );
        })}
      </div>

      {/* 右側任務詳情抽屜 */}
      <TaskDetailDrawer
        task={selectedSourceTask}
        projects={projectsApi.projects}
        programs={programs}
        onClose={() => setSelectedTaskId(null)}
        onChange={(updated) => updateTask(updated.id, updated)}
        onPostpone={postponeTask}
        onAddSubTask={addSubTask}
        onDelete={(id) => {
          deleteTask(id);
          if (selectedTaskId === id) setSelectedTaskId(null);
        }}
      />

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
