import { useState } from 'react';
import type { useTasks } from '../hooks/useTasks';
import type { useProjects } from '../hooks/useProjects';
import { DEFAULT_PROJECT_ID } from '../hooks/useProjects';
import type { Task } from '../types';
import { getEffectiveDueDate, getEffectiveStatus } from '../services/taskUtils';
import {
  countTaskLeaves,
  getTasksForTab,
  mergeFilteredTaskUpdate,
  type TaskPageTab,
} from '../services/taskSelectors';
import { addCalendarDaysIso, localTodayIso, startOfWeekIso } from '../services/dateUtils';
import TaskRow from '../components/tasks/TaskRow';
import NewTaskForm from '../components/tasks/NewTaskForm';

interface TasksProps {
  tasksApi: ReturnType<typeof useTasks>;
  projectsApi: ReturnType<typeof useProjects>;
}

type Bucket = 'overdue' | 'today' | 'week' | 'later' | 'none' | 'done';

const TABS: TaskPageTab[] = ['全部', '進行中', '延遲', '本週／之後', '已完成'];
const BUCKET_ORDER: Bucket[] = ['overdue', 'today', 'week', 'later', 'none', 'done'];
const BUCKET_META: Record<Bucket, { label: string; color: string }> = {
  overdue: { label: '延遲', color: 'text-danger' },
  today: { label: '今天', color: 'text-warning' },
  week: { label: '本週', color: 'text-info' },
  later: { label: '之後', color: 'text-ink-muted' },
  none: { label: '未排期限', color: 'text-ink-faint' },
  done: { label: '已完成', color: 'text-success' },
};

function getBucket(task: Task, today: string, weekEnd: string): Bucket {
  if (getEffectiveStatus(task) === '已完成') return 'done';
  const dueDate = getEffectiveDueDate(task);
  if (!dueDate) return 'none';
  if (dueDate < today) return 'overdue';
  if (dueDate === today) return 'today';
  if (dueDate <= weekEnd) return 'week';
  return 'later';
}

export default function Tasks({ tasksApi, projectsApi }: TasksProps) {
  const { tasks, addTask, updateTask, postponeTask, addSubTask, deleteTask } = tasksApi;
  const [activeTab, setActiveTab] = useState<TaskPageTab>('全部');
  const [filterProjectId, setFilterProjectId] = useState<string>('ALL');
  const today = localTodayIso();
  const weekEnd = addCalendarDaysIso(startOfWeekIso(today), 6) ?? today;
  const projectScopedTasks = filterProjectId === 'ALL'
    ? tasks
    : tasks.filter((task) => task.projectId === filterProjectId);
  const visibleTasks = getTasksForTab(projectScopedTasks, activeTab, today)
    .sort((a, b) => (getEffectiveDueDate(a) ?? '9999-99-99').localeCompare(getEffectiveDueDate(b) ?? '9999-99-99'));
  const buckets: Record<Bucket, Task[]> = { overdue: [], today: [], week: [], later: [], none: [], done: [] };
  const selectableProjects = projectsApi.projects.filter((p) => p.id !== DEFAULT_PROJECT_ID);

  for (const task of visibleTasks) {
    buckets[getBucket(task, today, weekEnd)].push(task);
  }

  return (
    <div>
      <div className="mb-4 flex items-center justify-between gap-3 flex-wrap">
        <h1 className="text-2xl font-semibold">待辦事項</h1>
        <label className="flex items-center gap-2 text-xs text-ink-muted">
          專案篩選
          <select
            aria-label="依專案篩選任務"
            value={filterProjectId}
            onChange={(e) => setFilterProjectId(e.target.value)}
            className="bg-surface border border-edge rounded-lg px-2.5 py-1.5 text-xs text-ink outline-none"
          >
            <option value="ALL">全部專案</option>
            <option value={DEFAULT_PROJECT_ID}>日常行政/雜項</option>
            {selectableProjects.map((p) => (
              <option key={p.id} value={p.id}>{p.name}</option>
            ))}
          </select>
        </label>
      </div>

      <NewTaskForm projects={projectsApi.projects} onCreate={addTask} />

      <div className="mt-5 flex flex-wrap gap-2 border-b border-edge pb-3" role="tablist" aria-label="任務篩選">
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
                {countTaskLeaves(getTasksForTab(projectScopedTasks, tab, today))}
              </span>
            </button>
          );
        })}
      </div>

      {visibleTasks.length === 0 && <p className="mt-4 text-sm text-ink-faint">目前沒有符合此篩選條件的任務。</p>}

      <div id="task-tab-panel" role="tabpanel" aria-labelledby={`task-tab-${activeTab}`} className="mt-4 space-y-6">
        {BUCKET_ORDER.filter((bucket) => buckets[bucket].length > 0).map((bucket) => (
          <section key={bucket}>
            <div className="mb-3 flex items-center gap-3">
              <span className={`text-xs font-semibold ${BUCKET_META[bucket].color}`}>{BUCKET_META[bucket].label}</span>
              <span className="text-xs text-ink-faint">{countTaskLeaves(buckets[bucket])} 項</span>
              <div className="h-px flex-1 bg-surface" />
            </div>
            <div className="space-y-2 overflow-x-auto">
              {buckets[bucket].map((task) => {
                const project = projectsApi.projects.find((p) => p.id === task.projectId);
                return (
                  <div key={task.id} className="space-y-1">
                    {filterProjectId === 'ALL' && (
                      <div className="flex items-center gap-2 px-1 text-[11px] text-ink-faint">
                        <span>歸屬：</span>
                        <select
                          aria-label={`調整 ${task.title} 所屬專案`}
                          value={task.projectId}
                          onChange={(e) => updateTask(task.id, { projectId: e.target.value })}
                          className="bg-transparent text-ink-muted hover:text-ink outline-none cursor-pointer"
                        >
                          <option value={DEFAULT_PROJECT_ID} className="bg-panel text-ink">日常行政/雜項</option>
                          {selectableProjects.map((p) => (
                            <option key={p.id} value={p.id} className="bg-panel text-ink">{p.name}</option>
                          ))}
                          {!project && task.projectId !== DEFAULT_PROJECT_ID && (
                            <option value={task.projectId} className="bg-panel text-ink">未歸屬專案</option>
                          )}
                        </select>
                      </div>
                    )}
                    <TaskRow
                      task={task}
                      onChange={(updated) => {
                        const source = tasks.find((t) => t.id === updated.id);
                        updateTask(updated.id, source ? mergeFilteredTaskUpdate(source, updated) : updated);
                      }}
                      onPostpone={postponeTask}
                      onAddSubTask={addSubTask}
                      onDelete={deleteTask}
                    />
                  </div>
                );
              })}
            </div>
          </section>
        ))}
      </div>
    </div>
  );
}
