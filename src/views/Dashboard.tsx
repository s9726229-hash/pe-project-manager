import { useState } from 'react';
import { AlertTriangle, ChevronDown, ChevronUp, Flame, MessageSquareText, Plus } from 'lucide-react';
import type { useProjects } from '../hooks/useProjects';
import type { usePrograms } from '../hooks/usePrograms';
import type { useTasks } from '../hooks/useTasks';
import { DEFAULT_PROJECT_ID } from '../hooks/useProjects';
import type { Program, Project, Task, TaskStatus } from '../types';
import {
  computeProgressPercent,
  flattenLeaves,
  getEffectiveStageSummary,
  getTargetMpDate,
  isMilestoneDone,
  isProjectAtRisk,
} from '../services/milestoneUtils';
import { addCalendarDaysIso, localTodayIso, parseIsoDateParts, startOfWeekIso } from '../services/dateUtils';
import { formatProjectFullLabel, resolveTaskScopeLabel } from '../services/projectUtils';
import { getTaskOverdueDays } from '../services/taskUtils';
import {
  getInProgressTaskLeaves,
  getDashboardTaskLeaves,
  getOverdueTaskLeaves,
  getWaitingOnMeTaskLeaves,
  getWaitingOnOtherTaskLeaves,
  sortTasksByDueDate,
} from '../services/taskSelectors';
import { formatExternalRefBadge } from '../services/workMemoImport';

interface DashboardProps {
  tasksApi: ReturnType<typeof useTasks>;
  projectsApi: ReturnType<typeof useProjects>;
  programsApi: ReturnType<typeof usePrograms>;
  onOpenProject: (projectId: string) => void;
  onOpenProjects?: () => void;
  onOpenTasks: () => void;
}

type TaskTabId = 'overdue' | 'actionMe' | 'inProgress' | 'waitingOther';

const INITIAL_TASK_LIMIT = 8;

const STATUS_STYLE: Record<TaskStatus, string> = {
  待辦: 'text-ink-muted bg-surface border-edge',
  進行中: 'text-warning bg-warning/10 border-warning/30',
  已完成: 'text-success bg-success/10 border-success/30',
};

function formatDateChinese(iso: string): string {
  const parts = parseIsoDateParts(iso);
  if (!parts) return iso;
  const date = new Date(Date.UTC(parts.year, parts.month - 1, parts.day));
  const weekdays = ['日', '一', '二', '三', '四', '五', '六'];
  return `${parts.year} 年 ${parts.month} 月 ${parts.day} 日 星期${weekdays[date.getUTCDay()]}`;
}

function getProjectRiskMetrics(project: Project, today: string, weekEnd: string) {
  const riskMilestones = flattenLeaves(project.milestones)
    .filter((milestone) => !isMilestoneDone(milestone) && milestone.plannedDate && milestone.plannedDate <= weekEnd)
    .sort((a, b) => (a.plannedDate ?? '').localeCompare(b.plannedDate ?? ''));
  const overdueCount = riskMilestones.filter((milestone) => milestone.plannedDate! < today).length;
  return {
    riskMilestones,
    overdueCount,
    nextMilestone: riskMilestones[0],
  };
}

function ProjectRiskCard({ project, programs, today, weekEnd, onOpen }: {
  project: Project;
  programs: Program[];
  today: string;
  weekEnd: string;
  onOpen: () => void;
}) {
  const { overdueCount, nextMilestone } = getProjectRiskMetrics(project, today, weekEnd);
  if (!nextMilestone) return null;

  const displayTitle = formatProjectFullLabel(project, programs);
  const progress = computeProgressPercent(project.milestones);
  const { stage } = getEffectiveStageSummary(project.milestones);
  const targetMp = getTargetMpDate(project.milestones);

  return (
    <button
      type="button"
      onClick={onOpen}
      className="w-full rounded-xl border border-edge bg-panel/60 p-3 text-left transition-colors hover:border-accent/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
    >
      <div className="flex items-start justify-between gap-2">
        <span className="min-w-0 truncate text-sm font-medium text-ink" title={displayTitle}>
          {displayTitle}
        </span>
        {overdueCount > 0 ? (
          <span className="flex shrink-0 items-center gap-1 whitespace-nowrap text-xs text-danger">
            <AlertTriangle size={12} aria-hidden="true" />
            {overdueCount} 逾期
          </span>
        ) : (
          <span className="shrink-0 whitespace-nowrap text-xs text-warning">本週到期</span>
        )}
      </div>

      <div className="mt-1.5 flex items-center justify-between gap-2 text-xs text-ink-faint">
        <span className="truncate">{nextMilestone.name}</span>
        <span className={`shrink-0 font-mono ${nextMilestone.plannedDate! < today ? 'text-danger' : 'text-warning'}`}>
          {nextMilestone.plannedDate}
        </span>
      </div>

      <div className="mt-2.5 flex items-center gap-2 text-[11px] text-ink-faint">
        <div className="h-1 flex-1 rounded-full bg-surface overflow-hidden">
          <div className="h-full rounded-full bg-info transition-all" style={{ width: `${progress}%` }} />
        </div>
        <span className="shrink-0 tabular-nums">
          {stage ? `${stage.name} · ` : ''}{progress}%
        </span>
        {targetMp && (
          <span className="shrink-0 font-mono text-ink-faint">MP {targetMp.slice(5)}</span>
        )}
      </div>
    </button>
  );
}

function TaskWorkbenchRow({ task, projects, programs, overdue, today, onChangeStatus }: {
  task: Task;
  projects: Project[];
  programs: Program[];
  overdue?: boolean;
  today: string;
  onChangeStatus: (status: TaskStatus) => void;
}) {
  const projectName = resolveTaskScopeLabel(task.projectId, projects, programs);
  const showProjectName = task.projectId !== DEFAULT_PROJECT_ID && projectName !== '日常雜項';
  const overdueDays = getTaskOverdueDays(task, today);
  const showFollowUp = showProjectName && overdueDays > 0 && !!task.followUpDate;
  const showBlocker = showProjectName && !!task.blocker;
  const postponeCount = task.postponeHistory?.length ?? 0;
  const noteSummary = task.notes?.trim() ?? '';
  const refBadge = formatExternalRefBadge(task.externalRef);
  const currentStatus: TaskStatus = task.status ?? '待辦';

  return (
    <div className="flex items-start gap-3 rounded-lg border border-edge bg-panel/60 px-3 py-2.5 transition-colors hover:border-edge/90">
      <select
        aria-label={`${task.title} 狀態`}
        value={currentStatus}
        onChange={(e) => onChangeStatus(e.target.value as TaskStatus)}
        className={`mt-0.5 w-[4.75rem] shrink-0 cursor-pointer rounded-md border px-1.5 py-1 text-xs font-medium outline-none focus-visible:ring-2 focus-visible:ring-accent ${STATUS_STYLE[currentStatus]}`}
      >
        <option value="待辦" className="bg-panel text-ink">待辦</option>
        <option value="進行中" className="bg-panel text-ink">進行中</option>
        <option value="已完成" className="bg-panel text-ink">已完成</option>
      </select>

      <div className="min-w-0 flex-1">
        {/* 第一行：完整任務標題 + 緊急標記 */}
        <div className="flex items-start gap-2">
          <span className="min-w-0 flex-1 break-words text-sm leading-snug text-ink">{task.title}</span>
          {task.urgent && (
            <span aria-label="緊急" className="mt-0.5 flex shrink-0 items-center gap-0.5 text-xs text-danger">
              <Flame size={12} aria-hidden="true" />緊急
            </span>
          )}
        </div>

        {/* 第二行：對齊的日期、狀態徽章、歸屬與備註摘要 */}
        <div className="mt-1.5 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-ink-faint">
          {refBadge && (
            <span className="shrink-0 rounded border border-edge/80 bg-surface px-1.5 py-0.5 font-mono text-[11px] text-ink-faint">
              {refBadge}
            </span>
          )}
          <span className={`shrink-0 font-mono ${overdue ? 'text-danger' : 'text-ink-faint'}`}>
            {task.dueDate ?? '未設定期限'}
          </span>
          {overdueDays > 0 && (
            <span className="shrink-0 whitespace-nowrap rounded border border-danger/30 bg-danger/10 px-1.5 py-0.5 text-[11px] font-medium text-danger">
              延遲 {overdueDays} 天
            </span>
          )}
          {task.waitingOn === 'other' && (
            <span className="shrink-0 whitespace-nowrap rounded border border-warning/35 bg-warning/10 px-1.5 py-0.5 text-[11px] text-warning">
              等對方
            </span>
          )}
          {task.horizon === 'long' && (
            <span className="shrink-0 whitespace-nowrap rounded border border-info/35 bg-info/10 px-1.5 py-0.5 text-[11px] text-info">
              長期
            </span>
          )}
          {postponeCount > 0 && (
            <span className="shrink-0 whitespace-nowrap rounded border border-warning/30 bg-warning/10 px-1.5 py-0.5 text-[11px] text-warning">
              順延 {postponeCount} 次
            </span>
          )}
          {showProjectName && (
            <span className="max-w-[14rem] truncate rounded bg-surface px-1.5 py-0.5 text-[11px] text-ink-subtle" title={projectName}>
              {projectName}
            </span>
          )}
          {task.source && (
            <span className="shrink-0 text-[11px] text-ink-faint">來源：{task.source}</span>
          )}
          {showFollowUp && task.followUpDate && (
            <span className="shrink-0">追蹤 {task.followUpDate}</span>
          )}
          {showBlocker && (
            <span className="min-w-0 truncate font-medium text-warning">受阻：{task.blocker}</span>
          )}
          {noteSummary && (
            <span className="flex min-w-0 max-w-full items-center gap-1 text-ink-muted" title={noteSummary}>
              <MessageSquareText size={11} className="shrink-0 text-ink-faint" aria-hidden="true" />
              <span className="truncate">{noteSummary}</span>
            </span>
          )}
        </div>
      </div>
    </div>
  );
}

function TaskSection({ tasks, projects, programs, overdue, today, expanded, onToggleExpand, onChangeStatus, empty }: {
  tasks: Task[];
  projects: Project[];
  programs: Program[];
  overdue?: boolean;
  today: string;
  expanded: boolean;
  onToggleExpand: () => void;
  onChangeStatus: (id: string, status: TaskStatus) => void;
  empty: string;
}) {
  if (tasks.length === 0) {
    return <p className="py-4 text-sm text-ink-faint">{empty}</p>;
  }

  const visibleTasks = expanded ? tasks : tasks.slice(0, INITIAL_TASK_LIMIT);
  const hiddenCount = tasks.length - visibleTasks.length;

  return (
    <section className="space-y-2">
      {visibleTasks.map((task) => (
        <TaskWorkbenchRow
          key={task.id}
          task={task}
          projects={projects}
          programs={programs}
          overdue={overdue}
          today={today}
          onChangeStatus={(status) => onChangeStatus(task.id, status)}
        />
      ))}
      {tasks.length > INITIAL_TASK_LIMIT && (
        <button
          type="button"
          onClick={onToggleExpand}
          className="w-full flex items-center justify-center gap-1.5 rounded-lg border border-edge/70 bg-surface/40 py-2 text-xs text-ink-muted transition-colors hover:bg-surface hover:text-ink"
        >
          {expanded ? (
            <>
              <ChevronUp size={14} aria-hidden="true" /> 收合清單
            </>
          ) : (
            <>
              <ChevronDown size={14} aria-hidden="true" /> 展開其餘 {hiddenCount} 筆
            </>
          )}
        </button>
      )}
    </section>
  );
}

export default function Dashboard({ tasksApi, projectsApi, programsApi, onOpenProject, onOpenProjects, onOpenTasks }: DashboardProps) {
  const { tasks, setStatus, addTask } = tasksApi;
  const { projects } = projectsApi;
  const { programs } = programsApi;
  const [activeTaskTab, setActiveTaskTab] = useState<TaskTabId>('overdue');
  const [expandedList, setExpandedList] = useState(false);
  const [quickTitle, setQuickTitle] = useState('');

  const today = localTodayIso();
  const weekEnd = addCalendarDaysIso(startOfWeekIso(today), 6) ?? today;
  const dashboardTasks = getDashboardTaskLeaves(tasks);
  const sortActionTasks = (list: Task[]) =>
    sortTasksByDueDate(list).sort((a, b) => {
      const dueA = a.dueDate ?? '9999-99-99';
      const dueB = b.dueDate ?? '9999-99-99';
      if (dueA !== dueB) return dueA.localeCompare(dueB);
      const horizonRankA = a.horizon === 'long' ? 1 : 0;
      const horizonRankB = b.horizon === 'long' ? 1 : 0;
      if (horizonRankA !== horizonRankB) return horizonRankA - horizonRankB;
      return (b.urgent ? 1 : 0) - (a.urgent ? 1 : 0);
    });
  const overdueTasks = sortTasksByDueDate(getOverdueTaskLeaves(dashboardTasks, today));
  const actionMeTasks = sortActionTasks(getWaitingOnMeTaskLeaves(dashboardTasks));
  const inProgressTasks = sortTasksByDueDate(getInProgressTaskLeaves(dashboardTasks));
  const waitingOtherTasks = sortActionTasks(getWaitingOnOtherTaskLeaves(dashboardTasks));

  const activeProjects = projects.filter((project) => project.id !== DEFAULT_PROJECT_ID && project.status !== '取消' && project.status !== '已完成');
  const riskProjects = activeProjects
    .filter((project) => isProjectAtRisk(project, weekEnd))
    .sort((a, b) => {
      const ma = getProjectRiskMetrics(a, today, weekEnd);
      const mb = getProjectRiskMetrics(b, today, weekEnd);
      if (mb.overdueCount !== ma.overdueCount) return mb.overdueCount - ma.overdueCount;
      return (ma.nextMilestone?.plannedDate ?? '9999-99-99').localeCompare(mb.nextMilestone?.plannedDate ?? '9999-99-99');
    });

  const taskTabs: Array<{ id: TaskTabId; label: string; tasks: Task[]; overdue?: boolean; empty: string }> = [
    { id: 'overdue', label: `延遲 ${overdueTasks.length}`, tasks: overdueTasks, overdue: true, empty: '目前沒有延遲任務。' },
    { id: 'actionMe', label: '待我處理', tasks: actionMeTasks, empty: '目前沒有待我處理的任務。' },
    { id: 'inProgress', label: '進行中', tasks: inProgressTasks, empty: '目前沒有進行中的任務。' },
    { id: 'waitingOther', label: '等對方', tasks: waitingOtherTasks, empty: '目前沒有等待對方回覆的任務。' },
  ];
  const selectedTaskTab = taskTabs.find((tab) => tab.id === activeTaskTab) ?? taskTabs[0];

  function handleSelectTab(tabId: TaskTabId) {
    setActiveTaskTab(tabId);
    setExpandedList(false);
  }

  function handleQuickAdd() {
    const trimmed = quickTitle.trim();
    if (!trimmed) return;
    addTask({ projectId: DEFAULT_PROJECT_ID, title: trimmed, dueDate: today });
    setQuickTitle('');
  }

  return (
    <div className="space-y-5">
      {/* 標題列 */}
      <div className="flex items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-ink">儀表板</h1>
          <p className="mt-0.5 text-sm text-ink-faint">聚焦今天的任務與專案風險。</p>
        </div>
        <span className="shrink-0 text-xs font-mono tabular-nums text-ink-faint">{formatDateChinese(today)}</span>
      </div>

      {/* 精簡橫向狀態條（省去重複高度，每項皆可互動） */}
      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
        <button
          type="button"
          onClick={() => handleSelectTab('overdue')}
          className={`flex items-center justify-between rounded-xl border px-3.5 py-2.5 text-left transition-colors ${
            activeTaskTab === 'overdue'
              ? 'border-danger/50 bg-danger/10'
              : 'border-danger/20 bg-danger/5 hover:border-danger/40'
          }`}
        >
          <span className="text-xs text-ink-muted">延遲任務</span>
          <span className="text-lg font-bold tabular-nums text-danger">{overdueTasks.length}</span>
        </button>

        <button
          type="button"
          onClick={() => handleSelectTab('inProgress')}
          className={`flex items-center justify-between rounded-xl border px-3.5 py-2.5 text-left transition-colors ${
            activeTaskTab === 'inProgress'
              ? 'border-info/50 bg-info/10'
              : 'border-info/20 bg-info/5 hover:border-info/40'
          }`}
        >
          <span className="text-xs text-ink-muted">進行中工作</span>
          <span className="text-lg font-bold tabular-nums text-info">{inProgressTasks.length}</span>
        </button>

        <button
          type="button"
          onClick={() => onOpenProjects?.()}
          disabled={!onOpenProjects}
          className="flex items-center justify-between rounded-xl border border-edge bg-panel/60 px-3.5 py-2.5 text-left transition-colors hover:border-accent/40 disabled:cursor-default"
        >
          <span className="text-xs text-ink-muted">進行中專案</span>
          <span className="text-lg font-bold tabular-nums text-ink">{activeProjects.length}</span>
        </button>

        <button
          type="button"
          onClick={() => onOpenProjects?.()}
          disabled={!onOpenProjects}
          className={`flex items-center justify-between rounded-xl border px-3.5 py-2.5 text-left transition-colors disabled:cursor-default ${
            riskProjects.length > 0
              ? 'border-warning/25 bg-warning/5 hover:border-warning/45'
              : 'border-edge bg-panel/60 hover:border-accent/40'
          }`}
        >
          <span className="text-xs text-ink-muted">有風險專案</span>
          <span className={`text-lg font-bold tabular-nums ${riskProjects.length > 0 ? 'text-warning' : 'text-success'}`}>
            {riskProjects.length}
          </span>
        </button>
      </div>

      {/* 主內容區：左 7（任務工作台）：右 5（專案風險） */}
      <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-12">
        <div className="min-w-0 space-y-3.5 lg:col-span-7">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-sm font-semibold tracking-wide text-ink">立即處理</h2>
            <button
              type="button"
              onClick={onOpenTasks}
              className="text-xs text-accent transition-colors hover:text-accent/80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
            >
              查看全部任務 →
            </button>
          </div>

          {/* 單行快速記待辦 */}
          <div className="flex items-center gap-2 rounded-lg border border-edge bg-panel/60 px-3 py-1.5">
            <Plus size={14} className="shrink-0 text-ink-faint" aria-hidden="true" />
            <input
              aria-label="快速新增待辦"
              className="flex-1 min-w-0 bg-transparent text-sm text-ink placeholder:text-ink-faint outline-none"
              placeholder="快速記一筆今日待辦，按 Enter 新增..."
              value={quickTitle}
              onChange={(e) => setQuickTitle(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && handleQuickAdd()}
            />
            {quickTitle.trim() && (
              <button
                type="button"
                onClick={handleQuickAdd}
                className="shrink-0 rounded bg-accent px-2.5 py-1 text-xs font-medium text-canvas hover:bg-accent/85"
              >
                新增
              </button>
            )}
          </div>

          {/* 4 分頁切換 */}
          <div role="tablist" aria-label="任務分類" className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            {taskTabs.map((tab) => (
              <button
                key={tab.id}
                id={`dashboard-task-tab-${tab.id}`}
                type="button"
                role="tab"
                aria-selected={tab.id === activeTaskTab}
                aria-controls="dashboard-task-panel"
                onClick={() => handleSelectTab(tab.id)}
                className={`rounded-lg border px-3 py-1.5 text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent ${
                  tab.id === activeTaskTab
                    ? 'border-accent/50 bg-accent/10 text-accent'
                    : 'border-edge bg-panel/60 text-ink-muted hover:border-accent/40 hover:text-ink'
                }`}
              >
                {tab.label}
                {tab.id !== 'overdue' && <span className="ml-1 text-xs opacity-70">{tab.tasks.length}</span>}
              </button>
            ))}
          </div>

          <div id="dashboard-task-panel" role="tabpanel" aria-labelledby={`dashboard-task-tab-${selectedTaskTab.id}`} tabIndex={0}>
            <TaskSection
              tasks={selectedTaskTab.tasks}
              projects={projects}
              programs={programs}
              overdue={selectedTaskTab.overdue}
              today={today}
              expanded={expandedList}
              onToggleExpand={() => setExpandedList((v) => !v)}
              onChangeStatus={(id, status) => setStatus(id, status)}
              empty={selectedTaskTab.empty}
            />
          </div>
        </div>

        <div className="min-w-0 space-y-3.5 lg:col-span-5">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-sm font-semibold tracking-wide text-ink">專案狀態</h2>
            {onOpenProjects && (
              <button
                type="button"
                onClick={onOpenProjects}
                className="text-xs text-accent transition-colors hover:text-accent/80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
              >
                查看全部專案 →
              </button>
            )}
          </div>
          <section>
            {riskProjects.length === 0 ? (
              <p className="py-4 text-sm text-ink-faint">目前沒有本週需要留意的專案風險。</p>
            ) : (
              <div className="space-y-2">
                {riskProjects.map((project) => (
                  <ProjectRiskCard
                    key={project.id}
                    project={project}
                    programs={programs}
                    today={today}
                    weekEnd={weekEnd}
                    onOpen={() => onOpenProject(project.id)}
                  />
                ))}
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
