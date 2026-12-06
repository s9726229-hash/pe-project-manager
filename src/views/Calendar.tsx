import { useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import type { useTasks } from '../hooks/useTasks';
import type { useProjects } from '../hooks/useProjects';
import type { usePrograms } from '../hooks/usePrograms';
import { DEFAULT_PROJECT_ID } from '../hooks/useProjects';
import { getDashboardTaskLeaves } from '../services/taskSelectors';
import { flattenLeaves, isMilestoneDone } from '../services/milestoneUtils';
import { formatProjectFullLabel, resolveTaskScopeLabel } from '../services/projectUtils';
import { formatLocalDate } from '../services/dateUtils';
import type { ViewState } from '../App';

interface CalendarProps {
  tasksApi: ReturnType<typeof useTasks>;
  projectsApi: ReturnType<typeof useProjects>;
  programsApi?: ReturnType<typeof usePrograms>;
  onNavigate: (view: ViewState) => void;
  onOpenProject: (id: string) => void;
}

interface CalendarEntry {
  kind: 'task' | 'milestone';
  label: string;
  projectName?: string;
  projectId?: string;
  done: boolean;
}

function toDateStr(year: number, month: number, day: number): string {
  return `${year}-${String(month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

const WEEKDAY_LABELS = ['日', '一', '二', '三', '四', '五', '六'];

export default function Calendar({ tasksApi, projectsApi, programsApi, onNavigate, onOpenProject }: CalendarProps) {
  const { tasks } = tasksApi;
  const { projects } = projectsApi;
  const programs = programsApi?.programs ?? [];

  const now = new Date();
  const [year, setYear] = useState(now.getFullYear());
  const [month, setMonth] = useState(now.getMonth()); // 0-11
  const [expandedDates, setExpandedDates] = useState<Set<string>>(() => new Set());

  const todayStr = formatLocalDate(now);

  // 收集這個月每一天的項目：Task 用預計完成日（子任務帶父任務名）、Milestone 用預計完成日（葉節點）。
  const entriesByDate = new Map<string, CalendarEntry[]>();

  function push(date: string, entry: CalendarEntry) {
    if (!entriesByDate.has(date)) entriesByDate.set(date, []);
    entriesByDate.get(date)!.push(entry);
  }

  for (const t of getDashboardTaskLeaves(tasks)) {
    if (t.dueDate) {
      const projectName = t.projectId !== DEFAULT_PROJECT_ID
        ? resolveTaskScopeLabel(t.projectId, projects, programs)
        : undefined;
      push(t.dueDate, { kind: 'task', label: t.title, projectName, done: t.status === '已完成' });
    }
  }

  for (const p of projects) {
    if (p.id === DEFAULT_PROJECT_ID) continue;
    if (p.status === '取消') continue;
    const projectLabel = formatProjectFullLabel(p, programs);
    for (const leaf of flattenLeaves(p.milestones)) {
      if (leaf.status === '不適用') continue;
      if (leaf.plannedDate) {
        push(leaf.plannedDate, { kind: 'milestone', label: leaf.name, projectName: projectLabel, projectId: p.id, done: isMilestoneDone(leaf) });
      }
    }
  }

  function handleEntryClick(e: CalendarEntry) {
    if (e.kind === 'task') {
      onNavigate('TASKS');
    } else if (e.projectId) {
      onOpenProject(e.projectId);
    }
  }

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
    setYear(current.getFullYear());
    setMonth(current.getMonth());
  }

  function toggleDateExpand(dateStr: string) {
    setExpandedDates((prev) => {
      const next = new Set(prev);
      if (next.has(dateStr)) next.delete(dateStr);
      else next.add(dateStr);
      return next;
    });
  }

  const firstWeekday = new Date(year, month, 1).getDay();
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const cells: (number | null)[] = [
    ...Array.from({ length: firstWeekday }, () => null),
    ...Array.from({ length: daysInMonth }, (_, i) => i + 1)
  ];
  while (cells.length % 7 !== 0) cells.push(null);

  return (
    <div>
      <div className="flex items-center justify-between mb-4">
        <h1 className="text-2xl font-semibold">行事曆</h1>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={goToday}
            className="text-xs px-2.5 py-1 rounded-lg border border-edge bg-surface text-ink-muted hover:text-ink transition-colors"
          >
            今天
          </button>
          <button onClick={prevMonth} aria-label="上個月" className="text-ink-muted hover:text-ink p-1">
            <ChevronLeft size={20} />
          </button>
          <span className="text-lg font-medium w-32 text-center">
            {year} 年 {month + 1} 月
          </span>
          <button onClick={nextMonth} aria-label="下個月" className="text-ink-muted hover:text-ink p-1">
            <ChevronRight size={20} />
          </button>
        </div>
      </div>

      <div className="flex items-center gap-4 mb-3 text-xs text-ink-muted">
        <span className="flex items-center gap-1">
          <span className="w-2 h-2 rounded-full bg-info inline-block" /> 待辦事項
        </span>
        <span className="flex items-center gap-1">
          <span className="w-2 h-2 rounded-full bg-warning inline-block" /> 專案里程碑
        </span>
      </div>

      <div className="grid grid-cols-7 gap-px bg-surface border border-edge rounded-xl overflow-hidden">
        {WEEKDAY_LABELS.map((w) => (
          <div key={w} className="bg-panel text-center text-xs text-ink-muted py-2">
            {w}
          </div>
        ))}
        {cells.map((day, i) => {
          if (day === null) return <div key={`empty-${i}`} className="bg-canvas min-h-[7rem]" />;
          const dateStr = toDateStr(year, month, day);
          const entries = entriesByDate.get(dateStr) ?? [];
          const isToday = dateStr === todayStr;
          const expanded = expandedDates.has(dateStr);
          const visibleEntries = expanded ? entries : entries.slice(0, 4);
          return (
            <div key={dateStr} className={`bg-canvas min-h-[7rem] p-1.5 ${isToday ? 'ring-1 ring-inset ring-accent' : ''}`}>
              <div className={`text-xs mb-1 ${isToday ? 'text-accent font-semibold' : 'text-ink-faint'}`}>{day}</div>
              <div className="space-y-0.5">
                {visibleEntries.map((e, j) => (
                  <button
                    key={j}
                    onClick={() => handleEntryClick(e)}
                    className={`w-full text-left text-[11px] leading-tight px-1 py-0.5 rounded truncate transition-opacity hover:opacity-75 ${
                      e.done
                        ? 'text-ink-faint line-through'
                        : e.kind === 'task'
                          ? 'bg-info/15 text-info'
                          : 'bg-warning/15 text-warning'
                    }`}
                    title={e.projectName ? `${e.projectName}：${e.label}` : e.label}
                  >
                    {e.label}
                  </button>
                ))}
                {entries.length > 4 && (
                  <button
                    type="button"
                    onClick={() => toggleDateExpand(dateStr)}
                    className="text-[10px] text-accent hover:underline px-1"
                  >
                    {expanded ? '收合' : `+${entries.length - 4} 更多`}
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
