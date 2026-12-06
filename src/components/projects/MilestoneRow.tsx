import { useState } from 'react';
import { ChevronDown, ChevronRight, Plus, Trash2, X } from 'lucide-react';
import type { Milestone } from '../../types';
import { computeProgressPercent, getMilestoneDateRange, getMilestoneTodayStatus, isGroupMilestone, isMilestoneDone } from '../../services/milestoneUtils';
import { localTodayIso } from '../../services/dateUtils';
import { newId } from '../../services/storage';

interface MilestoneRowProps {
  milestone: Milestone;
  onChange: (milestone: Milestone) => void;
  onStartDateChange: (leafId: string, newValue: string) => void;
  onEndDateChange: (leafId: string, newValue: string) => void;
  onAddSubItem: (parentId: string) => void;
  onDelete: (id: string) => void;
  depth?: number;
}

const TODAY_STYLE: Record<string, string> = {
  overdue: 'text-danger bg-danger/10 border border-danger/30',
  current: 'text-warning bg-warning/10 border border-warning/30',
  upcoming: 'text-ink-faint bg-surface border border-edge',
  done: 'text-success bg-success/10 border border-success/30',
  na: 'text-ink-faint bg-surface/60 border border-edge/60 line-through'
};
const TODAY_LABEL: Record<string, string> = {
  overdue: '逾期', current: '進行中', upcoming: '未開始', done: '已完成', na: '不適用'
};

const PARALLEL_COLORS = [
  'rgb(var(--theme-ink-faint))',
  'rgb(var(--theme-success))',
  'rgb(var(--theme-info))',
  'rgb(var(--theme-warning))',
  'rgb(var(--theme-accent))',
  'rgb(var(--theme-danger))',
];
function parallelColor(order: number) { return PARALLEL_COLORS[order % PARALLEL_COLORS.length] ?? 'rgb(var(--theme-ink-faint))'; }

interface Seg { order: number; items: Milestone[] }
function buildSegments(subs: Milestone[]): Seg[] {
  const segs: Seg[] = [];
  let i = 0;
  while (i < subs.length) {
    const group = [subs[i]];
    while (i + 1 < subs.length && subs[i + 1].groupOrder === subs[i].groupOrder) { i++; group.push(subs[i]); }
    segs.push({ order: subs[i - group.length + 1]?.groupOrder ?? subs[i].groupOrder, items: group });
    i++;
  }
  return segs;
}

function markAllDone(m: Milestone, today: string): Milestone {
  if (isGroupMilestone(m)) return { ...m, subMilestones: m.subMilestones!.map((sub) => markAllDone(sub, today)) };
  return { ...m, status: '已完成', actualDate: m.actualDate ?? today };
}

export default function MilestoneRow({ milestone, onChange, onStartDateChange, onEndDateChange, onAddSubItem, onDelete, depth = 0 }: MilestoneRowProps) {
  const isGroup = isGroupMilestone(milestone);
  // 一進專案就把已經全數完成的群組先收起來，減少要往下滑的雜訊；使用者仍可手動展開。
  const [collapsed, setCollapsed] = useState(() => isGroup && isMilestoneDone(milestone));
  const [confirmDelete, setConfirmDelete] = useState(false);
  const range = getMilestoneDateRange(milestone);
  const todayStatus = getMilestoneTodayStatus(milestone);
  const subList = milestone.subMilestones ?? [];
  const progressPct = isGroup ? computeProgressPercent([milestone]) : 0;

  function updateField(patch: Partial<Milestone>) { onChange({ ...milestone, ...patch }); }

  function handleSubChange(updated: Milestone) {
    onChange({ ...milestone, subMilestones: subList.map((s) => (s.id === updated.id ? updated : s)) });
  }

  // ── Leaf row content (used both standalone depth-0 and inside container body) ──
  function leafContent() {
    return (
      <>
        {/* Checklist */}
        {(milestone.checklistItems ?? []).length > 0 && (
          <div className="ml-10 px-3 pb-1.5 space-y-1">
            {milestone.checklistItems!.map((item) => (
              <div key={item.id} className="flex items-center gap-2 text-xs text-ink-muted">
                <input type="checkbox" checked={item.done}
                  onChange={() => onChange({ ...milestone, checklistItems: milestone.checklistItems!.map((c) => c.id === item.id ? { ...c, done: !c.done } : c) })} />
                <input
                  className={`flex-1 bg-surface/50 rounded px-2 py-1 outline-none ${item.done ? 'line-through text-ink-faint' : ''}`}
                  value={item.label}
                  onChange={(e) => onChange({ ...milestone, checklistItems: milestone.checklistItems!.map((c) => c.id === item.id ? { ...c, label: e.target.value } : c) })}
                  placeholder="checklist 項目"
                />
                <button onClick={() => onChange({ ...milestone, checklistItems: milestone.checklistItems!.filter((c) => c.id !== item.id) })}
                  className="text-ink-faint hover:text-danger"><X size={13} /></button>
              </div>
            ))}
          </div>
        )}
        <button
          onClick={() => onChange({ ...milestone, checklistItems: [...(milestone.checklistItems ?? []), { id: newId(), label: '', done: false }] })}
          className="text-xs text-ink-faint hover:text-accent/80 ml-10 px-3 pb-2 flex items-center gap-1"
        >
          <Plus size={11} /> 新增 checklist 項目
        </button>
      </>
    );
  }

  // ── Group container (depth 0, isGroup) ──
  if (isGroup && depth === 0) {
    const segs = buildSegments(subList);
    const accentColor = parallelColor(milestone.groupOrder);

    return (
      <div className="rounded-lg overflow-hidden border border-edge/60">
        {/* Header */}
        <div className="flex items-center gap-2 px-3 py-2.5 bg-surface group/hdr cursor-pointer select-none"
          onClick={() => setCollapsed((v) => !v)}>
          <button className="text-ink-muted hover:text-ink shrink-0" onClick={(e) => { e.stopPropagation(); setCollapsed((v) => !v); }}>
            {collapsed ? <ChevronRight size={14} /> : <ChevronDown size={14} />}
          </button>
          <div className="w-2 h-2 rounded-full shrink-0" style={{ background: accentColor }} />
          <span className={`text-xs px-2 py-0.5 rounded-full shrink-0 w-14 text-center font-medium ${TODAY_STYLE[todayStatus]}`}>
            {TODAY_LABEL[todayStatus]}
          </span>
          <input
            className="flex-1 min-w-0 font-semibold bg-transparent outline-none text-ink text-sm cursor-text"
            value={milestone.name}
            onClick={(e) => e.stopPropagation()}
            onChange={(e) => updateField({ name: e.target.value })}
          />
          <div className="flex items-center gap-3 shrink-0" onClick={(e) => e.stopPropagation()}>
            <span className="text-xs text-ink-faint">{range.start ?? '—'} ~ {range.end ?? '—'}</span>
            {subList.length > 0 && (
              <div className="flex items-center gap-1.5">
                <div className="w-16 h-1.5 bg-raised rounded-full overflow-hidden">
                  <div className="h-full bg-info rounded-full transition-all" style={{ width: `${progressPct}%` }} />
                </div>
                <span className="text-xs text-ink-faint w-8 text-right">{progressPct}%</span>
              </div>
            )}
            <button
              onClick={() => onChange(markAllDone(milestone, localTodayIso()))}
              className="text-xs px-2 py-1 rounded border border-success/50 bg-success/20 text-success hover:bg-success/50 whitespace-nowrap opacity-0 group-hover/hdr:opacity-100 focus:opacity-100 transition-opacity"
            >
              全數完成
            </button>
            {confirmDelete ? (
              <div className="flex items-center gap-1.5 text-xs">
                <button onClick={() => onDelete(milestone.id)} className="text-danger hover:underline whitespace-nowrap">確認刪除</button>
                <button onClick={() => setConfirmDelete(false)} className="text-ink-faint hover:text-ink-subtle whitespace-nowrap">取消</button>
              </div>
            ) : (
              <button
                aria-label={`刪除群組 ${milestone.name}`}
                onClick={() => setConfirmDelete(true)}
                className="text-ink-faint hover:text-danger p-0.5 opacity-0 group-hover/hdr:opacity-100 focus:opacity-100 transition-opacity"
              >
                <Trash2 size={14} />
              </button>
            )}
          </div>
        </div>

        {/* Body */}
        {!collapsed && (
          <div className="bg-panel/60 divide-y divide-edge/60">
            {segs.map((seg) => {
              const isParallel = seg.items.length > 1;
              const color = parallelColor(seg.order);
              if (!isParallel) {
                return (
                  <MilestoneRow key={seg.items[0].id} milestone={seg.items[0]} depth={1}
                    onChange={handleSubChange} onStartDateChange={onStartDateChange} onEndDateChange={onEndDateChange}
                    onAddSubItem={onAddSubItem} onDelete={onDelete} />
                );
              }
              return (
                <div key={`pg-${seg.order}`}>
                  <div className="flex items-center gap-2 px-4 py-1.5">
                    <div className="flex-1 h-px" style={{ background: color, opacity: 0.3 }} />
                    <span className="text-xs whitespace-nowrap" style={{ color, opacity: 0.9 }}>⇉ 並行啟動</span>
                    <div className="flex-1 h-px" style={{ background: color, opacity: 0.3 }} />
                  </div>
                  {seg.items.map((sub) => (
                    <MilestoneRow key={sub.id} milestone={sub} depth={1}
                      onChange={handleSubChange} onStartDateChange={onStartDateChange} onEndDateChange={onEndDateChange}
                      onAddSubItem={onAddSubItem} onDelete={onDelete} />
                  ))}
                </div>
              );
            })}
            <div className="px-4 py-2">
              <button onClick={() => onAddSubItem(milestone.id)}
                className="text-xs text-ink-faint hover:text-accent/80 flex items-center gap-1">
                <Plus size={12} /> 新增子項目
              </button>
            </div>
          </div>
        )}
      </div>
    );
  }

  // ── Leaf row (depth > 0 inside container, or standalone depth-0 leaf) ──
  const isStandalone = depth === 0;
  return (
    <div className={isStandalone ? 'rounded-lg border border-edge bg-panel/60' : ''}>
      <div className={`flex items-center gap-2 py-2.5 px-3 group/row ${isStandalone ? '' : 'hover:bg-surface/30 transition-colors'}`}>
        <span className="w-4 shrink-0" />
        <span className={`text-xs px-2 py-0.5 rounded-full shrink-0 w-14 text-center font-medium ${TODAY_STYLE[todayStatus]}`}>
          {TODAY_LABEL[todayStatus]}
        </span>
        <input
          className="flex-1 min-w-0 bg-transparent outline-none text-sm text-ink"
          value={milestone.name}
          onChange={(e) => updateField({ name: e.target.value })}
        />
        <div className="flex items-center gap-2 shrink-0 text-xs text-ink-faint font-mono">
          <label className="flex items-center gap-1 whitespace-nowrap">
            開始
            <input type="date" className="bg-surface rounded px-1.5 py-0.5 text-xs outline-none"
              value={milestone.plannedStartDate ?? ''} onChange={(e) => onStartDateChange(milestone.id, e.target.value)} />
          </label>
          <label className="flex items-center gap-1 whitespace-nowrap">
            結束
            <input type="date" className="bg-surface rounded px-1.5 py-0.5 text-xs outline-none"
              value={milestone.plannedDate ?? ''} onChange={(e) => onEndDateChange(milestone.id, e.target.value)}
              title="改結束時間會反推工期，後面項目跟著順延" />
          </label>
          <select className="bg-surface rounded px-1.5 py-0.5 text-xs shrink-0 outline-none"
            value={milestone.status ?? '待辦'}
            onChange={(e) => {
              const nextStatus = e.target.value as Milestone['status'];
              updateField({
                status: nextStatus,
                actualDate: nextStatus === '已完成' ? (milestone.actualDate ?? localTodayIso()) : undefined
              });
            }}>
            <option value="待辦">待辦</option>
            <option value="進行中">進行中</option>
            <option value="已完成">已完成</option>
            <option value="不適用">不適用 (N/A)</option>
          </select>
          <input className="bg-surface rounded px-1.5 py-0.5 text-xs w-16 shrink-0 outline-none"
            placeholder="負責人" value={milestone.owner ?? ''} onChange={(e) => updateField({ owner: e.target.value })} />
          <button
            aria-label={`刪除項目 ${milestone.name}`}
            onClick={() => onDelete(milestone.id)}
            className="opacity-0 group-hover/row:opacity-100 focus:opacity-100 transition-opacity text-ink-faint hover:text-danger p-0.5"
          >
            <Trash2 size={14} />
          </button>
        </div>
      </div>
      {leafContent()}
      {depth === 0 && (
        <button onClick={() => onAddSubItem(milestone.id)}
          className="text-xs text-ink-faint hover:text-accent/80 px-3 pb-2 flex items-center gap-1">
          <Plus size={12} /> 新增子項目
        </button>
      )}
    </div>
  );
}
