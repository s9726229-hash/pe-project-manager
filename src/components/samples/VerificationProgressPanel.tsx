import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowUpRight,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Clock,
  FlaskConical,
  Link2,
  RotateCcw,
  X,
  XCircle,
} from 'lucide-react';
import type { SampleAllocationKind, SampleVerificationStatus } from '../../types';
import {
  computeVerificationKpi,
  getDisplayRecipient,
  hasTestTicketKind,
  normalizeSampleAllocationKind,
  SAMPLE_ALLOCATION_KINDS,
  type SampleVerificationRow,
} from '../../services/sampleUtils';
import {
  detectStatusTone,
  VERIFICATION_STATUS_OPTIONS,
  type CellStatusTone,
} from '../../services/specMatrixUtils';

type StatusFilter = 'ALL' | 'ACTIVE' | 'FAIL' | 'PASS' | 'OVERDUE';
type GroupMode = 'project' | 'kind' | 'none';

interface VerificationProgressPanelProps {
  rows: SampleVerificationRow[];
  totalUnfilteredCount: number;
  singleSheet?: boolean;
  syncFlashId: string | null;
  onSelectAllocation: (lotId: string, allocId: string) => void;
  onChangeStatus: (row: SampleVerificationRow, nextStatus: SampleVerificationStatus | undefined) => void;
  onToggleReturn: (row: SampleVerificationRow) => string | null;
  onOpenProject: (projectId: string) => void;
}

// 6 欄固定對齊網格（以驗證項目／測項為主視覺）：測項與測試單號 | 專案/總表欄位 | 來源樣品 | 送測/預計還 | 驗證狀態 | 歸還
const VERIFICATION_GRID =
  'grid grid-cols-[minmax(13rem,1.55fr)_minmax(10.5rem,1.25fr)_minmax(9rem,1.1fr)_7.25rem_6.5rem_4.75rem] items-center gap-2.5';

const STATUS_SELECT_STYLE: Record<Exclude<CellStatusTone, null>, string> = {
  success: 'bg-success/15 text-success border-success/45',
  warning: 'bg-warning/15 text-warning border-warning/45',
  danger: 'bg-danger/15 text-danger border-danger/45',
  info: 'bg-info/15 text-info border-info/45',
  muted: 'bg-surface/80 text-ink-faint border-edge/80',
};

function getKindBadgeStyle(kind: SampleAllocationKind): string {
  switch (normalizeSampleAllocationKind(kind)) {
    case 'PCBA QUAL':
    case '送產工':
      return 'bg-info/15 text-info border-info/35';
    case 'Reliability':
    case 'Thermal shock':
      return 'bg-warning/15 text-warning border-warning/35';
    case '安規':
    case 'FAE':
      return 'bg-accent/15 text-accent border-accent/35';
    default:
      return 'bg-surface text-ink-muted border-edge';
  }
}

function isActiveRow(row: SampleVerificationRow): boolean {
  const st = row.alloc.verificationStatus;
  if (st === 'Ongoing' || st === '待測') return true;
  return !st && row.alloc.kind !== '其他';
}

interface VerificationGroup {
  id: string;
  label: string;
  projectId?: string;
  rows: SampleVerificationRow[];
}

export default function VerificationProgressPanel({
  rows,
  totalUnfilteredCount,
  singleSheet = false,
  syncFlashId,
  onSelectAllocation,
  onChangeStatus,
  onToggleReturn,
  onOpenProject,
}: VerificationProgressPanelProps) {
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('ALL');
  const [groupMode, setGroupMode] = useState<GroupMode>('kind');
  const [collapsedGroups, setCollapsedGroups] = useState<Set<string>>(() => new Set());
  const [returnError, setReturnError] = useState<string | null>(null);

  const kpi = useMemo(() => computeVerificationKpi(rows), [rows]);

  const filteredRows = useMemo(() => {
    return rows.filter((row) => {
      switch (statusFilter) {
        case 'ALL':
          return true;
        case 'ACTIVE':
          return isActiveRow(row);
        case 'FAIL':
          return row.alloc.verificationStatus === 'FAIL';
        case 'PASS':
          return row.alloc.verificationStatus === 'PASS';
        case 'OVERDUE':
          return row.overdue;
      }
    });
  }, [rows, statusFilter]);

  const groups: VerificationGroup[] = useMemo(() => {
    if (groupMode === 'none') {
      const sortedByDate = [...filteredRows].sort((a, b) =>
        (b.alloc.date ?? '').localeCompare(a.alloc.date ?? '')
      );
      return [{ id: 'all', label: '全部送測紀錄', rows: sortedByDate }];
    }

    const map = new Map<string, VerificationGroup>();
    for (const row of filteredRows) {
      if (groupMode === 'project') {
        const key = row.projectId ? `proj:${row.projectId}` : `unbound:${row.projectLabel}`;
        const existing = map.get(key);
        if (existing) {
          existing.rows.push(row);
        } else {
          map.set(key, {
            id: key,
            label: row.projectLabel,
            projectId: row.projectId,
            rows: [row],
          });
        }
      } else {
        const displayKind = normalizeSampleAllocationKind(row.alloc.kind);
        const key = `kind:${displayKind}`;
        const existing = map.get(key);
        if (existing) {
          existing.rows.push(row);
        } else {
          map.set(key, {
            id: key,
            label: displayKind,
            rows: [row],
          });
        }
      }
    }

    const list = Array.from(map.values());
    if (groupMode === 'kind') {
      const kindOrder = new Map<string, number>(
        SAMPLE_ALLOCATION_KINDS.map((k, idx) => [k, idx])
      );
      list.sort((a, b) => {
        const idxA = kindOrder.get(a.label) ?? 999;
        const idxB = kindOrder.get(b.label) ?? 999;
        if (idxA !== idxB) return idxA - idxB;
        return a.label.localeCompare(b.label, 'zh-Hant');
      });
    } else {
      // 依專案分組時：有 FAIL 或進行中的專案排在前面
      list.sort((a, b) => {
        const aFail = a.rows.some((r) => r.alloc.verificationStatus === 'FAIL') ? 0 : 1;
        const bFail = b.rows.some((r) => r.alloc.verificationStatus === 'FAIL') ? 0 : 1;
        if (aFail !== bFail) return aFail - bFail;
        const aActive = a.rows.some(isActiveRow) ? 0 : 1;
        const bActive = b.rows.some(isActiveRow) ? 0 : 1;
        if (aActive !== bActive) return aActive - bActive;
        return a.label.localeCompare(b.label, 'zh-Hant');
      });
    }
    return list;
  }, [filteredRows, groupMode]);

  function toggleGroup(id: string) {
    setCollapsedGroups((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function handleSafeReturnClick(row: SampleVerificationRow) {
    const err = onToggleReturn(row);
    setReturnError(err);
  }

  return (
    <div className="space-y-4">
      {/* 頂部 4 張驗證進度 KPI 快篩卡 */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5">
        <button
          type="button"
          onClick={() => setStatusFilter('ALL')}
          className={`flex items-center justify-between gap-2 rounded-xl border px-3.5 py-2.5 text-left transition-colors ${
            statusFilter === 'ALL'
              ? 'border-accent/55 bg-accent/10'
              : 'border-edge bg-panel/60 hover:border-accent/45'
          }`}
        >
          <div>
            <div className="text-[11px] text-ink-faint">總送測紀錄</div>
            <div className="flex items-baseline gap-1.5 mt-0.5">
              <span className={`text-lg font-semibold tabular-nums ${kpi.total > 0 ? 'text-ink' : 'text-ink-faint'}`}>
                {kpi.total}
              </span>
              <span className="text-[11px] text-ink-faint">筆 · {kpi.totalQty} 顆</span>
            </div>
          </div>
          <FlaskConical size={18} className="text-accent/80 shrink-0" aria-hidden="true" />
        </button>

        <button
          type="button"
          onClick={() => setStatusFilter((f) => (f === 'ACTIVE' ? 'ALL' : 'ACTIVE'))}
          className={`flex items-center justify-between gap-2 rounded-xl border px-3.5 py-2.5 text-left transition-colors ${
            statusFilter === 'ACTIVE'
              ? 'border-info/60 bg-info/15'
              : 'border-edge bg-panel/60 hover:border-info/50'
          }`}
        >
          <div>
            <div className="text-[11px] text-ink-faint">進行中 / 待測</div>
            <div className="flex items-baseline gap-1.5 mt-0.5">
              <span className={`text-lg font-semibold tabular-nums ${kpi.activeCount > 0 ? 'text-info' : 'text-ink-faint'}`}>
                {kpi.activeCount}
              </span>
              <span className="text-[11px] text-ink-faint">筆</span>
              {kpi.overdueCount > 0 && (
                <span className="rounded bg-danger/15 px-1.5 py-0.5 text-[10px] font-medium text-danger">
                  逾期 {kpi.overdueCount}
                </span>
              )}
            </div>
          </div>
          <Clock size={18} className={kpi.activeCount > 0 ? 'text-info/80 shrink-0' : 'text-ink-faint/50 shrink-0'} aria-hidden="true" />
        </button>

        <button
          type="button"
          onClick={() => setStatusFilter((f) => (f === 'FAIL' ? 'ALL' : 'FAIL'))}
          className={`flex items-center justify-between gap-2 rounded-xl border px-3.5 py-2.5 text-left transition-colors ${
            statusFilter === 'FAIL'
              ? 'border-danger/60 bg-danger/15'
              : kpi.failCount > 0
                ? 'border-danger/40 bg-danger/5 hover:border-danger/60'
                : 'border-edge bg-panel/60 hover:border-accent/45'
          }`}
        >
          <div>
            <div className="text-[11px] text-ink-faint">異常 FAIL</div>
            <div className="flex items-baseline gap-1.5 mt-0.5">
              <span className={`text-lg font-semibold tabular-nums ${kpi.failCount > 0 ? 'text-danger' : 'text-ink-faint'}`}>
                {kpi.failCount}
              </span>
              <span className="text-[11px] text-ink-faint">筆</span>
            </div>
          </div>
          <XCircle size={18} className={kpi.failCount > 0 ? 'text-danger shrink-0' : 'text-ink-faint/50 shrink-0'} aria-hidden="true" />
        </button>

        <button
          type="button"
          onClick={() => setStatusFilter((f) => (f === 'PASS' ? 'ALL' : 'PASS'))}
          className={`flex items-center justify-between gap-2 rounded-xl border px-3.5 py-2.5 text-left transition-colors ${
            statusFilter === 'PASS'
              ? 'border-success/60 bg-success/15'
              : 'border-edge bg-panel/60 hover:border-success/50'
          }`}
        >
          <div>
            <div className="text-[11px] text-ink-faint">已通過 PASS</div>
            <div className="flex items-baseline gap-1.5 mt-0.5">
              <span className={`text-lg font-semibold tabular-nums ${kpi.passCount > 0 ? 'text-success' : 'text-ink-faint'}`}>
                {kpi.passCount}
              </span>
              <span className="text-[11px] text-ink-faint">
                筆{kpi.passRatePct !== null ? ` · ${kpi.passRatePct}%` : ''}
              </span>
            </div>
          </div>
          <CheckCircle2 size={18} className={kpi.passCount > 0 ? 'text-success/80 shrink-0' : 'text-ink-faint/50 shrink-0'} aria-hidden="true" />
        </button>
      </div>

      {/* 精簡工具列：僅保留非重複的「逾期未還」快篩與右側分組切換（其餘直接點上方 4 張 KPI 卡篩選） */}
      {totalUnfilteredCount > 0 && (
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <div className="flex items-center gap-2 flex-wrap">
            {(kpi.overdueCount > 0 || statusFilter === 'OVERDUE') && (
              <button
                type="button"
                aria-pressed={statusFilter === 'OVERDUE'}
                onClick={() => setStatusFilter((f) => (f === 'OVERDUE' ? 'ALL' : 'OVERDUE'))}
                className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs border transition-colors ${
                  statusFilter === 'OVERDUE'
                    ? 'border-danger/55 bg-danger/15 text-danger font-medium'
                    : 'border-danger/35 bg-danger/5 text-danger/90 hover:border-danger/55'
                }`}
              >
                <AlertTriangle size={11} className="shrink-0" aria-hidden="true" />
                逾期未還
                <span className="font-mono text-[11px] tabular-nums">{kpi.overdueCount}</span>
              </button>
            )}
            {statusFilter !== 'ALL' && (
              <button
                type="button"
                onClick={() => setStatusFilter('ALL')}
                className="inline-flex items-center gap-1 text-xs text-ink-faint hover:text-ink transition-colors"
              >
                <X size={11} aria-hidden="true" />
                顯示全部
              </button>
            )}
          </div>

          <div
            className="inline-flex items-center rounded-lg border border-edge bg-surface p-0.5 text-xs"
            role="group"
            aria-label="驗證進度分組方式"
          >
            {(
              [
                ['kind', '依驗證項目'],
                ['project', '依專案'],
                ['none', '依日期'],
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                aria-pressed={groupMode === id}
                onClick={() => setGroupMode(id)}
                className={`rounded-md px-2.5 py-1 transition-colors ${
                  groupMode === id
                    ? 'bg-panel text-ink font-medium shadow-xs'
                    : 'text-ink-muted hover:text-ink'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
      )}

      {returnError && (
        <div
          role="alert"
          className="flex items-center justify-between gap-2 rounded-xl border border-danger/45 bg-danger/10 px-3 py-2 text-xs text-danger"
        >
          <span className="flex items-center gap-1.5">
            <AlertTriangle size={13} className="shrink-0" aria-hidden="true" />
            {returnError}
          </span>
          <button
            type="button"
            aria-label="關閉歸還錯誤訊息"
            onClick={() => setReturnError(null)}
            className="p-0.5 hover:opacity-75"
          >
            <X size={13} />
          </button>
        </div>
      )}

      {/* 主清單 */}
      {totalUnfilteredCount === 0 ? (
        <div className="rounded-xl border border-edge bg-panel/50 px-6 py-12 text-center space-y-2">
          <FlaskConical size={26} className="mx-auto text-ink-faint/60" aria-hidden="true" />
          <div className="text-sm font-medium text-ink-subtle">尚無任何樣品送測紀錄</div>
          <p className="text-xs text-ink-faint max-w-md mx-auto">
            到「樣品帳務」點進任一批次並新增送測流向（PCBA QUAL、Reliability、Thermal shock、安規、FAE 等），這裡會自動彙整所有送測進度並支援原地更新狀態。
          </p>
        </div>
      ) : filteredRows.length === 0 ? (
        <div className="rounded-xl border border-edge/70 bg-panel/40 px-4 py-8 text-center text-sm text-ink-faint">
          目前篩選條件下沒有符合的送測紀錄。
        </div>
      ) : (
        <div className="space-y-4">
          {groups.map((group) => {
            const collapsed = groupMode !== 'none' && collapsedGroups.has(group.id);
            const groupFail = group.rows.filter((r) => r.alloc.verificationStatus === 'FAIL').length;
            const groupPass = group.rows.filter((r) => r.alloc.verificationStatus === 'PASS').length;
            const groupActive = group.rows.filter(isActiveRow).length;

            return (
              <section key={group.id} className="rounded-xl border border-edge overflow-hidden bg-panel/50">
                {groupMode !== 'none' && (
                  <div className="flex items-center justify-between gap-2 px-3.5 py-2 bg-surface/65 border-b border-edge/70">
                    <button
                      type="button"
                      aria-expanded={!collapsed}
                      onClick={() => toggleGroup(group.id)}
                      className="flex items-center gap-2 min-w-0 text-left group"
                    >
                      {collapsed ? (
                        <ChevronRight size={14} className="text-ink-muted group-hover:text-ink shrink-0" />
                      ) : (
                        <ChevronDown size={14} className="text-ink-muted group-hover:text-ink shrink-0" />
                      )}
                      <div className="flex items-center gap-2 min-w-0">
                        {groupMode === 'kind' ? (
                          <span
                            className={`inline-block rounded border px-2 py-0.5 text-xs font-semibold leading-none shrink-0 ${getKindBadgeStyle(group.label as SampleAllocationKind)}`}
                          >
                            {group.label}
                          </span>
                        ) : (
                          <span className="text-xs font-semibold text-ink truncate">{group.label}</span>
                        )}
                        <span className="text-[11px] font-mono text-ink-faint tabular-nums shrink-0">
                          {group.rows.length} 筆
                        </span>
                      </div>
                    </button>

                    <div className="flex items-center gap-2 text-[11px] shrink-0">
                      {groupFail > 0 && (
                        <span className="rounded bg-danger/15 border border-danger/35 px-1.5 py-0.5 font-medium text-danger tabular-nums">
                          FAIL {groupFail}
                        </span>
                      )}
                      {groupActive > 0 && (
                        <span className="rounded bg-info/15 border border-info/35 px-1.5 py-0.5 font-medium text-info tabular-nums">
                          進行中 {groupActive}
                        </span>
                      )}
                      {groupPass > 0 && (
                        <span className="rounded bg-success/15 border border-success/35 px-1.5 py-0.5 font-medium text-success tabular-nums">
                          PASS {groupPass}
                        </span>
                      )}
                      {group.projectId && (
                        <button
                          type="button"
                          onClick={() => onOpenProject(group.projectId!)}
                          className="inline-flex items-center gap-0.5 text-accent hover:underline ml-1"
                        >
                          專案 <ArrowUpRight size={11} />
                        </button>
                      )}
                    </div>
                  </div>
                )}

                {!collapsed && (
                  <div className="overflow-x-auto">
                    <div className="min-w-[54rem]">
                      {/* 表頭 */}
                      <div
                        className={`${VERIFICATION_GRID} bg-surface/40 border-b border-edge/60 px-3.5 py-1.5 text-[11px] font-medium text-ink-faint select-none`}
                      >
                        <span>測項 / 測試單號</span>
                        <span>專案 / 總表欄位</span>
                        <span>來源樣品 (RC)</span>
                        <span>送測 / 預計還</span>
                        <span className="text-center">驗證狀態</span>
                        <span className="text-right">歸還</span>
                      </div>

                      <div className="divide-y divide-edge/55 bg-panel/35">
                        {group.rows.map((row) => {
                          const { lot, alloc } = row;
                          const displayKind = normalizeSampleAllocationKind(alloc.kind);
                          const displayRecipient = getDisplayRecipient(alloc.recipient, alloc.kind);
                          const supportsTestTicket = hasTestTicketKind(alloc.kind);
                          const usedRecipientAsPrimary = !alloc.ticketNo && !supportsTestTicket && !alloc.testItem;
                          const subtitleRecipient = usedRecipientAsPrimary ? '' : displayRecipient;
                          const specFieldDisplay = singleSheet
                            ? (row.specFieldShortLabel ?? row.specFieldLabel)
                            : row.specFieldLabel;
                          const tone = detectStatusTone(alloc.verificationStatus ?? '') ?? 'muted';
                          const statusStyle = STATUS_SELECT_STYLE[tone];

                          return (
                            <div
                              key={row.id}
                              role="button"
                              tabIndex={0}
                              onClick={() => onSelectAllocation(lot.id, alloc.id)}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter' || e.key === ' ') {
                                  e.preventDefault();
                                  onSelectAllocation(lot.id, alloc.id);
                                }
                              }}
                              className={`${VERIFICATION_GRID} px-3.5 py-2 cursor-pointer transition-colors hover:bg-surface/55 ${
                                row.overdue ? 'bg-danger/[0.04]' : ''
                              }`}
                            >
                              {/* Col 1: 測項 / 測試單號 / 對象（非依驗證項目分組時補上類別標籤） */}
                              <div className="min-w-0">
                                <div className="flex items-center gap-1.5 min-w-0">
                                  {groupMode !== 'kind' && (
                                    <span
                                      className={`inline-block rounded border px-1.5 py-0.5 text-[10px] font-medium leading-none shrink-0 ${getKindBadgeStyle(displayKind)}`}
                                    >
                                      {displayKind}
                                    </span>
                                  )}
                                  {alloc.testItem && (
                                    <span className="text-xs font-semibold text-ink truncate" title={alloc.testItem}>
                                      {alloc.testItem}
                                    </span>
                                  )}
                                  {alloc.ticketNo ? (
                                    <span
                                      className="font-mono text-xs font-semibold text-accent truncate"
                                      title={alloc.ticketNo}
                                    >
                                      {alloc.ticketNo}
                                    </span>
                                  ) : supportsTestTicket ? (
                                    <span className="font-mono text-xs text-ink-faint truncate">
                                      未填單號
                                    </span>
                                  ) : !alloc.testItem ? (
                                    <span className="text-xs font-medium text-ink-subtle truncate">
                                      {displayRecipient || displayKind}
                                    </span>
                                  ) : null}
                                </div>
                                {(subtitleRecipient || alloc.note) && (
                                  <div className="mt-0.5 flex items-center gap-1.5 text-[11px] text-ink-faint truncate">
                                    {subtitleRecipient && <span className="truncate">{subtitleRecipient}</span>}
                                    {alloc.note && (
                                      <span className="truncate opacity-80">
                                        {subtitleRecipient ? `· ${alloc.note}` : alloc.note}
                                      </span>
                                    )}
                                  </div>
                                )}
                              </div>

                              {/* Col 2: 專案 / 總表欄位 */}
                              <div className="min-w-0">
                                <div className="flex items-center gap-1 min-w-0">
                                  <span className="text-xs text-ink-subtle truncate" title={row.projectLabel}>
                                    {row.projectLabel}
                                  </span>
                                  {row.projectId && (
                                    <button
                                      type="button"
                                      title={`開啟專案：${row.projectLabel}`}
                                      aria-label={`開啟專案 ${row.projectLabel}`}
                                      onClick={(ev) => {
                                        ev.stopPropagation();
                                        onOpenProject(row.projectId!);
                                      }}
                                      className="text-ink-faint hover:text-accent shrink-0 transition-colors"
                                    >
                                      <ArrowUpRight size={11} />
                                    </button>
                                  )}
                                </div>
                                <div className="mt-0.5 flex items-center gap-1.5 min-w-0">
                                  {row.specFieldLabel && specFieldDisplay ? (
                                    <span
                                      className="inline-flex items-center gap-1 text-[10px] text-accent/90 truncate"
                                      title={`自動同步至：${row.specFieldLabel}`}
                                    >
                                      <Link2 size={10} className="shrink-0" aria-hidden="true" />
                                      <span className="truncate">{specFieldDisplay}</span>
                                    </span>
                                  ) : (
                                    <span className="text-[10px] text-ink-faint/65">未綁定總表</span>
                                  )}
                                  {syncFlashId === alloc.id && (
                                    <span className="text-[10px] font-medium text-success shrink-0">✓ 已同步</span>
                                  )}
                                </div>
                              </div>

                              {/* Col 3: 來源樣品 */}
                              <div className="min-w-0">
                                <div className="flex items-center gap-1.5 min-w-0">
                                  <span
                                    className="font-mono text-xs font-medium text-ink-subtle truncate"
                                    title={lot.requisitionNo || lot.bomPartNo}
                                  >
                                    {lot.requisitionNo || lot.bomPartNo || '未填 RC'}
                                  </span>
                                  <span className="shrink-0 font-mono text-[11px] font-semibold text-ink tabular-nums">
                                    {alloc.qty} 顆
                                  </span>
                                </div>
                                <div className="mt-0.5 text-[11px] text-ink-faint truncate">
                                  {[lot.capacity, lot.vendor, lot.bomPartNo].filter(Boolean).join(' · ') || '—'}
                                </div>
                              </div>

                              {/* Col 4: 送測日 / 預計還 */}
                              <div className="text-[11px] font-mono tabular-nums">
                                <div className="text-ink-muted">{alloc.date || '—'}</div>
                                {row.returned ? (
                                  <div className="text-[10px] text-success">已還 {alloc.returnedAt?.slice(5)}</div>
                                ) : alloc.dueReturnDate ? (
                                  <div className={`text-[10px] ${row.overdue ? 'text-danger font-semibold' : 'text-ink-faint'}`}>
                                    {row.overdue ? `逾期 ${alloc.dueReturnDate.slice(5)}` : `還 ${alloc.dueReturnDate.slice(5)}`}
                                  </div>
                                ) : (
                                  <div className="text-[10px] text-ink-faint/55">未設歸還日</div>
                                )}
                              </div>

                              {/* Col 5: 驗證狀態（原地直改＋自動同步總表） */}
                              <div onClick={(e) => e.stopPropagation()}>
                                <select
                                  aria-label={`變更 ${alloc.ticketNo || alloc.recipient || displayKind} 驗證狀態`}
                                  value={alloc.verificationStatus ?? ''}
                                  onChange={(e) => {
                                    const val = e.target.value;
                                    onChangeStatus(
                                      row,
                                      val ? (val as SampleVerificationStatus) : undefined
                                    );
                                  }}
                                  className={`h-7 w-full cursor-pointer rounded-md border px-1.5 text-center text-[11px] font-medium outline-none transition-colors ${statusStyle}`}
                                >
                                  <option value="" className="bg-panel text-ink">—</option>
                                  {VERIFICATION_STATUS_OPTIONS.map((opt) => (
                                    <option key={opt} value={opt} className="bg-panel text-ink">
                                      {opt}
                                    </option>
                                  ))}
                                </select>
                              </div>

                              {/* Col 6: 歸還切換（含超額防呆） */}
                              <div className="flex justify-end" onClick={(e) => e.stopPropagation()}>
                                <button
                                  type="button"
                                  aria-label={`${row.returned ? '取消歸還' : '標記歸還'} ${alloc.ticketNo || alloc.recipient || displayKind}`}
                                  title={row.returned ? '點擊取消歸還' : '標記為已歸還'}
                                  onClick={() => handleSafeReturnClick(row)}
                                  className={`inline-flex items-center gap-1 rounded-md border px-2 py-1 text-[11px] font-medium transition-colors ${
                                    row.returned
                                      ? 'border-success/45 bg-success/15 text-success hover:bg-success/25'
                                      : 'border-edge bg-surface text-ink-subtle hover:border-success/50 hover:text-success'
                                  }`}
                                >
                                  {row.returned ? (
                                    <CheckCircle2 size={10} aria-hidden="true" />
                                  ) : (
                                    <RotateCcw size={10} aria-hidden="true" />
                                  )}
                                  {row.returned ? '已歸還' : '歸還'}
                                </button>
                              </div>
                            </div>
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
      )}
    </div>
  );
}
