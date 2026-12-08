import { useMemo, useState } from 'react';
import { ArrowUpRight, ChevronLeft, ChevronRight, EyeOff, Plus } from 'lucide-react';
import type { useTasks } from '../hooks/useTasks';
import type { useProjects } from '../hooks/useProjects';
import type { usePrograms } from '../hooks/usePrograms';
import { DEFAULT_PROJECT_ID } from '../hooks/useProjects';
import type { Project, TaskStatus } from '../types';
import { getDashboardTaskLeaves } from '../services/taskSelectors';
import { flattenLeaves, isMilestoneDone } from '../services/milestoneUtils';
import {
  extractProgramIdFromTaskProjectId,
  formatProjectFullLabel,
  resolveTaskScopeLabel,
  toProgramTaskProjectId,
} from '../services/projectUtils';
import { formatLocalDate, parseIsoDateParts } from '../services/dateUtils';
import type { ViewState } from '../App';

interface CalendarProps {
  tasksApi: ReturnType<typeof useTasks>;
  projectsApi: ReturnType<typeof useProjects>;
  programsApi?: ReturnType<typeof usePrograms>;
  onNavigate: (view: ViewState) => void;
  onOpenProject: (id: string) => void;
}

type KindFilter = 'ALL' | 'TASK' | 'MILESTONE';

interface CalendarEntry {
  id: string;
  kind: 'task' | 'followUp' | 'milestone';
  label: string;
  shortPrefix?: string;
  projectName?: string;
  projectId?: string;
  programId?: string;
  taskId?: string;
  taskStatus?: TaskStatus;
  dueDate?: string;
  done: boolean;
  overdue: boolean;
}

const WEEKDAY_LABELS = ['日', '一', '二', '三', '四', '五', '六'];
const KIND_TABS: Array<{ id: KindFilter; label: string }> = [
  { id: 'ALL', label: '全部' },
  { id: 'TASK', label: '待辦' },
  { id: 'MILESTONE', label: '里程碑' },
];

const TASK_STATUS_STYLE: Record<TaskStatus, string> = {
  待辦: 'text-ink-muted bg-surface border-edge',
  進行中: 'text-warning bg-warning/10 border-warning/30',
  已完成: 'text-success bg-success/10 border-success/30',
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

function shortProjectPrefix(project: Pick<Project, 'name' | 'notes'>): string {
  const cleaned = project.name.replace(/^M\.2\s+/i, '').trim();
  const base = cleaned.length > 10 ? cleaned.slice(0, 10) : cleaned;
  const note = project.notes?.trim();
  if (note && note.length <= 6 && !base.includes(note)) {
    return `${base}(${note})`;
  }
  return base;
}

export default function Calendar({ tasksApi, projectsApi, programsApi, onNavigate, onOpenProject }: CalendarProps) {
  const { tasks, addTask, setStatus } = tasksApi;
  const { projects } = projectsApi;
  const programs = programsApi?.programs ?? [];

  const now = new Date();
  const todayStr = formatLocalDate(now);
  const [year, setYear] = useState(now.getFullYear());
  const [month, setMonth] = useState(now.getMonth()); // 0-11
  const [selectedDate, setSelectedDate] = useState<string>(todayStr);
  const [kindFilter, setKindFilter] = useState<KindFilter>('ALL');
  const [scopeFilter, setScopeFilter] = useState<string>('ALL');
  const [hideCompleted, setHideCompleted] = useState<boolean>(true);
  const [quickTitle, setQuickTitle] = useState('');

  const projectById = useMemo(() => new Map(projects.map((p) => [p.id, p])), [projects]);
  const realProjects = useMemo(() => projects.filter((p) => p.id !== DEFAULT_PROJECT_ID), [projects]);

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

  // 收集全部待辦（預計完成日 dueDate ＋ 下次追蹤日 followUpDate）與專案里程碑（預計完成日 plannedDate）
  const { entriesByDate, earlierOverdueTaskCount, monthAgenda } = useMemo(() => {
    const map = new Map<string, CalendarEntry[]>();
    const monthPrefix = `${year}-${String(month + 1).padStart(2, '0')}-`;
    const monthStartStr = toDateStr(year, month, 1);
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

      if (!done && t.dueDate && t.dueDate < todayStr && t.dueDate < monthStartStr) {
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
          done,
          overdue: !done && t.dueDate < todayStr,
        });
      }

      if (!done && t.followUpDate && t.followUpDate !== t.dueDate) {
        push(t.followUpDate, {
          id: `task-follow-${t.id}`,
          kind: 'followUp',
          label: t.title,
          shortPrefix: prefix,
          projectName: scopeLabel,
          projectId: t.projectId,
          programId: taskProgramId,
          taskId: t.id,
          taskStatus: t.status ?? '待辦',
          dueDate: t.dueDate,
          done: false,
          overdue: t.followUpDate < todayStr,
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

    // 每日內部排序：逾期未完成 → 待辦/追蹤 → 里程碑 → 已完成
    for (const list of map.values()) {
      list.sort((a, b) => {
        if (a.done !== b.done) return a.done ? 1 : -1;
        if (a.overdue !== b.overdue) return a.overdue ? -1 : 1;
        const order = { task: 0, followUp: 1, milestone: 2 };
        return order[a.kind] - order[b.kind];
      });
    }

    const agenda: Array<{ date: string; entries: CalendarEntry[] }> = [];
    for (const [date, list] of map.entries()) {
      if (date.startsWith(monthPrefix) && list.length > 0) {
        agenda.push({ date, entries: list });
      }
    }
    agenda.sort((a, b) => a.date.localeCompare(b.date));

    return { entriesByDate: map, earlierOverdueTaskCount: earlierOverdueTasks, monthAgenda: agenda };
  }, [tasks, projects, programs, realProjects, projectById, kindFilter, scopeFilter, hideCompleted, todayStr, year, month]);

  function prevMonth() {
    if (month === 0) {
      setYear((y) => y - 1);
      setMonth(11);
    } else setMonth((m) => m - 1);
  }

  function nextMonth() {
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

  function pillStyle(e: CalendarEntry): string {
    if (e.done) return 'text-ink-faint line-through bg-surface/30';
    if (e.overdue) return 'bg-danger/15 text-danger';
    if (e.kind === 'task') return 'bg-info/15 text-info';
    if (e.kind === 'followUp') return 'bg-accent/15 text-accent';
    return 'bg-warning/15 text-warning';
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

  return (
    <div className="flex flex-col h-[calc(100vh-4rem)] min-h-[620px]">
      {/* 頂部標題與控制列（對齊專案／總表／待辦頁） */}
      <div className="mb-3 flex items-center justify-between gap-3 flex-wrap shrink-0">
        <div className="flex items-center gap-3 flex-wrap">
          <h1 className="text-2xl font-semibold">行事曆</h1>
          <div className="flex items-center gap-1 rounded-lg border border-edge bg-panel/60 px-1.5 py-1">
            <button
              type="button"
              onClick={goToday}
              className="text-xs px-2 py-0.5 rounded bg-surface text-ink-muted hover:text-ink transition-colors"
            >
              今天
            </button>
            <button type="button" onClick={prevMonth} aria-label="上個月" className="text-ink-muted hover:text-ink p-1">
              <ChevronLeft size={16} />
            </button>
            <span className="text-sm font-semibold w-28 text-center tabular-nums">
              {year} 年 {month + 1} 月
            </span>
            <button type="button" onClick={nextMonth} aria-label="下個月" className="text-ink-muted hover:text-ink p-1">
              <ChevronRight size={16} />
            </button>
          </div>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <div className="flex items-center gap-1 rounded-lg border border-edge bg-panel/60 p-0.5" role="tablist" aria-label="行事曆類型篩選">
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

      {/* 圖例 ＋ 前期逾期待辦提示 */}
      <div className="flex items-center justify-between gap-3 flex-wrap mb-3 text-xs text-ink-muted shrink-0">
        <div className="flex items-center gap-4 flex-wrap">
          <span className="flex items-center gap-1.5">
            <span className="w-2 h-2 rounded-full bg-info inline-block" /> 待辦預計完成
          </span>
          <span className="flex items-center gap-1.5">
            <span className="w-2 h-2 rounded-full bg-accent inline-block" /> 待辦追蹤日
          </span>
          <span className="flex items-center gap-1.5">
            <span className="w-2 h-2 rounded-full bg-warning inline-block" /> 專案里程碑
          </span>
          <span className="flex items-center gap-1.5">
            <span className="w-2 h-2 rounded-full bg-danger inline-block" /> 已逾期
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

      {/* 左月曆（9 欄，撐滿視窗高度）＋ 右當日詳情與本月總覽（3 欄） */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 flex-1 min-h-0">
        <div className="lg:col-span-9 min-w-0 flex flex-col min-h-0 border border-edge rounded-xl overflow-hidden bg-surface">
          {/* 星期標題列 */}
          <div className="grid grid-cols-7 gap-px bg-surface border-b border-edge shrink-0">
            {WEEKDAY_LABELS.map((w, idx) => (
              <div
                key={w}
                className={`bg-panel text-center text-xs py-2 font-medium ${
                  idx === 0 || idx === 6 ? 'text-ink-faint' : 'text-ink-muted'
                }`}
              >
                {w}
              </div>
            ))}
          </div>

          {/* 滿版均分週列的日期格 */}
          <div
            className="grid grid-cols-7 gap-px bg-surface flex-1 min-h-0"
            style={{ gridTemplateRows: `repeat(${weekCount}, minmax(0, 1fr))` }}
          >
            {cells.map((day, i) => {
              const isWeekend = i % 7 === 0 || i % 7 === 6;
              if (day === null) {
                return <div key={`empty-${i}`} className={isWeekend ? 'bg-panel/30' : 'bg-canvas'} />;
              }

              const dateStr = toDateStr(year, month, day);
              const entries = entriesByDate.get(dateStr) ?? [];
              const isToday = dateStr === todayStr;
              const isSelected = dateStr === selectedDate;
              const visibleEntries = entries.slice(0, 5);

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
                      ? 'bg-accent/5 ring-1 ring-inset ring-accent'
                      : isWeekend
                        ? 'bg-panel/30 hover:bg-panel/55'
                        : 'bg-canvas hover:bg-panel/40'
                  }`}
                >
                  <div className="flex items-center justify-between mb-1 shrink-0">
                    <span
                      className={`text-xs inline-flex items-center justify-center ${
                        isToday
                          ? 'bg-accent text-canvas font-bold w-5 h-5 rounded-full'
                          : isSelected
                            ? 'text-accent font-semibold px-1'
                            : 'text-ink-faint px-1'
                      }`}
                    >
                      {day}
                    </span>
                    {entries.length > 0 && (
                      <span className="text-[10px] font-mono text-ink-faint/70 tabular-nums">{entries.length}</span>
                    )}
                  </div>

                  <div className="space-y-0.5 min-h-0 overflow-hidden">
                    {visibleEntries.map((e) => {
                      const pillText =
                        e.kind === 'followUp'
                          ? `追蹤:${e.label}`
                          : e.shortPrefix
                            ? `${e.shortPrefix}·${e.label}`
                            : e.label;
                      return (
                        <div
                          key={e.id}
                          className={`w-full text-[11px] leading-tight px-1.5 py-0.5 rounded truncate ${pillStyle(e)}`}
                          title={e.projectName ? `${e.projectName}：${e.label}` : e.label}
                        >
                          {pillText}
                        </div>
                      );
                    })}
                    {entries.length > 5 && (
                      <div className="text-[10px] text-accent px-1 font-medium">
                        +{entries.length - 5} 更多
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* 右側滿版面板：上半部當日詳情＋快速新增，下半部本月排程總覽 */}
        <aside className="lg:col-span-3 min-w-0 bg-panel/60 border border-edge rounded-xl p-4 flex flex-col min-h-0 overflow-hidden">
          <div className="flex items-center justify-between gap-2 border-b border-edge pb-2.5 shrink-0">
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <h2 className="text-sm font-semibold text-ink whitespace-nowrap">{formatChineseDate(selectedDate)}</h2>
                {selectedDate === todayStr && (
                  <span className="text-[10px] px-1.5 py-0.5 rounded bg-accent/20 text-accent font-medium whitespace-nowrap shrink-0">今天</span>
                )}
              </div>
              <p className="text-xs text-ink-faint mt-0.5">共 {selectedEntries.length} 項排程</p>
            </div>
          </div>

          <div className="flex-1 min-h-0 overflow-y-auto py-3 space-y-4 pr-0.5">
            {selectedEntries.length === 0 ? (
              <p className="text-xs text-ink-faint py-3 text-center">這一天沒有符合篩選條件的待辦或里程碑。</p>
            ) : (
              <div className="space-y-2">
                {selectedEntries.map((e) => (
                  <div
                    key={e.id}
                    className={`rounded-lg border p-2.5 space-y-1.5 transition-colors ${
                      e.done
                        ? 'border-edge/60 bg-surface/30 opacity-65'
                        : e.overdue
                          ? 'border-danger/30 bg-danger/5'
                          : 'border-edge bg-surface/50'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span
                          className={`text-[10px] px-1.5 py-0.5 rounded font-medium ${
                            e.kind === 'task'
                              ? 'bg-info/15 text-info'
                              : e.kind === 'followUp'
                                ? 'bg-accent/15 text-accent'
                                : 'bg-warning/15 text-warning'
                          }`}
                        >
                          {e.kind === 'task' ? '待辦到期' : e.kind === 'followUp' ? '待辦追蹤' : '里程碑'}
                        </span>
                        {e.overdue && !e.done && (
                          <span className="text-[10px] px-1.5 py-0.5 rounded bg-danger/15 text-danger font-medium">
                            逾期
                          </span>
                        )}
                      </div>

                      {e.kind === 'milestone' && e.projectId ? (
                        <button
                          type="button"
                          onClick={() => onOpenProject(e.projectId!)}
                          className="text-[11px] text-accent hover:underline flex items-center gap-0.5 shrink-0"
                        >
                          開啟專案 <ArrowUpRight size={11} />
                        </button>
                      ) : e.taskId ? (
                        <select
                          aria-label={`${e.label} 狀態`}
                          value={e.taskStatus ?? '待辦'}
                          onChange={(ev) => setStatus(e.taskId!, ev.target.value as TaskStatus)}
                          className={`text-[11px] rounded border px-1.5 py-0.5 outline-none cursor-pointer shrink-0 ${
                            TASK_STATUS_STYLE[e.taskStatus ?? '待辦']
                          }`}
                        >
                          <option value="待辦" className="bg-panel text-ink">待辦</option>
                          <option value="進行中" className="bg-panel text-ink">進行中</option>
                          <option value="已完成" className="bg-panel text-ink">已完成</option>
                        </select>
                      ) : null}
                    </div>

                    <div className={`text-sm font-medium leading-snug break-words ${e.done ? 'line-through text-ink-muted' : 'text-ink'}`}>
                      {e.label}
                    </div>

                    <div className="flex items-center justify-between gap-2 text-[11px] text-ink-faint">
                      <span className="truncate">{e.projectName ?? '日常行政/雜項'}</span>
                      {e.kind === 'followUp' && e.dueDate && (
                        <span className="font-mono shrink-0">到期 {e.dueDate}</span>
                      )}
                      {e.kind !== 'milestone' && (
                        <button
                          type="button"
                          onClick={() => onNavigate('TASKS')}
                          className="text-accent hover:underline shrink-0"
                        >
                          待辦頁 →
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}

            {/* 本月排程總覽（善用右側下半部空間，點日期即可切換檢視） */}
            {monthAgenda.length > 0 && (
              <div className="pt-3 border-t border-edge/70 space-y-1.5">
                <div className="flex items-center justify-between text-[11px] font-semibold text-ink-muted">
                  <span>{month + 1} 月排程一覽</span>
                  <span className="font-mono font-normal text-ink-faint">{monthAgenda.length} 天有事項</span>
                </div>
                <div className="space-y-1">
                  {monthAgenda.map(({ date, entries }) => {
                    const active = date === selectedDate;
                    const hasOverdue = entries.some((e) => e.overdue && !e.done);
                    return (
                      <button
                        key={date}
                        type="button"
                        onClick={() => setSelectedDate(date)}
                        className={`w-full flex items-center gap-2 rounded-md px-2 py-1.5 text-left text-xs transition-colors ${
                          active
                            ? 'bg-accent/15 text-accent ring-1 ring-inset ring-accent/30'
                            : 'hover:bg-surface/70 text-ink-muted'
                        }`}
                      >
                        <span className={`font-mono shrink-0 text-[11px] ${hasOverdue && !active ? 'text-danger' : ''}`}>
                          {date.slice(5)}
                        </span>
                        <span className="truncate flex-1 text-[11px] text-ink-subtle">
                          {entries[0].label}
                        </span>
                        <span className="text-[10px] font-mono text-ink-faint shrink-0">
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
          <div className="pt-2.5 border-t border-edge shrink-0">
            <div className="flex items-center gap-2 rounded-lg border border-edge bg-surface px-2.5 py-1.5">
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
    </div>
  );
}
