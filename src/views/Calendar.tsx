import { useMemo, useState } from 'react';
import {
  ArrowUpRight,
  CalendarDays,
  CalendarRange,
  ChevronLeft,
  ChevronRight,
  Clock,
  EyeOff,
  Flame,
  Plus,
  SlidersHorizontal,
} from 'lucide-react';
import type { useTasks } from '../hooks/useTasks';
import type { useProjects } from '../hooks/useProjects';
import type { usePrograms } from '../hooks/usePrograms';
import { DEFAULT_PROJECT_ID } from '../hooks/useProjects';
import type { Project, Task, TaskStatus, TaskWaitingOn } from '../types';
import { getDashboardTaskLeaves } from '../services/taskSelectors';
import { flattenLeaves, isMilestoneDone } from '../services/milestoneUtils';
import { findTaskById } from '../services/taskUtils';
import {
  extractProgramIdFromTaskProjectId,
  formatProjectFullLabel,
  resolveTaskScopeLabel,
  toProgramTaskProjectId,
} from '../services/projectUtils';
import { addCalendarDaysIso, formatLocalDate, parseIsoDateParts } from '../services/dateUtils';
import TaskDetailDrawer from '../components/tasks/TaskDetailDrawer';
import type { ViewState } from '../App';

interface CalendarProps {
  tasksApi: ReturnType<typeof useTasks>;
  projectsApi: ReturnType<typeof useProjects>;
  programsApi?: ReturnType<typeof usePrograms>;
  onNavigate: (view: ViewState) => void;
  onOpenProject: (id: string) => void;
}

type KindFilter = 'ALL' | 'TASK' | 'MILESTONE';
type CalendarViewMode = 'month' | 'week';

interface CalendarEntry {
  id: string;
  kind: 'task' | 'milestone';
  label: string;
  shortPrefix?: string;
  projectName?: string;
  projectId?: string;
  programId?: string;
  taskId?: string;
  taskStatus?: TaskStatus;
  dueDate?: string;
  urgent?: boolean;
  waitingOn?: TaskWaitingOn;
  postponeCount?: number;
  done: boolean;
  overdue: boolean;
}

const WEEKDAY_LABELS = ['日', '一', '二', '三', '四', '五', '六'];
const KIND_TABS: Array<{ id: KindFilter; label: string }> = [
  { id: 'ALL', label: '全部' },
  { id: 'TASK', label: '待辦' },
  { id: 'MILESTONE', label: '里程碑' },
];
const STATUS_OPTIONS: TaskStatus[] = ['待辦', '進行中', '已完成'];

const STATUS_PILL_ACTIVE: Record<TaskStatus, string> = {
  待辦: 'bg-info/12 border-info/45 text-info font-medium shadow-sm',
  進行中: 'bg-warning/15 border-warning/45 text-warning font-medium',
  已完成: 'bg-success/15 border-success/45 text-success font-medium',
};

function toDateStr(year: number, month: number, day: number): string {
  return `${year}-${String(month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

function formatChineseDate(iso: string): string {
  const parts = parseIsoDateParts(iso);
  if (!parts) return iso;
  const d = new Date(Date.UTC(parts.year, parts.month - 1, parts.day));
  return `${parts.year} 年 ${parts.month} 月 ${parts.day} 日 星期${WEEKDAY_LABELS[d.getUTCDay()]}`;
}

function getSundayWeekStartIso(iso: string): string {
  const parts = parseIsoDateParts(iso);
  if (!parts) return iso;
  const d = new Date(Date.UTC(parts.year, parts.month - 1, parts.day));
  const weekday = d.getUTCDay();
  return addCalendarDaysIso(iso, -weekday) ?? iso;
}

function getWeekDates(anchorIso: string): string[] {
  const start = getSundayWeekStartIso(anchorIso);
  return Array.from({ length: 7 }, (_, i) => addCalendarDaysIso(start, i) ?? start);
}

function formatWeekRangeLabel(weekDates: string[]): string {
  const first = parseIsoDateParts(weekDates[0]);
  const last = parseIsoDateParts(weekDates[6]);
  if (!first || !last) return '';
  if (first.year === last.year) {
    return `${first.year}/${first.month}/${first.day} – ${last.month}/${last.day}`;
  }
  return `${first.year}/${first.month}/${first.day} – ${last.year}/${last.month}/${last.day}`;
}

function shortProjectPrefix(project: Pick<Project, 'name' | 'notes'>): string {
  const cleaned = project.name.replace(/^M\.2\s+/i, '').trim();
  const base = cleaned.length > 10 ? cleaned.slice(0, 10) : cleaned;
  const note = project.notes?.trim();
  if (note && note.length <= 6 && !base.includes(note)) {
    return `${base}(${note})`;
  }
  return base;
}

function entryDotColor(e: CalendarEntry): string {
  if (e.done) return 'bg-success/65';
  if (e.overdue) return 'bg-danger';
  if (e.kind === 'task') return 'bg-info';
  return 'bg-warning';
}

function entryBorderAccent(e: CalendarEntry): string {
  if (e.done) return 'border-l-edge/70';
  if (e.overdue) return 'border-l-danger';
  if (e.kind === 'task') return 'border-l-info';
  return 'border-l-warning';
}

function monthPillStyle(e: CalendarEntry): string {
  if (e.done) return 'border-l-edge/60 bg-surface/40 text-ink-faint line-through';
  if (e.overdue) return 'border-l-danger bg-danger/10 text-danger';
  if (e.kind === 'task') return 'border-l-info bg-info/10 text-ink';
  return 'border-l-warning bg-warning/10 text-ink';
}

export default function Calendar({ tasksApi, projectsApi, programsApi, onNavigate, onOpenProject }: CalendarProps) {
  const { tasks, addTask, setStatus, postponeTask, updateTask, addSubTask, deleteTask } = tasksApi;
  const { projects } = projectsApi;
  const programs = programsApi?.programs ?? [];

  const now = new Date();
  const todayStr = formatLocalDate(now);
  const [viewMode, setViewMode] = useState<CalendarViewMode>('month');
  const [year, setYear] = useState(now.getFullYear());
  const [month, setMonth] = useState(now.getMonth()); // 0-11
  const [selectedDate, setSelectedDate] = useState<string>(todayStr);
  const [kindFilter, setKindFilter] = useState<KindFilter>('ALL');
  const [scopeFilter, setScopeFilter] = useState<string>('ALL');
  const [hideCompleted, setHideCompleted] = useState<boolean>(true);
  const [quickTitle, setQuickTitle] = useState('');
  const [activeTaskId, setActiveTaskId] = useState<string | null>(null);

  const projectById = useMemo(() => new Map(projects.map((p) => [p.id, p])), [projects]);
  const realProjects = useMemo(() => projects.filter((p) => p.id !== DEFAULT_PROJECT_ID), [projects]);

  const weekDates = useMemo(() => getWeekDates(selectedDate), [selectedDate]);
  const weekDateSet = useMemo(() => new Set(weekDates), [weekDates]);

  const activeTask = useMemo(
    () => (activeTaskId ? findTaskById(tasks, activeTaskId) ?? null : null),
    [tasks, activeTaskId]
  );

  function matchesScope(projectId?: string, programId?: string): boolean {
    if (scopeFilter === 'ALL') return true;
    const filterProgId = extractProgramIdFromTaskProjectId(scopeFilter);
    if (filterProgId) {
      if (projectId === scopeFilter) return true;
      if (programId === filterProgId) return true;
      return false;
    }
    return projectId === scopeFilter;
  }

  // 收集全部待辦（預計完成日 dueDate）與專案里程碑（預計完成日 plannedDate）
  const {
    entriesByDate,
    earlierOverdueTaskCount,
    periodAgenda,
    periodTotalCount,
    periodOverdueCount,
  } = useMemo(() => {
    const map = new Map<string, CalendarEntry[]>();
    const monthPrefix = `${year}-${String(month + 1).padStart(2, '0')}-`;
    const periodStartStr = viewMode === 'month' ? toDateStr(year, month, 1) : weekDates[0];
    let earlierOverdueTasks = 0;

    function push(date: string, entry: CalendarEntry) {
      if (!map.has(date)) map.set(date, []);
      map.get(date)!.push(entry);
    }

    const taskLeaves = getDashboardTaskLeaves(tasks);
    for (const t of taskLeaves) {
      const done = t.status === '已完成';
      const linkedProject = projectById.get(t.projectId);
      const taskProgramId =
        extractProgramIdFromTaskProjectId(t.projectId) ?? linkedProject?.programId;

      if (!matchesScope(t.projectId, taskProgramId)) continue;

      if (!done && t.dueDate && t.dueDate < todayStr && t.dueDate < periodStartStr) {
        earlierOverdueTasks += 1;
      }

      if (kindFilter === 'MILESTONE') continue;
      if (hideCompleted && done) continue;

      const scopeLabel =
        t.projectId !== DEFAULT_PROJECT_ID
          ? resolveTaskScopeLabel(t.projectId, projects, programs)
          : undefined;
      const prefix = linkedProject && linkedProject.id !== DEFAULT_PROJECT_ID
        ? shortProjectPrefix(linkedProject)
        : undefined;

      if (t.dueDate) {
        push(t.dueDate, {
          id: `task-due-${t.id}`,
          kind: 'task',
          label: t.title,
          shortPrefix: prefix,
          projectName: scopeLabel,
          projectId: t.projectId,
          programId: taskProgramId,
          taskId: t.id,
          taskStatus: t.status ?? '待辦',
          dueDate: t.dueDate,
          urgent: t.urgent,
          waitingOn: t.waitingOn,
          postponeCount: t.postponeHistory?.length ?? 0,
          done,
          overdue: !done && t.dueDate < todayStr,
        });
      }
    }

    if (kindFilter !== 'TASK') {
      for (const p of realProjects) {
        if (p.status === '取消') continue;
        if (hideCompleted && p.status === '已完成') continue;
        if (!matchesScope(p.id, p.programId)) continue;

        const projectLabel = formatProjectFullLabel(p, programs);
        const prefix = shortProjectPrefix(p);
        for (const leaf of flattenLeaves(p.milestones)) {
          if (leaf.status === '不適用') continue;
          const done = isMilestoneDone(leaf);
          if (hideCompleted && done) continue;
          if (!leaf.plannedDate) continue;

          push(leaf.plannedDate, {
            id: `ms-${p.id}-${leaf.id}`,
            kind: 'milestone',
            label: leaf.name,
            shortPrefix: prefix,
            projectName: projectLabel,
            projectId: p.id,
            programId: p.programId,
            done,
            overdue: !done && leaf.plannedDate < todayStr,
          });
        }
      }
    }

    // 每日內部排序：逾期未完成 → 待辦 → 里程碑 → 已完成
    for (const list of map.values()) {
      list.sort((a, b) => {
        if (a.done !== b.done) return a.done ? 1 : -1;
        if (a.overdue !== b.overdue) return a.overdue ? -1 : 1;
        const order = { task: 0, milestone: 1 };
        return order[a.kind] - order[b.kind];
      });
    }

    const agenda: Array<{ date: string; entries: CalendarEntry[] }> = [];
    let total = 0;
    let overdue = 0;
    for (const [date, list] of map.entries()) {
      const inPeriod = viewMode === 'month' ? date.startsWith(monthPrefix) : weekDateSet.has(date);
      if (inPeriod && list.length > 0) {
        agenda.push({ date, entries: list });
        total += list.length;
        overdue += list.filter((item) => item.overdue && !item.done).length;
      }
    }
    agenda.sort((a, b) => a.date.localeCompare(b.date));

    return {
      entriesByDate: map,
      earlierOverdueTaskCount: earlierOverdueTasks,
      periodAgenda: agenda,
      periodTotalCount: total,
      periodOverdueCount: overdue,
    };
  }, [
    tasks,
    projects,
    programs,
    realProjects,
    projectById,
    kindFilter,
    scopeFilter,
    hideCompleted,
    todayStr,
    year,
    month,
    viewMode,
    weekDates,
    weekDateSet,
  ]);

  function selectDateAndSyncMonth(iso: string) {
    setSelectedDate(iso);
    const parts = parseIsoDateParts(iso);
    if (parts) {
      setYear(parts.year);
      setMonth(parts.month - 1);
    }
  }

  function switchViewMode(nextMode: CalendarViewMode) {
    if (nextMode === viewMode) return;
    if (nextMode === 'week') {
      const monthPrefix = `${year}-${String(month + 1).padStart(2, '0')}-`;
      if (!selectedDate.startsWith(monthPrefix)) {
        setSelectedDate(toDateStr(year, month, 1));
      }
    } else {
      const parts = parseIsoDateParts(selectedDate);
      if (parts) {
        setYear(parts.year);
        setMonth(parts.month - 1);
      }
    }
    setViewMode(nextMode);
  }

  function prevPeriod() {
    if (viewMode === 'week') {
      const next = addCalendarDaysIso(selectedDate, -7);
      if (next) selectDateAndSyncMonth(next);
      return;
    }
    if (month === 0) {
      setYear((y) => y - 1);
      setMonth(11);
    } else setMonth((m) => m - 1);
  }

  function nextPeriod() {
    if (viewMode === 'week') {
      const next = addCalendarDaysIso(selectedDate, 7);
      if (next) selectDateAndSyncMonth(next);
      return;
    }
    if (month === 11) {
      setYear((y) => y + 1);
      setMonth(0);
    } else setMonth((m) => m + 1);
  }

  function goToday() {
    const current = new Date();
    const iso = formatLocalDate(current);
    setYear(current.getFullYear());
    setMonth(current.getMonth());
    setSelectedDate(iso);
  }

  function handleQuickAddForSelectedDate() {
    const trimmed = quickTitle.trim();
    if (!trimmed) return;
    const targetProjectId = scopeFilter !== 'ALL' ? scopeFilter : DEFAULT_PROJECT_ID;
    addTask({ projectId: targetProjectId, title: trimmed, dueDate: selectedDate });
    setQuickTitle('');
    if (kindFilter === 'MILESTONE') setKindFilter('ALL');
  }

  function computePostponeDate(currentDueDate: string | undefined, days: number): string | null {
    const base = currentDueDate && currentDueDate > todayStr ? currentDueDate : todayStr;
    return addCalendarDaysIso(base, days);
  }

  function handleQuickPostpone(entry: CalendarEntry, days: number) {
    if (!entry.taskId || typeof postponeTask !== 'function') return;
    const nextDate = computePostponeDate(entry.dueDate, days);
    if (nextDate) {
      postponeTask(entry.taskId, nextDate);
    }
  }

  function handleDrawerChange(updated: Task) {
    if (typeof updateTask !== 'function') return;
    const { id, ...patch } = updated;
    updateTask(id, patch);
  }

  const firstWeekday = new Date(year, month, 1).getDay();
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const cells: (number | null)[] = [
    ...Array.from({ length: firstWeekday }, () => null),
    ...Array.from({ length: daysInMonth }, (_, i) => i + 1),
  ];
  while (cells.length % 7 !== 0) cells.push(null);
  const weekCount = cells.length / 7;

  const selectedEntries = entriesByDate.get(selectedDate) ?? [];
  const selectedTaskCount = selectedEntries.filter((e) => e.kind === 'task').length;
  const selectedMilestoneCount = selectedEntries.filter((e) => e.kind === 'milestone').length;

  return (
    <div className="flex flex-col h-[calc(100vh-4rem)] min-h-[620px]">
      {/* 頂部標題與控制列 */}
      <div className="mb-3 flex items-center justify-between gap-3 flex-wrap shrink-0">
        <div className="flex items-center gap-2.5 flex-wrap">
          <h1 className="text-2xl font-semibold">行事曆</h1>

          {/* 日期導覽 */}
          <div className="flex items-center gap-1 rounded-lg border border-edge bg-panel/70 px-1.5 py-1">
            <button
              type="button"
              onClick={goToday}
              className="text-xs px-2 py-0.5 rounded bg-surface text-ink-muted hover:text-ink transition-colors"
            >
              今天
            </button>
            <button
              type="button"
              onClick={prevPeriod}
              aria-label={viewMode === 'month' ? '上個月' : '上一週'}
              className="text-ink-muted hover:text-ink p-1"
            >
              <ChevronLeft size={16} />
            </button>
            <span className="text-sm font-semibold min-w-[7.5rem] px-1 text-center tabular-nums">
              {viewMode === 'month' ? `${year} 年 ${month + 1} 月` : formatWeekRangeLabel(weekDates)}
            </span>
            <button
              type="button"
              onClick={nextPeriod}
              aria-label={viewMode === 'month' ? '下個月' : '下一週'}
              className="text-ink-muted hover:text-ink p-1"
            >
              <ChevronRight size={16} />
            </button>
          </div>

          {/* 月／週視圖切換 */}
          <div
            className="flex items-center gap-0.5 rounded-lg border border-edge bg-panel/70 p-0.5"
            role="tablist"
            aria-label="行事曆檢視模式"
          >
            <button
              type="button"
              role="tab"
              aria-selected={viewMode === 'month'}
              onClick={() => switchViewMode('month')}
              className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-xs transition-colors ${
                viewMode === 'month'
                  ? 'bg-accent/20 text-accent font-medium'
                  : 'text-ink-muted hover:text-ink'
              }`}
            >
              <CalendarDays size={13} aria-hidden="true" />
              月視圖
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={viewMode === 'week'}
              onClick={() => switchViewMode('week')}
              className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-xs transition-colors ${
                viewMode === 'week'
                  ? 'bg-accent/20 text-accent font-medium'
                  : 'text-ink-muted hover:text-ink'
              }`}
            >
              <CalendarRange size={13} aria-hidden="true" />
              週視圖
            </button>
          </div>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <div
            className="flex items-center gap-1 rounded-lg border border-edge bg-panel/70 p-0.5"
            role="tablist"
            aria-label="行事曆類型篩選"
          >
            {KIND_TABS.map((t) => {
              const active = kindFilter === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setKindFilter(t.id)}
                  className={`rounded-md px-2.5 py-1 text-xs transition-colors ${
                    active ? 'bg-accent/20 text-accent font-medium' : 'text-ink-muted hover:text-ink'
                  }`}
                >
                  {t.label}
                </button>
              );
            })}
          </div>

          <select
            aria-label="依專案或主控篩選行事曆"
            value={scopeFilter}
            onChange={(e) => setScopeFilter(e.target.value)}
            className="bg-surface border border-edge rounded-lg px-2.5 py-1.5 text-xs text-ink outline-none"
          >
            <option value="ALL">全部專案／主控</option>
            <option value={DEFAULT_PROJECT_ID}>日常行政/雜項</option>
            {programs.length > 0 && (
              <optgroup label="主控/Other（含旗下專案）">
                {programs.map((pg) => (
                  <option key={pg.id} value={toProgramTaskProjectId(pg.id)}>
                    主控：{pg.name}
                  </option>
                ))}
              </optgroup>
            )}
            <optgroup label="個別專案">
              {realProjects.map((p) => (
                <option key={p.id} value={p.id}>
                  {formatProjectFullLabel(p, programs)}
                </option>
              ))}
            </optgroup>
          </select>

          <button
            type="button"
            aria-pressed={hideCompleted}
            onClick={() => setHideCompleted((v) => !v)}
            className={`flex items-center gap-1.5 text-xs rounded-lg px-2.5 py-1.5 border transition-colors ${
              hideCompleted
                ? 'bg-accent/15 border-accent/40 text-accent'
                : 'bg-surface border-edge text-ink-muted hover:text-ink'
            }`}
          >
            <EyeOff size={13} aria-hidden="true" /> 隱藏已完成
          </button>
        </div>
      </div>

      {/* 圖例 ＋ 區間統計 ＋ 前期逾期待辦提示 */}
      <div className="flex items-center justify-between gap-3 flex-wrap mb-3 text-xs text-ink-muted shrink-0">
        <div className="flex items-center gap-4 flex-wrap">
          <span className="flex items-center gap-1.5">
            <span className="w-1 h-3 rounded-full bg-info inline-block" aria-hidden="true" />
            <span className="w-1.5 h-1.5 rounded-full bg-info inline-block" aria-hidden="true" />
            待辦預計完成
          </span>
          <span className="flex items-center gap-1.5">
            <span className="w-1 h-3 rounded-full bg-warning inline-block" aria-hidden="true" />
            <span className="w-1.5 h-1.5 rounded-full bg-warning inline-block" aria-hidden="true" />
            專案里程碑
          </span>
          <span className="flex items-center gap-1.5">
            <span className="w-1 h-3 rounded-full bg-danger inline-block" aria-hidden="true" />
            <span className="w-1.5 h-1.5 rounded-full bg-danger inline-block" aria-hidden="true" />
            已逾期
          </span>
          <span className="hidden sm:inline-flex items-center gap-2 pl-2 border-l border-edge text-[11px] text-ink-faint tabular-nums">
            <span>{viewMode === 'month' ? '本月' : '本週'} {periodTotalCount} 項</span>
            {periodOverdueCount > 0 && (
              <span className="text-danger font-medium">逾期 {periodOverdueCount}</span>
            )}
          </span>
        </div>

        {earlierOverdueTaskCount > 0 && (
          <button
            type="button"
            onClick={() => onNavigate('TASKS')}
            className="text-xs text-danger hover:underline flex items-center gap-1"
          >
            尚有 {earlierOverdueTaskCount} 筆更早期的逾期待辦 →
          </button>
        )}
      </div>

      {/* 主體：左行事曆（9 欄，月／週切換）＋ 右抽屜風格當日詳情面板（3 欄） */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 flex-1 min-h-0">
        <div className="lg:col-span-9 min-w-0 flex flex-col min-h-0 border border-edge rounded-xl overflow-hidden bg-edge/60">
          {viewMode === 'month' ? (
            <>
              {/* 月視圖：星期標題列 */}
              <div className="grid grid-cols-7 gap-px bg-edge/60 border-b border-edge shrink-0">
                {WEEKDAY_LABELS.map((w, idx) => {
                  const isWeekend = idx === 0 || idx === 6;
                  return (
                    <div
                      key={w}
                      className={`text-center text-xs py-2 font-medium ${
                        isWeekend ? 'bg-surface/85 text-ink-faint' : 'bg-panel text-ink-subtle'
                      }`}
                    >
                      {w}
                    </div>
                  );
                })}
              </div>

              {/* 月視圖：滿版均分週列的日期格 */}
              <div
                className="grid grid-cols-7 gap-px bg-edge/60 flex-1 min-h-0"
                style={{ gridTemplateRows: `repeat(${weekCount}, minmax(0, 1fr))` }}
              >
                {cells.map((day, i) => {
                  const isWeekend = i % 7 === 0 || i % 7 === 6;
                  if (day === null) {
                    return (
                      <div
                        key={`empty-${i}`}
                        className={isWeekend ? 'bg-surface/40' : 'bg-canvas/70'}
                      />
                    );
                  }

                  const dateStr = toDateStr(year, month, day);
                  const entries = entriesByDate.get(dateStr) ?? [];
                  const isToday = dateStr === todayStr;
                  const isSelected = dateStr === selectedDate;
                  const visibleEntries = entries.slice(0, 4);

                  return (
                    <div
                      key={dateStr}
                      role="button"
                      tabIndex={0}
                      aria-label={`${dateStr}，共 ${entries.length} 項`}
                      onClick={() => setSelectedDate(dateStr)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          setSelectedDate(dateStr);
                        }
                      }}
                      className={`p-1.5 text-left cursor-pointer transition-colors outline-none overflow-hidden flex flex-col ${
                        isSelected
                          ? 'bg-accent/[0.07] ring-2 ring-inset ring-accent/80'
                          : isWeekend
                            ? 'bg-surface/50 hover:bg-surface/80'
                            : 'bg-canvas hover:bg-panel/50'
                      }`}
                    >
                      <div className="flex items-center justify-between mb-1 shrink-0">
                        <span
                          className={`text-xs inline-flex items-center justify-center tabular-nums ${
                            isToday
                              ? 'bg-accent text-canvas font-bold w-5 h-5 rounded-full shadow-sm'
                              : isSelected
                                ? 'text-accent font-semibold px-1'
                                : isWeekend
                                  ? 'text-ink-faint px-1'
                                  : 'text-ink-muted px-1'
                          }`}
                        >
                          {day}
                        </span>
                        {entries.length > 0 && (
                          <span className="text-[10px] font-mono text-ink-faint/80 tabular-nums">
                            {entries.length}
                          </span>
                        )}
                      </div>

                      <div className="space-y-1 min-h-0 overflow-hidden">
                        {visibleEntries.map((e) => {
                          const pillText = e.shortPrefix ? `${e.shortPrefix}·${e.label}` : e.label;
                          return (
                            <div
                              key={e.id}
                              className={`w-full flex items-center gap-1.5 text-[11px] leading-tight px-1.5 py-0.5 rounded-r border-l-[3px] ${monthPillStyle(e)}`}
                              title={e.projectName ? `${e.projectName}：${e.label}` : e.label}
                            >
                              <span
                                className={`w-1.5 h-1.5 rounded-full shrink-0 ${entryDotColor(e)}`}
                                aria-hidden="true"
                              />
                              <span className="truncate">{pillText}</span>
                            </div>
                          );
                        })}
                        {entries.length > 4 && (
                          <div className="text-[10px] text-accent px-1 font-medium">
                            +{entries.length - 4} 更多
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </>
          ) : (
            /* 週視圖：7 欄滿高日程卡片 */
            <div className="grid grid-cols-7 gap-px bg-edge/60 flex-1 min-h-0">
              {weekDates.map((dateStr, idx) => {
                const isWeekend = idx === 0 || idx === 6;
                const isToday = dateStr === todayStr;
                const isSelected = dateStr === selectedDate;
                const entries = entriesByDate.get(dateStr) ?? [];
                const parts = parseIsoDateParts(dateStr);

                return (
                  <div
                    key={dateStr}
                    role="button"
                    tabIndex={0}
                    aria-label={`${dateStr}，共 ${entries.length} 項`}
                    onClick={() => selectDateAndSyncMonth(dateStr)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        selectDateAndSyncMonth(dateStr);
                      }
                    }}
                    className={`flex flex-col min-h-0 outline-none cursor-pointer transition-colors ${
                      isSelected
                        ? 'bg-accent/[0.06] ring-2 ring-inset ring-accent/80'
                        : isWeekend
                          ? 'bg-surface/50 hover:bg-surface/75'
                          : 'bg-canvas hover:bg-panel/40'
                    }`}
                  >
                    {/* 欄頭 */}
                    <div
                      className={`px-2 py-2.5 border-b border-edge/80 text-center shrink-0 ${
                        isWeekend ? 'bg-surface/85' : 'bg-panel/80'
                      }`}
                    >
                      <div className={`text-[11px] font-medium ${isWeekend ? 'text-ink-faint' : 'text-ink-muted'}`}>
                        週{WEEKDAY_LABELS[idx]}
                      </div>
                      <div className="mt-1 flex items-center justify-center gap-1">
                        <span
                          className={`inline-flex items-center justify-center tabular-nums text-sm ${
                            isToday
                              ? 'bg-accent text-canvas font-bold w-6 h-6 rounded-full'
                              : isSelected
                                ? 'text-accent font-semibold'
                                : 'text-ink font-medium'
                          }`}
                        >
                          {parts ? (parts.day === 1 || idx === 0 ? `${parts.month}/${parts.day}` : parts.day) : dateStr.slice(8)}
                        </span>
                      </div>
                      <div className="mt-0.5 text-[10px] font-mono text-ink-faint tabular-nums">
                        {entries.length > 0 ? `${entries.length} 項` : '—'}
                      </div>
                    </div>

                    {/* 當日事件卡片列表 */}
                    <div className="flex-1 min-h-0 overflow-y-auto p-1.5 space-y-1.5">
                      {entries.map((e) => (
                        <div
                          key={e.id}
                          onClick={(ev) => {
                            ev.stopPropagation();
                            selectDateAndSyncMonth(dateStr);
                            if (e.taskId && dateStr === selectedDate) {
                              setActiveTaskId(e.taskId);
                            }
                          }}
                          className={`rounded-lg border border-edge/70 border-l-[3px] p-2 space-y-1 transition-colors ${entryBorderAccent(e)} ${
                            e.done
                              ? 'bg-surface/35 opacity-60'
                              : e.overdue
                                ? 'bg-danger/10 hover:bg-danger/15'
                                : 'bg-panel/90 hover:bg-panel'
                          }`}
                          title={e.projectName ? `${e.projectName}：${e.label}` : e.label}
                        >
                          <div className="flex items-center gap-1 flex-wrap">
                            <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${entryDotColor(e)}`} aria-hidden="true" />
                            <span
                              className={`text-[10px] font-medium ${
                                e.overdue && !e.done
                                  ? 'text-danger'
                                  : e.kind === 'task'
                                    ? 'text-info'
                                    : 'text-warning'
                              }`}
                            >
                              {e.kind === 'task' ? '待辦' : '里程碑'}
                            </span>
                            {e.overdue && !e.done && (
                              <span className="text-[9px] px-1 rounded bg-danger/15 text-danger font-medium">
                                逾期
                              </span>
                            )}
                            {e.urgent && !e.done && (
                              <Flame size={10} className="text-danger shrink-0" aria-label="急件" />
                            )}
                          </div>
                          <div className={`text-xs font-medium leading-snug line-clamp-2 break-words ${e.done ? 'line-through text-ink-muted' : 'text-ink'}`}>
                            {e.label}
                          </div>
                          <div className="text-[10px] text-ink-faint truncate">
                            {e.projectName ?? '日常行政/雜項'}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* 右側抽屜風格面板：當日排程詳情（直接改狀態＋+3天/+1週順延）＋ 本月/本週一覽 ＋ 快速新增 */}
        <aside className="lg:col-span-3 min-w-0 bg-panel border border-edge rounded-xl flex flex-col min-h-0 overflow-hidden shadow-sm">
          {/* 抽屜風格頂部標題列 */}
          <div className="px-4 py-3 border-b border-edge bg-surface/40 shrink-0">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <h2 className="text-sm font-semibold text-ink whitespace-nowrap truncate">
                  {formatChineseDate(selectedDate)}
                </h2>
                {selectedDate === todayStr && (
                  <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-accent/20 text-accent font-medium whitespace-nowrap shrink-0">
                    今天
                  </span>
                )}
              </div>
            </div>
            <div className="flex items-center gap-2 mt-1 text-[11px] text-ink-faint tabular-nums">
              <span>共 {selectedEntries.length} 項排程</span>
              {selectedEntries.length > 0 && (
                <>
                  <span>·</span>
                  <span>待辦 {selectedTaskCount}</span>
                  <span>·</span>
                  <span>里程碑 {selectedMilestoneCount}</span>
                </>
              )}
            </div>
          </div>

          {/* 中間可捲動區：當日排程卡片 ＋ 區間排程一覽 */}
          <div className="flex-1 min-h-0 overflow-y-auto px-3.5 py-3 space-y-4">
            {selectedEntries.length === 0 ? (
              <div className="rounded-xl border border-dashed border-edge/80 bg-surface/30 px-3 py-6 text-center space-y-1">
                <p className="text-xs text-ink-muted">這一天沒有符合條件的待辦或里程碑</p>
                <p className="text-[11px] text-ink-faint">可在下方直接輸入新增該日待辦</p>
              </div>
            ) : (
              <div className="space-y-2.5">
                {selectedEntries.map((e) => {
                  const postpone3Date = e.taskId ? computePostponeDate(e.dueDate, 3) : null;
                  const postpone7Date = e.taskId ? computePostponeDate(e.dueDate, 7) : null;

                  return (
                    <div
                      key={e.id}
                      className={`rounded-xl border border-l-[3px] p-3 space-y-2 transition-colors ${entryBorderAccent(e)} ${
                        e.done
                          ? 'border-edge/60 bg-surface/35 opacity-70'
                          : e.overdue
                            ? 'border-danger/35 bg-danger/[0.06]'
                            : 'border-edge bg-surface/55'
                      }`}
                    >
                      {/* 類型燈與右上操作 */}
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className={`w-2 h-2 rounded-full shrink-0 ${entryDotColor(e)}`} aria-hidden="true" />
                          <span
                            className={`text-[11px] font-medium ${
                              e.overdue && !e.done
                                ? 'text-danger'
                                : e.kind === 'task'
                                  ? 'text-info'
                                  : 'text-warning'
                            }`}
                          >
                            {e.kind === 'task' ? '待辦到期' : '里程碑'}
                          </span>
                          {e.overdue && !e.done && (
                            <span className="text-[10px] px-1.5 py-0.5 rounded bg-danger/15 text-danger font-medium">
                              逾期
                            </span>
                          )}
                          {e.urgent && !e.done && (
                            <span className="inline-flex items-center gap-0.5 text-[10px] px-1.5 py-0.5 rounded bg-danger/15 text-danger font-medium">
                              <Flame size={10} aria-hidden="true" /> 急
                            </span>
                          )}
                          {e.waitingOn === 'other' && !e.done && (
                            <span className="text-[10px] px-1.5 py-0.5 rounded bg-surface border border-edge text-ink-muted">
                              等對方
                            </span>
                          )}
                          {!!e.postponeCount && e.postponeCount > 0 && (
                            <span className="text-[10px] text-ink-faint font-mono">
                              順延{e.postponeCount}
                            </span>
                          )}
                        </div>

                        {e.kind === 'milestone' && e.projectId ? (
                          <button
                            type="button"
                            onClick={() => onOpenProject(e.projectId!)}
                            className="text-[11px] text-accent hover:underline inline-flex items-center gap-0.5 shrink-0"
                          >
                            開啟專案 <ArrowUpRight size={11} />
                          </button>
                        ) : e.taskId ? (
                          <button
                            type="button"
                            onClick={() => setActiveTaskId(e.taskId!)}
                            className="text-[11px] text-ink-muted hover:text-accent inline-flex items-center gap-1 shrink-0 transition-colors"
                            title="開啟任務詳情抽屜"
                          >
                            <SlidersHorizontal size={11} aria-hidden="true" />
                            詳情
                          </button>
                        ) : null}
                      </div>

                      {/* 標題與所屬專案 */}
                      <div>
                        {e.taskId ? (
                          <button
                            type="button"
                            onClick={() => setActiveTaskId(e.taskId!)}
                            className={`text-left text-sm font-medium leading-snug break-words hover:text-accent transition-colors ${
                              e.done ? 'line-through text-ink-muted' : 'text-ink'
                            }`}
                          >
                            {e.label}
                          </button>
                        ) : (
                          <div
                            className={`text-sm font-medium leading-snug break-words ${
                              e.done ? 'line-through text-ink-muted' : 'text-ink'
                            }`}
                          >
                            {e.label}
                          </div>
                        )}
                        <div className="text-[11px] text-ink-faint truncate mt-0.5">
                          {e.projectName ?? '日常行政/雜項'}
                        </div>
                      </div>

                      {/* 待辦專屬：直接切狀態 ＋ 快捷 +3天 / +1週 順延 */}
                      {e.taskId && (
                        <div className="pt-1.5 border-t border-edge/60 space-y-2">
                          <div
                            className="grid grid-cols-3 gap-1"
                            role="group"
                            aria-label={`${e.label} 狀態`}
                          >
                            {STATUS_OPTIONS.map((st) => {
                              const active = (e.taskStatus ?? '待辦') === st;
                              return (
                                <button
                                  key={st}
                                  type="button"
                                  aria-pressed={active}
                                  onClick={() => setStatus(e.taskId!, st)}
                                  className={`rounded-md border px-1.5 py-1 text-[11px] transition-colors ${
                                    active
                                      ? STATUS_PILL_ACTIVE[st]
                                      : 'border-edge/70 bg-canvas/50 text-ink-muted hover:text-ink hover:bg-surface'
                                  }`}
                                >
                                  {st}
                                </button>
                              );
                            })}
                          </div>

                          <div className="flex items-center justify-between gap-2">
                            {!e.done && typeof postponeTask === 'function' ? (
                              <div className="flex items-center gap-1.5">
                                <span className="inline-flex items-center gap-0.5 text-[10px] text-ink-faint">
                                  <Clock size={10} aria-hidden="true" /> 順延
                                </span>
                                <button
                                  type="button"
                                  onClick={() => handleQuickPostpone(e, 3)}
                                  title={postpone3Date ? `順延至 ${postpone3Date}` : '順延 3 天'}
                                  aria-label={`${e.label} 順延 3 天`}
                                  className="rounded-md border border-edge bg-canvas/70 px-1.5 py-0.5 text-[11px] font-mono text-ink-subtle hover:border-accent/45 hover:text-accent transition-colors"
                                >
                                  +3天
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleQuickPostpone(e, 7)}
                                  title={postpone7Date ? `順延至 ${postpone7Date}` : '順延 1 週'}
                                  aria-label={`${e.label} 順延 1 週`}
                                  className="rounded-md border border-edge bg-canvas/70 px-1.5 py-0.5 text-[11px] font-mono text-ink-subtle hover:border-accent/45 hover:text-accent transition-colors"
                                >
                                  +1週
                                </button>
                              </div>
                            ) : (
                              <span />
                            )}
                            <button
                              type="button"
                              onClick={() => onNavigate('TASKS')}
                              className="text-[11px] text-accent hover:underline shrink-0"
                            >
                              待辦頁 →
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}

            {/* 本月／本週排程總覽 */}
            {periodAgenda.length > 0 && (
              <div className="pt-3 border-t border-edge/70 space-y-1.5">
                <div className="flex items-center justify-between text-[11px] font-semibold text-ink-muted">
                  <span>{viewMode === 'month' ? `${month + 1} 月排程一覽` : '本週排程一覽'}</span>
                  <span className="font-mono font-normal text-ink-faint">{periodAgenda.length} 天有事項</span>
                </div>
                <div className="space-y-1">
                  {periodAgenda.map(({ date, entries }) => {
                    const active = date === selectedDate;
                    const hasOverdue = entries.some((e) => e.overdue && !e.done);
                    const hasTask = entries.some((e) => e.kind === 'task' && !e.done);
                    const hasMilestone = entries.some((e) => e.kind === 'milestone' && !e.done);

                    return (
                      <button
                        key={date}
                        type="button"
                        onClick={() => selectDateAndSyncMonth(date)}
                        className={`w-full flex items-center gap-2 rounded-lg px-2 py-1.5 text-left text-xs transition-colors ${
                          active
                            ? 'bg-accent/15 text-accent ring-1 ring-inset ring-accent/35'
                            : 'hover:bg-surface/75 text-ink-muted'
                        }`}
                      >
                        <span className={`font-mono shrink-0 text-[11px] tabular-nums ${hasOverdue && !active ? 'text-danger font-medium' : ''}`}>
                          {date.slice(5)}
                        </span>
                        <span className="flex items-center gap-0.5 shrink-0" aria-hidden="true">
                          {hasOverdue && <span className="w-1.5 h-1.5 rounded-full bg-danger" />}
                          {hasTask && !hasOverdue && <span className="w-1.5 h-1.5 rounded-full bg-info" />}
                          {hasMilestone && <span className="w-1.5 h-1.5 rounded-full bg-warning" />}
                        </span>
                        <span className="truncate flex-1 text-[11px] text-ink-subtle">
                          {entries[0].label}
                        </span>
                        <span className="text-[10px] font-mono text-ink-faint shrink-0 tabular-nums">
                          {entries.length} 項
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>

          {/* 固定於底部的快速新增該日待辦 */}
          <div className="px-3.5 py-2.5 border-t border-edge bg-surface/40 shrink-0">
            <div className="flex items-center gap-2 rounded-lg border border-edge bg-canvas/80 px-2.5 py-1.5 focus-within:border-accent/60 transition-colors">
              <Plus size={14} className="text-ink-faint shrink-0" aria-hidden="true" />
              <input
                aria-label="新增該日待辦"
                className="flex-1 min-w-0 bg-transparent text-xs text-ink placeholder:text-ink-faint outline-none"
                placeholder={`新增 ${selectedDate.slice(5)} 到期待辦，按 Enter...`}
                value={quickTitle}
                onChange={(e) => setQuickTitle(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && handleQuickAddForSelectedDate()}
              />
              {quickTitle.trim() && (
                <button
                  type="button"
                  onClick={handleQuickAddForSelectedDate}
                  className="shrink-0 rounded bg-accent px-2 py-0.5 text-[11px] font-medium text-canvas hover:bg-accent/85"
                >
                  新增
                </button>
              )}
            </div>
          </div>
        </aside>
      </div>

      {/* 任務詳情抽屜：點當日任務標題或「詳情」可直接完整編修 */}
      <TaskDetailDrawer
        task={activeTask}
        projects={projects}
        programs={programs}
        onClose={() => setActiveTaskId(null)}
        onChange={handleDrawerChange}
        onPostpone={(id, newDate) => postponeTask?.(id, newDate)}
        onAddSubTask={(parentId, title, dueDate) => addSubTask?.(parentId, title, dueDate)}
        onDelete={(id) => {
          deleteTask?.(id);
          setActiveTaskId(null);
        }}
      />
    </div>
  );
}
