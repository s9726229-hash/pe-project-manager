import type { Milestone } from '../../types';
import { flattenLeaves, getMilestoneDateRange, isGroupMilestone, isMilestoneDone } from '../../services/milestoneUtils';
import { localTodayIso, parseIsoDateParts } from '../../services/dateUtils';

interface GanttViewProps {
  milestones: Milestone[];
}

function parseIsoUtcMs(iso: string): number | null {
  const parts = parseIsoDateParts(iso);
  if (!parts) return null;
  return Date.UTC(parts.year, parts.month - 1, parts.day);
}

function formatUtcShortDate(ms: number): string {
  const d = new Date(ms);
  const month = String(d.getUTCMonth() + 1).padStart(2, '0');
  const day = String(d.getUTCDate()).padStart(2, '0');
  return `${month}/${day}`;
}

interface Row {
  id: string;
  label: string;
  depth: number;
  start?: string;
  end?: string;
  done: boolean;
  isGroup: boolean;
}

function buildRows(milestones: Milestone[], depth = 0): Row[] {
  const rows: Row[] = [];
  for (const m of milestones) {
    const range = getMilestoneDateRange(m);
    const group = isGroupMilestone(m);
    rows.push({
      id: m.id,
      label: m.name,
      depth,
      start: range.start,
      end: range.end,
      done: isMilestoneDone(m),
      isGroup: group,
    });
    if (group) rows.push(...buildRows(m.subMilestones!, depth + 1));
  }
  return rows;
}

export default function GanttView({ milestones }: GanttViewProps) {
  const leaves = flattenLeaves(milestones);
  const starts = leaves
    .map((l) => (l.plannedStartDate ? parseIsoUtcMs(l.plannedStartDate) : null))
    .filter((ms): ms is number => ms !== null);
  const ends = leaves
    .map((l) => (l.plannedDate ? parseIsoUtcMs(l.plannedDate) : null))
    .filter((ms): ms is number => ms !== null);

  if (starts.length === 0 || ends.length === 0) {
    return <p className="text-ink-faint text-sm">尚無排程資料。</p>;
  }

  const rangeStart = Math.min(...starts);
  const rangeEnd = Math.max(...ends);
  const totalMs = Math.max(rangeEnd - rangeStart, 86_400_000);
  const rows = buildRows(milestones);

  const today = localTodayIso();
  const todayMs = parseIsoUtcMs(today);
  const todayPercent =
    todayMs !== null && todayMs >= rangeStart && todayMs <= rangeEnd
      ? ((todayMs - rangeStart) / totalMs) * 100
      : null;

  const tickRatios = [0, 0.25, 0.5, 0.75, 1];
  const ticks = tickRatios.map((ratio) => ({
    ratio,
    label: formatUtcShortDate(rangeStart + Math.round(totalMs * ratio)),
  }));

  return (
    <div className="space-y-2">
      {/* 圖例 */}
      <div className="flex items-center gap-4 text-[11px] text-ink-faint pb-1 flex-wrap">
        <span className="flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-sm bg-info/70 inline-block" />計畫／進行中</span>
        <span className="flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-sm bg-success/70 inline-block" />已完成</span>
        <span className="flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-sm bg-danger/70 inline-block" />逾期未完成</span>
        {todayPercent !== null && (
          <span className="flex items-center gap-1.5 text-warning">
            <span className="w-2.5 h-0.5 bg-warning inline-block" />今日（{today}）
          </span>
        )}
      </div>

      {/* 日期刻度軸 */}
      <div className="flex items-center gap-2 text-[11px] font-mono text-ink-faint border-b border-edge pb-1.5">
        <span className="w-40 shrink-0">項目</span>
        <div className="flex-1 relative h-4">
          {ticks.map((tick, idx) => (
            <span
              key={idx}
              className="absolute top-0 -translate-x-1/2 first:translate-x-0 last:-translate-x-full"
              style={{ left: `${tick.ratio * 100}%` }}
            >
              {tick.label}
            </span>
          ))}
        </div>
        <span className="w-24 shrink-0 text-right">預計完成</span>
      </div>

      {/* 甘特條列 */}
      <div className="space-y-1">
        {rows.map((row) => {
          const startMs = row.start ? parseIsoUtcMs(row.start) : null;
          const endMs = row.end ? parseIsoUtcMs(row.end) : null;

          if (startMs === null || endMs === null) {
            return (
              <div key={row.id} className="flex items-center gap-2 text-sm" style={{ marginLeft: row.depth * 20 }}>
                <span className={row.depth === 0 ? 'font-medium' : 'text-ink-muted'}>{row.label}</span>
              </div>
            );
          }

          const left = Math.max(0, ((startMs - rangeStart) / totalMs) * 100);
          const width = Math.max(((endMs - startMs) / totalMs) * 100, 1);
          const overdue = !row.done && row.end! < today;
          const barColor = row.done ? 'bg-success/70' : overdue ? 'bg-danger/70' : 'bg-info/70';

          return (
            <div key={row.id} className="flex items-center gap-2">
              <span
                className={`text-xs w-40 shrink-0 truncate ${row.depth === 0 ? 'font-medium text-ink' : 'text-ink-muted pl-4'}`}
                title={row.label}
              >
                {row.label}
              </span>
              <div className="flex-1 relative h-5 bg-panel rounded overflow-hidden">
                <div
                  className={`absolute top-0.5 bottom-0.5 rounded ${barColor} ${row.isGroup ? 'opacity-85' : ''}`}
                  style={{ left: `${left}%`, width: `${Math.min(width, 100 - left)}%` }}
                  title={`${row.label}：${row.start} ~ ${row.end}`}
                />
                {todayPercent !== null && (
                  <div
                    aria-hidden="true"
                    className="absolute top-0 bottom-0 w-px bg-warning pointer-events-none"
                    style={{ left: `${todayPercent}%` }}
                  />
                )}
              </div>
              <span className={`text-xs w-24 shrink-0 text-right font-mono ${overdue ? 'text-danger' : 'text-ink-faint'}`}>
                {row.end}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}
