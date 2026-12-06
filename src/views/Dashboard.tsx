import { useState } from 'react';
import { AlertTriangle, Check, Flame, Play } from 'lucide-react';
import type { useProjects } from '../hooks/useProjects';
import type { usePrograms } from '../hooks/usePrograms';
import type { useTasks } from '../hooks/useTasks';
import { DEFAULT_PROJECT_ID } from '../hooks/useProjects';
import type { Project, Task } from '../types';
import { flattenLeaves, isProjectAtRisk } from '../services/milestoneUtils';
import { addCalendarDaysIso, localTodayIso, parseIsoDateParts, startOfWeekIso } from '../services/dateUtils';
import { getTaskOverdueDays } from '../services/taskUtils';
import {
  getInProgressTaskLeaves,
  getDashboardTaskLeaves,
  getOverdueTaskLeaves,
  getPendingTaskLeaves,
  getTaskProjectName,
  getUpcomingTaskLeaves,
  sortTasksByDueDate,
} from '../services/taskSelectors';

interface DashboardProps {
  tasksApi: ReturnType<typeof useTasks>;
  projectsApi: ReturnType<typeof useProjects>;
  programsApi: ReturnType<typeof usePrograms>;
  onOpenProject: (projectId: string) => void;
  onOpenTasks: () => void;
}

type TaskTabId = 'overdue' | 'todo' | 'inProgress' | 'later';

function formatDateChinese(iso: string): string {
  const parts = parseIsoDateParts(iso);
  if (!parts) return iso;
  const date = new Date(Date.UTC(parts.year, parts.month - 1, parts.day));
  const weekdays = ['日', '一', '二', '三', '四', '五', '六'];
  return `${parts.year} 年 ${parts.month} 月 ${parts.day} 日 星期${weekdays[date.getUTCDay()]}`;
}

function ProjectRiskCard({ project, today, weekEnd, onOpen }: {
  project: Project;
  today: string;
  weekEnd: string;
  onOpen: () => void;
}) {
  const riskMilestones = flattenLeaves(project.milestones)
    .filter((milestone) => milestone.status !== '已完成' && milestone.plannedDate && milestone.plannedDate <= weekEnd)
    .sort((a, b) => (a.plannedDate ?? '').localeCompare(b.plannedDate ?? ''));
  if (riskMilestones.length === 0) return null;

  const overdueCount = riskMilestones.filter((milestone) => milestone.plannedDate! < today).length;
  const nextMilestone = riskMilestones[0];
  return (
    <button type="button" onClick={onOpen} className="w-full rounded-xl border border-edge bg-panel/60 p-3 text-left transition-colors hover:border-accent/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent">
      <div className="flex items-start justify-between gap-3">
        <span className="min-w-0 truncate text-sm font-medium text-ink">{project.name}</span>
        {overdueCount > 0 && <span className="flex shrink-0 items-center gap-1 text-xs text-danger"><AlertTriangle size={12} />{overdueCount} 逾期</span>}
      </div>
      <div className="mt-2 flex items-center justify-between gap-2 text-xs text-ink-faint">
        <span className="truncate">{nextMilestone.name}</span>
        <span className={nextMilestone.plannedDate! < today ? 'shrink-0 text-danger' : 'shrink-0 text-warning'}>{nextMilestone.plannedDate}</span>
      </div>
    </button>
  );
}

function TaskWorkbenchRow({ task, projects, overdue, today, onComplete, onStart }: {
  task: Task;
  projects: Project[];
  overdue?: boolean;
  today: string;
  onComplete: () => void;
  onStart: () => void;
}) {
  const projectName = getTaskProjectName(task, projects);
  const showProjectName = task.projectId !== DEFAULT_PROJECT_ID && projectName !== '日常雜項';
  const overdueDays = getTaskOverdueDays(task, today);
  const showFollowUp = showProjectName && overdueDays > 0 && !!task.followUpDate;
  const showBlocker = showProjectName && !!task.blocker;

  return (
    <div className="flex items-start gap-3 rounded-lg border border-edge bg-panel/60 p-3">
      <button type="button" aria-label={`完成 ${task.title}`} onClick={onComplete} className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full border border-edge text-success transition-colors hover:border-success hover:bg-success/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent">
        <Check size={12} aria-hidden="true" />
      </button>
      <div className="min-w-0 flex-1">
        <div className="flex items-start gap-2 text-xs">
          <span className="min-w-0 flex-1 break-words text-sm text-ink">{task.title}</span>
          <span className={overdue ? 'shrink-0 text-danger' : 'shrink-0 text-ink-faint'}>{task.dueDate ?? '未設定期限'}</span>
          {overdueDays > 0 && <span className="shrink-0 rounded border border-danger/30 bg-danger/10 px-1.5 py-0.5 font-medium text-danger">延遲 {overdueDays} 天</span>}
          {task.urgent && <span aria-label="緊急" className="flex shrink-0 items-center gap-1 text-danger"><Flame size={12} aria-hidden="true" />緊急</span>}
          {task.status !== '進行中' && (
            <button
              type="button"
              aria-label={`開始進行 ${task.title}`}
              title="標記為進行中"
              onClick={onStart}
              className="shrink-0 rounded border border-edge bg-surface/60 p-1 text-ink-faint transition-colors hover:border-info/40 hover:text-info"
            >
              <Play size={10} aria-hidden="true" />
            </button>
          )}
        </div>
        <div className="mt-1 flex flex-wrap gap-x-3 gap-y-1 text-xs text-ink-faint">
          {showProjectName && <span>{projectName}</span>}
          {showFollowUp && task.followUpDate && <span className="shrink-0">追蹤 {task.followUpDate}</span>}
          {showBlocker && <span className="min-w-0 truncate font-medium text-warning">受阻：{task.blocker}</span>}
        </div>
      </div>
    </div>
  );
}

function TaskSection({ title, tasks, projects, overdue, today, showCount = true, onComplete, onStart, empty }: {
  title: string;
  tasks: Task[];
  projects: Project[];
  overdue?: boolean;
  today: string;
  showCount?: boolean;
  onComplete: (id: string) => void;
  onStart: (id: string) => void;
  empty: string;
}) {
  return (
    <section>
      <h3 className="mb-3 text-xs font-semibold uppercase tracking-wider text-ink-muted">{title}{showCount && <span className="ml-2 font-normal normal-case text-ink-faint">{tasks.length} 件</span>}</h3>
      {tasks.length === 0 ? <p className="py-2 text-sm text-ink-faint">{empty}</p> : <div className="space-y-2">{tasks.map((task) => <TaskWorkbenchRow key={task.id} task={task} projects={projects} overdue={overdue} today={today} onComplete={() => onComplete(task.id)} onStart={() => onStart(task.id)} />)}</div>}
    </section>
  );
}

export default function Dashboard({ tasksApi, projectsApi, onOpenProject, onOpenTasks }: DashboardProps) {
  const { tasks, setStatus } = tasksApi;
  const { projects } = projectsApi;
  const [activeTaskTab, setActiveTaskTab] = useState<TaskTabId>('overdue');
  const today = localTodayIso();
  const weekEnd = addCalendarDaysIso(startOfWeekIso(today), 6) ?? today;
  const dashboardTasks = getDashboardTaskLeaves(tasks);
  const overdueTasks = sortTasksByDueDate(getOverdueTaskLeaves(dashboardTasks, today));
  const inProgressTasks = sortTasksByDueDate(getInProgressTaskLeaves(dashboardTasks));
  const todoTasks = sortTasksByDueDate(getUpcomingTaskLeaves(dashboardTasks, today, weekEnd));
  // 本週之後與未設期限的待辦任務一併收在「尚未啟動」，避免無期限任務在 Dashboard 消失。
  const laterTasks = sortTasksByDueDate(getPendingTaskLeaves(dashboardTasks).filter((task) => !task.dueDate || task.dueDate > weekEnd));
  const activeProjects = projects.filter((project) => project.id !== DEFAULT_PROJECT_ID && project.status !== '取消' && project.status !== '已完成');
  const riskProjects = activeProjects.filter((project) => isProjectAtRisk(project, weekEnd));
  const taskTabs: Array<{ id: TaskTabId; label: string; tasks: Task[]; overdue?: boolean; empty: string }> = [
    { id: 'overdue', label: `延遲 ${overdueTasks.length}`, tasks: overdueTasks, overdue: true, empty: '目前沒有延遲任務。' },
    { id: 'todo', label: '待辦', tasks: todoTasks, empty: '今天與本週沒有待辦任務。' },
    { id: 'inProgress', label: '進行中', tasks: inProgressTasks, empty: '目前沒有進行中的任務。' },
    { id: 'later', label: '尚未啟動', tasks: laterTasks, empty: '本週後沒有待啟動的任務。' },
  ];
  const selectedTaskTab = taskTabs.find((tab) => tab.id === activeTaskTab) ?? taskTabs[0];

  return (
    <div className="space-y-6">
      <div className="flex items-end justify-between gap-4"><div><h1 className="text-2xl font-bold tracking-tight text-ink">儀表板</h1><p className="mt-0.5 text-sm text-ink-faint">聚焦今天的任務與專案風險。</p></div><span className="shrink-0 text-xs font-mono tabular-nums text-ink-faint">{formatDateChinese(today)}</span></div>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <button type="button" onClick={() => setActiveTaskTab('overdue')} className="rounded-xl border border-danger/20 bg-danger/5 p-3 text-left transition-colors hover:border-danger/40"><div className="text-xl font-bold text-danger">{overdueTasks.length}</div><div className="mt-1 text-xs text-ink-faint">延遲任務</div></button>
        <button type="button" onClick={() => setActiveTaskTab('inProgress')} className="rounded-xl border border-info/20 bg-info/5 p-3 text-left transition-colors hover:border-info/40"><div className="text-xl font-bold text-info">{inProgressTasks.length}</div><div className="mt-1 text-xs text-ink-faint">進行中工作</div></button>
        <button type="button" onClick={() => setActiveTaskTab('todo')} className="rounded-xl border border-warning/20 bg-warning/5 p-3 text-left transition-colors hover:border-warning/40"><div className="text-xl font-bold text-warning">{todoTasks.length}</div><div className="mt-1 text-xs text-ink-faint">本週待辦</div></button>
        <div className="rounded-xl border border-edge bg-panel/60 p-3"><div className="text-xl font-bold text-ink">{riskProjects.length}</div><div className="mt-1 text-xs text-ink-faint">有風險專案</div></div>
      </div>
      <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-2">
        <div className="min-w-0 space-y-6">
          <h2 className="text-sm font-semibold tracking-wide text-ink">立即處理</h2>
          <div role="tablist" aria-label="任務分類" className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            {taskTabs.map((tab) => <button key={tab.id} id={`dashboard-task-tab-${tab.id}`} type="button" role="tab" aria-selected={tab.id === activeTaskTab} aria-controls="dashboard-task-panel" onClick={() => setActiveTaskTab(tab.id)} className={`rounded-lg border px-3 py-2 text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent ${tab.id === activeTaskTab ? 'border-accent/50 bg-accent/10 text-accent' : 'border-edge bg-panel/60 text-ink-muted hover:border-accent/40 hover:text-ink'}`}>{tab.label}{tab.id !== 'overdue' && <span className="ml-1 text-xs opacity-70">{tab.tasks.length}</span>}</button>)}
          </div>
          <div id="dashboard-task-panel" role="tabpanel" aria-labelledby={`dashboard-task-tab-${selectedTaskTab.id}`} tabIndex={0}>
            <TaskSection title={selectedTaskTab.label} tasks={selectedTaskTab.tasks} projects={projects} overdue={selectedTaskTab.overdue} today={today} showCount={selectedTaskTab.id !== 'overdue'} onComplete={(id) => setStatus(id, '已完成')} onStart={(id) => setStatus(id, '進行中')} empty={selectedTaskTab.empty} />
          </div>
        </div>
        <div className="min-w-0 space-y-6">
          <h2 className="text-sm font-semibold tracking-wide text-ink">專案狀態</h2>
          <section>
            <h3 className="mb-3 text-xs font-semibold uppercase tracking-wider text-ink-muted">專案風險<span className="ml-2 font-normal normal-case text-ink-faint">{riskProjects.length} 個</span></h3>
            {riskProjects.length === 0 ? <p className="py-2 text-sm text-ink-faint">目前沒有本週需要留意的專案風險。</p> : <div className="space-y-2">{riskProjects.map((project) => <ProjectRiskCard key={project.id} project={project} today={today} weekEnd={weekEnd} onOpen={() => onOpenProject(project.id)} />)}</div>}
          </section>
          <button type="button" onClick={onOpenTasks} className="text-sm text-accent transition-colors hover:text-accent/80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent">查看全部任務 →</button>
        </div>
      </div>
    </div>
  );
}
