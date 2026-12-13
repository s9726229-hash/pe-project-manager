import { useState } from 'react';
import { ChevronDown, ChevronUp, Flame, MessageSquareText, Plus } from 'lucide-react';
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
import TaskDetailDrawer from '../components/tasks/TaskDetailDrawer';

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
const ACTIVE_PROJECT_PREVIEW_LIMIT = 6;

const STATUS_STYLE: Record<TaskStatus, string> = {
  待辦: 'text-ink-muted bg-surface/80 border-edge',
  進行中: 'text-warning bg-warning/15 border-warning/40',
  已完成: 'text-success bg-success/15 border-success/40',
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

function findRootTaskByLeafId(tasks: Task[], leafId: string): Task | null {
  for (const t of tasks) {
    if (t.id === leafId) return t;
    if ((t.subTasks ?? []).some((s) => s.id === leafId)) return t;
  }
  return null;
}

function formatCompactMpDate(iso: string, today: string): string {
  // 同年顯示 MM-DD，跨年補上西元後兩碼（如 27/01/15）避免跨年混淆
  if (iso.slice(0, 4) === today.slice(0, 4)) return iso.slice(5);
  return `${iso.slice(2, 4)}/${iso.slice(5).replace('-', '/')}`;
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
      className="w-full rounded-xl border border-warning/35 bg-warning/5 p-3 text-left transition-colors hover:border-warning/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
    >
      <div className="flex items-start justify-between gap-2">
        <span className="min-w-0 truncate text-sm font-medium text-ink" title={displayTitle}>
          {displayTitle}
        </span>
        <span
          className={`shrink-0 whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] font-medium ${
            overdueCount > 0 ? 'bg-danger/15 text-danger' : 'bg-warning/15 text-warning'
          }`}
        >
          {overdueCount > 0 ? `逾期 ${overdueCount} 項` : '本週到期'}
        </span>
      </div>
      <div className="mt-1.5 flex items-center justify-between gap-2 text-xs text-ink-muted">
        <span className="min-w-0 truncate">
          {stage ? `${stage.name} · ` : ''}{nextMilestone.name}
        </span>
        <span className="shrink-0 font-mono text-ink-faint">{nextMilestone.plannedDate}</span>
      </div>
      <div className="mt-2 flex items-center gap-2 text-[11px] text-ink-faint">
        <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-surface">
          <div
            className={`h-full rounded-full ${overdueCount > 0 ? 'bg-danger' : 'bg-warning'}`}
            style={{ width: `${progress > 0 ? Math.max(progress, 5) : 0}%` }}
          />
        </div>
        <span className="font-mono tabular-nums">{progress}%</span>
        {targetMp && <span className="font-mono" title={`預計 MP ${targetMp}`}>MP {formatCompactMpDate(targetMp, today)}</span>}
      </div>
    </button>
  );
}

// 精簡儀表板待辦列：只留「狀態 | 標題（＋受阻/專案） | 到期／延遲」，點擊列開右側詳情抽屜看完整備註與來源
function TaskWorkbenchRow({ task, projects, programs, today, selected, onSelect, onChangeStatus }: {
  task: Task;
  projects: Project[];
  programs: Program[];
  today: string;
  selected: boolean;
  onSelect: () => void;
  onChangeStatus: (status: TaskStatus) => void;
}) {
  const projectName = resolveTaskScopeLabel(task.projectId, projects, programs);
  const showProjectName = task.projectId !== DEFAULT_PROJECT_ID && projectName !== '日常雜項';
  const overdueDays = getTaskOverdueDays(task, today);
  const showBlocker = showProjectName && !!task.blocker?.trim();
  const hasNotes = !!task.notes?.trim();
  const currentStatus: TaskStatus = task.status ?? '待辦';

  return (
    <div
      role="button"
      tabIndex={0}
      onClick={onSelect}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          onSelect();
        }
      }}
      className={`grid grid-cols-[4.75rem_minmax(0,1fr)_auto] items-center gap-2.5 px-3 py-2 cursor-pointer transition-colors ${
        selected ? 'bg-accent/15' : 'hover:bg-surface/50'
      }`}
    >
      {/* Col 1: 狀態快切 */}
      <div onClick={(e) => e.stopPropagation()}>
        <select
          aria-label={`${task.title} 狀態`}
          value={currentStatus}
          onChange={(e) => onChangeStatus(e.target.value as TaskStatus)}
          className={`h-6 w-full cursor-pointer rounded-md border px-1 text-center text-xs font-medium outline-none focus-visible:ring-2 focus-visible:ring-accent ${STATUS_STYLE[currentStatus]}`}
        >
          <option value="待辦" className="bg-panel text-ink">待辦</option>
          <option value="進行中" className="bg-panel text-ink">進行中</option>
          <option value="已完成" className="bg-panel text-ink">已完成</option>
        </select>
      </div>

      {/* Col 2: 標題＋最精簡上下文（專案膠囊 / 受阻原因） */}
      <div className="min-w-0">
        <div className="flex items-center gap-1.5 min-w-0">
          {task.urgent && (
            <Flame size={13} aria-label="緊急" className="shrink-0 text-danger" />
          )}
          <span className="min-w-0 text-sm font-medium leading-snug text-ink line-clamp-2" title={task.title}>
            {task.title}
          </span>
          {hasNotes && (
            <MessageSquareText
              size={11}
              className="shrink-0 text-ink-faint/70"
              aria-hidden="true"
            />
          )}
        </div>
        {(showProjectName || showBlocker) && (
          <div className="mt-0.5 flex items-center gap-2 text-[11px] min-w-0">
            {showProjectName && (
              <span className="truncate max-w-[14rem] text-ink-faint" title={projectName}>
                {projectName}
              </span>
            )}
            {showBlocker && (
              <span className="min-w-0 truncate font-medium text-warning">
                受阻：{task.blocker}
              </span>
            )}
          </div>
        )}
      </div>

      {/* Col 3: 單一日期或延遲標記 */}
      <div className="shrink-0 text-right">
        {overdueDays > 0 ? (
          <span
            title={task.dueDate ? `原定 ${task.dueDate}` : undefined}
            className="inline-block whitespace-nowrap rounded border border-danger/35 bg-danger/10 px-1.5 py-0.5 text-[11px] font-medium text-danger tabular-nums"
          >
            延遲 {overdueDays} 天
          </span>
        ) : task.dueDate ? (
          <span
            title={task.dueDate}
            className="font-mono text-xs text-ink-faint tabular-nums whitespace-nowrap"
          >
            {task.dueDate.slice(5)}
          </span>
        ) : (
          <span className="text-xs text-ink-faint/50">—</span>
        )}
      </div>
    </div>
  );
}

function TaskSection({ tasks, projects, programs, today, selectedLeafId, expanded, onToggleExpand, onSelectTask, onChangeStatus, empty }: {
  tasks: Task[];
  projects: Project[];
  programs: Program[];
  today: string;
  selectedLeafId: string | null;
  expanded: boolean;
  onToggleExpand: () => void;
  onSelectTask: (taskId: string) => void;
  onChangeStatus: (id: string, status: TaskStatus) => void;
  empty: string;
}) {
  if (tasks.length === 0) {
    return (
      <div className="rounded-xl border border-edge/70 bg-panel/40 px-4 py-8 text-center text-sm text-ink-faint">
        {empty}
      </div>
    );
  }

  const visibleTasks = expanded ? tasks : tasks.slice(0, INITIAL_TASK_LIMIT);
  const hiddenCount = tasks.length - visibleTasks.length;

  return (
    <section className="rounded-xl border border-edge bg-panel/50 overflow-hidden">
      <div className="divide-y divide-edge/50">
        {visibleTasks.map((task) => (
          <TaskWorkbenchRow
            key={task.id}
            task={task}
            projects={projects}
            programs={programs}
            today={today}
            selected={selectedLeafId === task.id}
            onSelect={() => onSelectTask(task.id)}
            onChangeStatus={(status) => onChangeStatus(task.id, status)}
          />
        ))}
      </div>
      {tasks.length > INITIAL_TASK_LIMIT && (
        <button
          type="button"
          onClick={onToggleExpand}
          className="w-full flex items-center justify-center gap-1.5 border-t border-edge/60 bg-surface/40 py-2 text-xs text-ink-muted transition-colors hover:bg-surface hover:text-ink"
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
  const { tasks, setStatus, addTask, updateTask, postponeTask, addSubTask, deleteTask } = tasksApi;
  const { projects } = projectsApi;
  const { programs } = programsApi;
  const [activeTaskTab, setActiveTaskTab] = useState<TaskTabId>('overdue');
  const [expandedList, setExpandedList] = useState(false);
  const [quickTitle, setQuickTitle] = useState('');
  const [selectedLeafId, setSelectedLeafId] = useState<string | null>(null);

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

  const activeProjects = projects.filter(
    (project) => project.id !== DEFAULT_PROJECT_ID && project.status !== '取消' && project.status !== '已完成'
  );
  const riskProjects = activeProjects
    .filter((project) => isProjectAtRisk(project, weekEnd))
    .sort((a, b) => {
      const ma = getProjectRiskMetrics(a, today, weekEnd);
      const mb = getProjectRiskMetrics(b, today, weekEnd);
      if (mb.overdueCount !== ma.overdueCount) return mb.overdueCount - ma.overdueCount;
      return (ma.nextMilestone?.plannedDate ?? '9999-99-99').localeCompare(mb.nextMilestone?.plannedDate ?? '9999-99-99');
    });

  const riskProjectIds = new Set(riskProjects.map((p) => p.id));
  const otherActiveProjects = activeProjects
    .filter((p) => !riskProjectIds.has(p.id))
    .sort((a, b) => {
      const mpA = getTargetMpDate(a.milestones) ?? '9999-99-99';
      const mpB = getTargetMpDate(b.milestones) ?? '9999-99-99';
      return mpA.localeCompare(mpB);
    });

  const taskTabs: Array<{ id: TaskTabId; label: string; tasks: Task[]; empty: string }> = [
    { id: 'overdue', label: `延遲 ${overdueTasks.length}`, tasks: overdueTasks, empty: '目前沒有延遲任務。' },
    { id: 'actionMe', label: '待我處理', tasks: actionMeTasks, empty: '目前沒有待我處理的任務。' },
    { id: 'inProgress', label: '進行中', tasks: inProgressTasks, empty: '目前沒有進行中的任務。' },
    { id: 'waitingOther', label: '等對方', tasks: waitingOtherTasks, empty: '目前沒有等待對方回覆的任務。' },
  ];
  const selectedTaskTab = taskTabs.find((tab) => tab.id === activeTaskTab) ?? taskTabs[0];
  const selectedDrawerTask = selectedLeafId ? findRootTaskByLeafId(tasks, selectedLeafId) : null;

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

      {/* 精簡橫向狀態條（省去重複高度，每項皆可互動；0 值採中性色避免雜訊） */}
      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
        <button
          type="button"
          onClick={() => handleSelectTab('overdue')}
          className={`flex items-center justify-between rounded-xl border px-3.5 py-2.5 text-left transition-colors ${
            activeTaskTab === 'overdue'
              ? overdueTasks.length > 0
                ? 'border-danger/50 bg-danger/10'
                : 'border-accent/50 bg-accent/10'
              : overdueTasks.length > 0
                ? 'border-danger/25 bg-danger/5 hover:border-danger/45'
                : 'border-edge bg-panel/60 hover:border-accent/40'
          }`}
        >
          <span className="text-xs text-ink-muted">延遲任務</span>
          <span className={`text-lg font-bold tabular-nums ${overdueTasks.length > 0 ? 'text-danger' : 'text-ink-faint'}`}>
            {overdueTasks.length}
          </span>
        </button>

        <button
          type="button"
          onClick={() => handleSelectTab('inProgress')}
          className={`flex items-center justify-between rounded-xl border px-3.5 py-2.5 text-left transition-colors ${
            activeTaskTab === 'inProgress'
              ? 'border-info/50 bg-info/10'
              : inProgressTasks.length > 0
                ? 'border-info/25 bg-info/5 hover:border-info/45'
                : 'border-edge bg-panel/60 hover:border-accent/40'
          }`}
        >
          <span className="text-xs text-ink-muted">進行中工作</span>
          <span className={`text-lg font-bold tabular-nums ${inProgressTasks.length > 0 ? 'text-info' : 'text-ink-faint'}`}>
            {inProgressTasks.length}
          </span>
        </button>

        <button
          type="button"
          onClick={() => onOpenProjects?.()}
          disabled={!onOpenProjects}
          className="flex items-center justify-between rounded-xl border border-edge bg-panel/60 px-3.5 py-2.5 text-left transition-colors hover:border-accent/40 disabled:cursor-default"
        >
          <span className="text-xs text-ink-muted">進行中專案</span>
          <span className={`text-lg font-bold tabular-nums ${activeProjects.length > 0 ? 'text-ink' : 'text-ink-faint'}`}>
            {activeProjects.length}
          </span>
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
          <span className={`text-lg font-bold tabular-nums ${riskProjects.length > 0 ? 'text-warning' : 'text-ink-faint'}`}>
            {riskProjects.length}
          </span>
        </button>
      </div>

      {/* 主內容區：左 7（精簡任務清單）：右 5（風險專案 ＋ 進行中專案近況，吸頂） */}
      <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-12">
        <div className="min-w-0 space-y-3 lg:col-span-7">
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
          <div className="flex items-center gap-2 rounded-xl border border-edge bg-panel/60 px-3 py-1.5">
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
                className="shrink-0 rounded-md bg-accent px-2.5 py-1 text-xs font-medium text-canvas hover:bg-accent/85"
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
                    ? 'border-accent/50 bg-accent/10 text-accent font-medium'
                    : 'border-edge bg-panel/60 text-ink-muted hover:border-accent/40 hover:text-ink'
                }`}
              >
                {tab.label}
                {tab.id !== 'overdue' && <span className="ml-1 text-xs opacity-70 tabular-nums">{tab.tasks.length}</span>}
              </button>
            ))}
          </div>

          <div id="dashboard-task-panel" role="tabpanel" aria-labelledby={`dashboard-task-tab-${selectedTaskTab.id}`} tabIndex={0}>
            <TaskSection
              tasks={selectedTaskTab.tasks}
              projects={projects}
              programs={programs}
              today={today}
              selectedLeafId={selectedLeafId}
              expanded={expandedList}
              onToggleExpand={() => setExpandedList((v) => !v)}
              onSelectTask={setSelectedLeafId}
              onChangeStatus={(id, status) => setStatus(id, status)}
              empty={selectedTaskTab.empty}
            />
          </div>
        </div>

        {/* 右欄：專案狀態（本週風險 ＋ 進行中專案近況） */}
        <div className="min-w-0 space-y-4 lg:col-span-5 lg:sticky lg:top-4">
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

          {/* 風險專案 */}
          <section className="space-y-2">
            {riskProjects.length === 0 ? (
              <p className="rounded-xl border border-edge/60 bg-panel/40 px-3.5 py-3 text-xs text-ink-faint">
                目前沒有本週需要留意的專案風險。
              </p>
            ) : (
              riskProjects.map((project) => (
                <ProjectRiskCard
                  key={project.id}
                  project={project}
                  programs={programs}
                  today={today}
                  weekEnd={weekEnd}
                  onOpen={() => onOpenProject(project.id)}
                />
              ))
            )}
          </section>

          {/* 進行中專案近況（依預計 MP 排序） */}
          {otherActiveProjects.length > 0 && (
            <section className="space-y-2">
              <div className="flex items-center justify-between text-xs text-ink-faint">
                <span className="font-medium text-ink-muted">進行中專案近況</span>
                <span className="font-mono tabular-nums">{otherActiveProjects.length} 案</span>
              </div>
              <div className="rounded-xl border border-edge bg-panel/50 overflow-hidden divide-y divide-edge/50">
                {otherActiveProjects.slice(0, ACTIVE_PROJECT_PREVIEW_LIMIT).map((project) => {
                  const label = formatProjectFullLabel(project, programs);
                  const progress = computeProgressPercent(project.milestones);
                  const { stage } = getEffectiveStageSummary(project.milestones);
                  const targetMp = getTargetMpDate(project.milestones);
                  return (
                    <button
                      key={project.id}
                      type="button"
                      onClick={() => onOpenProject(project.id)}
                      className="w-full px-3 py-2 text-left hover:bg-surface/50 transition-colors flex items-center justify-between gap-2"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="text-xs font-medium text-ink truncate" title={label}>
                          {label}
                        </div>
                        <div className="text-[11px] text-ink-faint truncate" title={targetMp ? `預計 MP ${targetMp}` : undefined}>
                          {stage?.name ?? '—'}{targetMp ? ` · MP ${formatCompactMpDate(targetMp, today)}` : ''}
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <div className="w-12 h-1.5 bg-surface rounded-full overflow-hidden">
                          <div className="h-full rounded-full bg-info" style={{ width: `${progress > 0 ? Math.max(progress, 8) : 0}%` }} />
                        </div>
                        <span className="font-mono text-[11px] text-ink-muted tabular-nums w-7 text-right">
                          {progress}%
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>
            </section>
          )}
        </div>
      </div>

      {/* 共用任務詳情抽屜：點首頁待辦列即可查看完整備註、來源與順延 */}
      <TaskDetailDrawer
        task={selectedDrawerTask}
        projects={projects}
        programs={programs}
        onClose={() => setSelectedLeafId(null)}
        onChange={(updated) => updateTask?.(updated.id, updated)}
        onPostpone={(id, newDate) => postponeTask?.(id, newDate)}
        onAddSubTask={(parentId, title, dueDate) => addSubTask?.(parentId, title, dueDate)}
        onDelete={(id) => {
          deleteTask?.(id);
          setSelectedLeafId(null);
        }}
      />
    </div>
  );
}
