import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  ClipboardList,
  FlaskConical,
  HandCoins,
  Package,
  Plus,
  RotateCcw,
  Search,
  X,
} from 'lucide-react';
import type { useProjects } from '../hooks/useProjects';
import type { usePrograms } from '../hooks/usePrograms';
import type { useSpecFields } from '../hooks/useSpecFields';
import type { useSamples } from '../hooks/useSamples';
import { DEFAULT_PROJECT_ID } from '../hooks/useProjects';
import type { Project, SampleLot, SampleVerificationStatus } from '../types';
import { localTodayIso } from '../services/dateUtils';
import { formatProjectFullLabel } from '../services/projectUtils';
import {
  computeSampleStock,
  flattenSampleVerificationRows,
  formatSpecFieldOptionLabel,
  formatSpecFieldShortLabel,
  getDisplayRecipient,
  getLotVerificationHighlight,
  isAllocationOverdue,
  isClosedAllocationKind,
  mergeSampleSyncIntoSpecValue,
  normalizeSampleAllocationKind,
  type SampleSpecSyncEntry,
  type SampleVerificationRow,
} from '../services/sampleUtils';
import { detectStatusTone, type CellStatusTone } from '../services/specMatrixUtils';
import NewSampleModal from '../components/samples/NewSampleModal';
import SampleDetailDrawer from '../components/samples/SampleDetailDrawer';
import VerificationProgressPanel from '../components/samples/VerificationProgressPanel';

type SamplesTab = 'LOTS' | 'VERIFICATION';

interface SamplesProps {
  samplesApi: ReturnType<typeof useSamples>;
  projectsApi: ReturnType<typeof useProjects>;
  programsApi: ReturnType<typeof usePrograms>;
  specFieldsApi: ReturnType<typeof useSpecFields>;
  onOpenProject: (projectId: string) => void;
}

type SampleFilterMode = 'ALL' | 'ON_ACCOUNT' | 'LENT_OUT' | 'TESTING';

// 9 欄固定對齊網格：展開 | 領料單號(RC) | BOM料號 | 專案/PCB板號 | 容量/板廠 | 領料 | 在手 | 外借/送測 | 驗證狀態
const SAMPLE_GRID =
  'grid grid-cols-[1.5rem_minmax(10rem,1.35fr)_minmax(9.5rem,1.25fr)_minmax(10.5rem,1.45fr)_minmax(5.5rem,0.8fr)_3.25rem_3.5rem_5.75rem_4.75rem] items-center gap-2.5';

const TONE_BADGE: Record<Exclude<CellStatusTone, null>, string> = {
  success: 'bg-success/15 text-success border-success/35',
  warning: 'bg-warning/15 text-warning border-warning/35',
  danger: 'bg-danger/15 text-danger border-danger/35',
  info: 'bg-info/15 text-info border-info/35',
  muted: 'bg-surface/80 text-ink-faint border-edge/70',
};

function statusBadgeClass(status: SampleVerificationStatus): string {
  const tone = detectStatusTone(status) ?? 'muted';
  return TONE_BADGE[tone];
}

export default function Samples({
  samplesApi,
  projectsApi,
  programsApi,
  specFieldsApi,
  onOpenProject,
}: SamplesProps) {
  const {
    lots,
    addLot,
    updateLot,
    deleteLot,
    addAllocation,
    updateAllocation,
    toggleReturnAllocation,
    deleteAllocation,
  } = samplesApi;
  const { projects, updateProject } = projectsApi;
  const { programs } = programsApi;
  const { fields: specFields, sheets: specSheets } = specFieldsApi;

  const [activeTab, setActiveTab] = useState<SamplesTab>('LOTS');
  const [filterMode, setFilterMode] = useState<SampleFilterMode>('ALL');
  const [filterProgramId, setFilterProgramId] = useState<string>('ALL');
  const [filterProjectId, setFilterProjectId] = useState<string>('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [expandedLotIds, setExpandedLotIds] = useState<Set<string>>(() => new Set());
  const [selectedLotId, setSelectedLotId] = useState<string | null>(null);
  const [focusAllocId, setFocusAllocId] = useState<string | null>(null);
  const [verificationSyncFlashId, setVerificationSyncFlashId] = useState<string | null>(null);
  const [newModalOpen, setNewModalOpen] = useState(false);

  const today = localTodayIso();
  const realProjects = useMemo(
    () => projects.filter((p) => p.id !== DEFAULT_PROJECT_ID),
    [projects]
  );
  const projectById = useMemo(
    () => new Map(realProjects.map((p) => [p.id, p])),
    [realProjects]
  );
  const programById = useMemo(
    () => new Map(programs.map((pg) => [pg.id, pg])),
    [programs]
  );
  const specFieldById = useMemo(
    () => new Map(specFields.map((f) => [f.id, f])),
    [specFields]
  );
  const sheetNameById = useMemo(
    () => new Map(specSheets.map((s) => [s.id, s.name])),
    [specSheets]
  );
  const fallbackSheetId = specSheets[0]?.id;

  // 全域 KPI 統計
  const kpi = useMemo(() => {
    let totalOnHand = 0;
    let onAccountLots = 0;
    let totalLentOut = 0;
    let overdueLoans = 0;
    let activeTestingCount = 0;
    let overAllocatedLots = 0;

    for (const lot of lots) {
      const st = computeSampleStock(lot, today);
      totalOnHand += Math.max(0, st.onHand);
      if (st.overAllocated) overAllocatedLots += 1;
      if (lot.onAccount && !st.accountSettled) onAccountLots += 1;
      totalLentOut += st.lentOut;
      overdueLoans += st.overdueLoanCount;
      activeTestingCount += st.activeTestingCount;
    }

    return { totalOnHand, onAccountLots, totalLentOut, overdueLoans, activeTestingCount, overAllocatedLots };
  }, [lots, today]);

  function resolveLotProgramId(lot: SampleLot): string | undefined {
    if (!lot.projectId) return undefined;
    return projectById.get(lot.projectId)?.programId;
  }

  // 主控快切膠囊
  const usedProgramIds = new Set(
    lots.map((l) => resolveLotProgramId(l)).filter((id): id is string => !!id)
  );
  const filterablePrograms = programs.filter((pg) => usedProgramIds.has(pg.id));

  const trimmedQuery = searchQuery.trim().toLowerCase();
  const filteredLots = lots.filter((lot) => {
    const st = computeSampleStock(lot, today);
    if (filterMode === 'ON_ACCOUNT' && (!lot.onAccount || st.accountSettled)) return false;
    if (filterMode === 'LENT_OUT' && st.lentOut === 0 && st.overdueLoanCount === 0) return false;
    if (filterMode === 'TESTING' && st.activeTestingCount === 0) return false;

    const progId = resolveLotProgramId(lot);
    if (filterProgramId !== 'ALL') {
      if (filterProgramId === '__ungrouped__') {
        if (progId && programById.has(progId)) return false;
      } else if (progId !== filterProgramId) {
        return false;
      }
    }
    if (filterProjectId !== 'ALL' && lot.projectId !== filterProjectId) return false;

    if (!trimmedQuery) return true;
    const project = lot.projectId ? projectById.get(lot.projectId) : undefined;
    const program = progId ? programById.get(progId) : undefined;
    const allocHit = lot.allocations.some((a) =>
      [a.recipient, a.ticketNo, a.testItem, a.note, a.kind, normalizeSampleAllocationKind(a.kind)]
        .some((v) => v?.toLowerCase().includes(trimmedQuery))
    );
    return (
      allocHit ||
      [
        project?.name,
        program?.name,
        lot.pcbNo,
        lot.bomPartNo,
        lot.requisitionNo,
        lot.capacity,
        lot.vendor,
        lot.note,
      ].some((v) => v?.toLowerCase().includes(trimmedQuery))
    );
  });

  const allVerificationRows = useMemo(
    () =>
      flattenSampleVerificationRows(
        lots,
        projectById,
        programById,
        specFieldById,
        sheetNameById,
        fallbackSheetId,
        today,
      ),
    [lots, projectById, programById, specFieldById, sheetNameById, fallbackSheetId, today],
  );

  const filteredVerificationRows = useMemo(() => {
    return allVerificationRows.filter((row) => {
      if (filterProgramId !== 'ALL') {
        if (filterProgramId === '__ungrouped__') {
          if (row.programId && programById.has(row.programId)) return false;
        } else if (row.programId !== filterProgramId) {
          return false;
        }
      }
      if (filterProjectId !== 'ALL' && row.projectId !== filterProjectId) return false;
      if (!trimmedQuery) return true;
      return [
        row.alloc.kind,
        normalizeSampleAllocationKind(row.alloc.kind),
        row.alloc.ticketNo,
        row.alloc.testItem,
        row.alloc.recipient,
        row.alloc.note,
        row.alloc.verificationStatus,
        row.lot.requisitionNo,
        row.lot.bomPartNo,
        row.lot.pcbNo,
        row.lot.capacity,
        row.lot.vendor,
        row.projectLabel,
        row.specFieldLabel,
      ].some((v) => v?.toLowerCase().includes(trimmedQuery));
    });
  }, [allVerificationRows, filterProgramId, filterProjectId, programById, trimmedQuery]);

  const selectedLot = selectedLotId ? (lots.find((l) => l.id === selectedLotId) ?? null) : null;

  function toggleExpandLot(id: string) {
    setExpandedLotIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function handleSyncToSpecMatrix(projectId: string, fieldId: string, entry: SampleSpecSyncEntry) {
    const targetProject: Project | undefined = projects.find((p) => p.id === projectId);
    const targetField = specFieldById.get(fieldId);
    if (!targetProject || !targetField) return;
    const prevValues = targetProject.specValues ?? {};
    const nextCellValue = mergeSampleSyncIntoSpecValue(prevValues[fieldId], targetField.type, entry);
    updateProject(projectId, {
      specValues: {
        ...prevValues,
        [fieldId]: nextCellValue,
      },
    });
  }

  function handleVerificationStatusChange(
    row: SampleVerificationRow,
    nextStatus: SampleVerificationStatus | undefined,
  ) {
    updateAllocation(row.lot.id, row.alloc.id, { verificationStatus: nextStatus });
    if (row.lot.projectId && row.alloc.specFieldId) {
      handleSyncToSpecMatrix(row.lot.projectId, row.alloc.specFieldId, {
        ticketNo: row.alloc.ticketNo,
        verificationStatus: nextStatus,
      });
      setVerificationSyncFlashId(row.alloc.id);
      window.setTimeout(() => {
        setVerificationSyncFlashId((curr) => (curr === row.alloc.id ? null : curr));
      }, 2000);
    }
  }

  function handleVerificationToggleReturn(row: SampleVerificationRow): string | null {
    if (row.returned) {
      const stock = computeSampleStock(row.lot, today);
      if (row.alloc.qty > stock.onHand) {
        return `目前在手僅 ${Math.max(0, stock.onHand)} 顆，無法取消歸還（需佔用 ${row.alloc.qty} 顆）。`;
      }
    }
    toggleReturnAllocation(row.lot.id, row.alloc.id);
    return null;
  }

  return (
    <div className="space-y-4">
      {/* 頂部標題與控制列（含 樣品帳務 / 驗證進度 雙分頁切換） */}
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <div className="flex items-center gap-3 flex-wrap">
          <div className="flex items-baseline gap-2.5">
            <h1 className="text-2xl font-semibold">樣品／驗證</h1>
            <span className="text-xs text-ink-faint tabular-nums">
              共 {lots.length} 批 · 目前在手 {kpi.totalOnHand} 顆
              {kpi.overAllocatedLots > 0 && (
                <span className="ml-2 rounded border border-danger/45 bg-danger/15 px-1.5 py-0.5 text-[11px] font-medium text-danger">
                  超額異常 {kpi.overAllocatedLots} 批
                </span>
              )}
            </span>
          </div>

          <div
            className="inline-flex items-center gap-0.5 rounded-lg border border-edge bg-panel/70 p-0.5"
            role="tablist"
            aria-label="樣品管理檢視分頁"
          >
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'LOTS'}
              onClick={() => setActiveTab('LOTS')}
              className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs transition-colors ${
                activeTab === 'LOTS'
                  ? 'bg-accent/20 text-accent font-medium'
                  : 'text-ink-muted hover:text-ink'
              }`}
            >
              <Package size={13} aria-hidden="true" />
              樣品帳務
              <span className="font-mono text-[11px] opacity-80 tabular-nums">{lots.length}</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'VERIFICATION'}
              onClick={() => setActiveTab('VERIFICATION')}
              className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs transition-colors ${
                activeTab === 'VERIFICATION'
                  ? 'bg-accent/20 text-accent font-medium'
                  : 'text-ink-muted hover:text-ink'
              }`}
            >
              <FlaskConical size={13} aria-hidden="true" />
              驗證進度
              <span className="font-mono text-[11px] opacity-80 tabular-nums">{allVerificationRows.length}</span>
            </button>
          </div>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <div className="flex items-center gap-1.5 rounded-lg border border-edge bg-surface px-2.5 py-1.5">
            <Search size={13} className="text-ink-faint shrink-0" aria-hidden="true" />
            <input
              aria-label="搜尋樣品"
              className="w-56 bg-transparent text-xs text-ink placeholder:text-ink-faint outline-none"
              placeholder="搜 RC 單號 / BOM 料號 / 板號 / T單..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
            />
            {searchQuery && (
              <button
                type="button"
                aria-label="清除樣品搜尋"
                onClick={() => setSearchQuery('')}
                className="text-ink-faint hover:text-ink"
              >
                <X size={12} />
              </button>
            )}
          </div>

          <button
            type="button"
            onClick={() => setNewModalOpen(true)}
            className="flex items-center gap-1 text-sm bg-accent text-canvas hover:bg-accent/85 rounded-lg px-3 py-1.5 font-medium transition-colors"
          >
            <Plus size={16} /> 新增樣品批次
          </button>
        </div>
      </div>

      {/* 共用：主控膠囊 ＋ 專案篩選列 */}
      {lots.length > 0 && (
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <div className="flex items-center gap-1.5 flex-wrap">
            <button
              type="button"
              onClick={() => setFilterProgramId('ALL')}
              className={`rounded-full px-2.5 py-1 text-xs border transition-colors ${
                filterProgramId === 'ALL'
                  ? 'border-accent/50 bg-accent/15 text-accent font-medium'
                  : 'border-edge bg-surface/60 text-ink-muted hover:text-ink'
              }`}
            >
              全部主控
            </button>
            {filterablePrograms.map((pg) => (
              <button
                key={pg.id}
                type="button"
                onClick={() => setFilterProgramId(pg.id)}
                className={`rounded-full px-2.5 py-1 text-xs border transition-colors ${
                  filterProgramId === pg.id
                    ? 'border-accent/50 bg-accent/15 text-accent font-medium'
                    : 'border-edge bg-surface/60 text-ink-muted hover:text-ink'
                }`}
              >
                {pg.name}
              </button>
            ))}
          </div>

          <select
            aria-label="依專案篩選樣品"
            value={filterProjectId}
            onChange={(e) => setFilterProjectId(e.target.value)}
            className="h-8 bg-surface border border-edge rounded-lg px-2.5 text-xs text-ink outline-none max-w-[14rem]"
          >
            <option value="ALL">全部專案</option>
            {realProjects.map((p) => (
              <option key={p.id} value={p.id}>
                {formatProjectFullLabel(p, programs)}
              </option>
            ))}
          </select>
        </div>
      )}

      {activeTab === 'VERIFICATION' ? (
        <VerificationProgressPanel
          rows={filteredVerificationRows}
          totalUnfilteredCount={allVerificationRows.length}
          singleSheet={specSheets.length <= 1}
          syncFlashId={verificationSyncFlashId}
          onSelectAllocation={(lotId, allocId) => {
            setFocusAllocId(allocId);
            setSelectedLotId(lotId);
          }}
          onChangeStatus={handleVerificationStatusChange}
          onToggleReturn={handleVerificationToggleReturn}
          onOpenProject={onOpenProject}
        />
      ) : (
        <>
          {/* 頂部 4 張互動 KPI 快篩條（樣品帳務視角） */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5">
        <button
          type="button"
          onClick={() => setFilterMode('ALL')}
          className={`flex items-center justify-between gap-2 rounded-xl border px-3.5 py-2.5 text-left transition-colors ${
            filterMode === 'ALL'
              ? 'border-accent/55 bg-accent/10'
              : 'border-edge bg-panel/60 hover:border-accent/45'
          }`}
        >
          <div>
            <div className="text-[11px] text-ink-faint">目前在手總數</div>
            <div className="flex items-baseline gap-1.5 mt-0.5">
              <span className="text-lg font-semibold text-ink tabular-nums">{kpi.totalOnHand}</span>
              <span className="text-[11px] text-ink-faint">顆 · {lots.length} 批</span>
            </div>
          </div>
          <Package size={18} className="text-accent/80 shrink-0" aria-hidden="true" />
        </button>

        <button
          type="button"
          onClick={() => setFilterMode((m) => (m === 'ON_ACCOUNT' ? 'ALL' : 'ON_ACCOUNT'))}
          className={`flex items-center justify-between gap-2 rounded-xl border px-3.5 py-2.5 text-left transition-colors ${
            filterMode === 'ON_ACCOUNT'
              ? 'border-warning/60 bg-warning/15'
              : 'border-edge bg-panel/60 hover:border-warning/50'
          }`}
        >
          <div>
            <div className="text-[11px] text-ink-faint">有掛帳批次</div>
            <div className="text-lg font-semibold text-warning tabular-nums mt-0.5">{kpi.onAccountLots}</div>
          </div>
          <ClipboardList size={18} className="text-warning/80 shrink-0" aria-hidden="true" />
        </button>

        <button
          type="button"
          onClick={() => setFilterMode((m) => (m === 'LENT_OUT' ? 'ALL' : 'LENT_OUT'))}
          className={`flex items-center justify-between gap-2 rounded-xl border px-3.5 py-2.5 text-left transition-colors ${
            filterMode === 'LENT_OUT'
              ? 'border-danger/60 bg-danger/12'
              : kpi.overdueLoans > 0
                ? 'border-danger/40 bg-danger/5 hover:border-danger/60'
                : 'border-edge bg-panel/60 hover:border-warning/50'
          }`}
        >
          <div>
            <div className="text-[11px] text-ink-faint">外借中</div>
            <div className="flex items-baseline gap-1.5 mt-0.5">
              <span className="text-lg font-semibold text-ink tabular-nums">{kpi.totalLentOut}</span>
              <span className="text-[11px] text-ink-faint">顆</span>
              {kpi.overdueLoans > 0 && (
                <span className="rounded bg-danger/15 px-1.5 py-0.5 text-[10px] font-medium text-danger">
                  逾期 {kpi.overdueLoans}
                </span>
              )}
            </div>
          </div>
          {kpi.overdueLoans > 0 ? (
            <AlertTriangle size={18} className="text-danger shrink-0" aria-hidden="true" />
          ) : (
            <HandCoins size={18} className="text-warning/80 shrink-0" aria-hidden="true" />
          )}
        </button>

        <button
          type="button"
          onClick={() => setFilterMode((m) => (m === 'TESTING' ? 'ALL' : 'TESTING'))}
          className={`flex items-center justify-between gap-2 rounded-xl border px-3.5 py-2.5 text-left transition-colors ${
            filterMode === 'TESTING'
              ? 'border-info/60 bg-info/15'
              : 'border-edge bg-panel/60 hover:border-info/50'
          }`}
        >
          <div>
            <div className="text-[11px] text-ink-faint">驗證進行中</div>
            <div className="text-lg font-semibold text-info tabular-nums mt-0.5">{kpi.activeTestingCount}</div>
          </div>
          <FlaskConical size={18} className="text-info/80 shrink-0" aria-hidden="true" />
        </button>
      </div>

      {/* 主清單 */}
      {lots.length === 0 ? (
        <div className="rounded-xl border border-edge bg-panel/50 px-6 py-12 text-center space-y-3">
          <Package size={28} className="mx-auto text-ink-faint/60" aria-hidden="true" />
          <div className="text-sm font-medium text-ink-subtle">尚未建立任何樣品批次</div>
          <p className="text-xs text-ink-faint max-w-md mx-auto">
            以領料單號（RC）與 BOM 料號管理手邊樣品與數量，可選填對應專案以自動將驗證狀態與測試單號同步至專案總表。
          </p>
          <button
            type="button"
            onClick={() => setNewModalOpen(true)}
            className="inline-flex items-center gap-1 rounded-lg bg-accent px-3.5 py-1.5 text-xs font-medium text-canvas hover:bg-accent/85 transition-colors"
          >
            <Plus size={14} /> 新增第一批樣品
          </button>
        </div>
      ) : filteredLots.length === 0 ? (
        <div className="rounded-xl border border-edge/70 bg-panel/40 px-4 py-8 text-center text-sm text-ink-faint">
          目前篩選條件下沒有符合的樣品批次。
        </div>
      ) : (
        <section className="rounded-xl border border-edge overflow-hidden bg-panel/50">
          <div className="overflow-x-auto">
            <div className="min-w-[61rem]">
              {/* 表頭 */}
              <div
                className={`${SAMPLE_GRID} bg-surface/50 border-b border-edge/70 px-4 py-2 text-[11px] font-medium text-ink-faint select-none`}
              >
                <span aria-hidden="true" />
                <span>領料單號 (RC)</span>
                <span>BOM 料號</span>
                <span>專案 / PCB板號</span>
                <span>容量 / 板廠</span>
                <span className="text-right">領料</span>
                <span className="text-right">在手</span>
                <span className="text-center">外借 / 送測</span>
                <span className="text-right">驗證狀態</span>
              </div>

              {/* 統一批次列 */}
              <div className="divide-y divide-edge/60 bg-panel/40">
                {filteredLots.map((lot) => {
                  const project = lot.projectId ? projectById.get(lot.projectId) : undefined;
                  const program = project?.programId ? programById.get(project.programId) : undefined;
                  const projectLabel = project
                    ? program
                      ? `${program.name} · ${project.name}`
                      : project.name
                    : '';
                  const stock = computeSampleStock(lot, today);
                  const highlight = getLotVerificationHighlight(lot);
                  const isExpanded = expandedLotIds.has(lot.id);
                  const isSelected = selectedLotId === lot.id;

                  return (
                    <div key={lot.id}>
                      <div
                        role="button"
                        tabIndex={0}
                        onClick={() => {
                          setFocusAllocId(null);
                          setSelectedLotId(lot.id);
                        }}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            setFocusAllocId(null);
                            setSelectedLotId(lot.id);
                          }
                        }}
                        className={`${SAMPLE_GRID} px-4 py-2.5 cursor-pointer transition-colors ${
                          isSelected ? 'bg-accent/15' : 'hover:bg-surface/50'
                        }`}
                      >
                        {/* Col 0: 展開流向子列 */}
                        <div className="flex items-center justify-center" onClick={(e) => e.stopPropagation()}>
                          {lot.allocations.length > 0 ? (
                            <button
                              type="button"
                              aria-label={isExpanded ? '收合流向紀錄' : '展開流向紀錄'}
                              onClick={() => toggleExpandLot(lot.id)}
                              className="flex h-5 w-5 items-center justify-center rounded border border-edge bg-surface/70 text-ink-muted hover:text-accent hover:border-accent/50 transition-colors"
                            >
                              {isExpanded ? <ChevronDown size={12} /> : <ChevronRight size={12} />}
                            </button>
                          ) : null}
                        </div>

                        {/* Col 1: 領料單號 (RC) — 主視覺 */}
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            {lot.requisitionNo ? (
                              <span
                                className="text-sm font-semibold font-mono text-ink truncate"
                                title={lot.requisitionNo}
                              >
                                {lot.requisitionNo}
                              </span>
                            ) : (
                              <span className="text-xs text-ink-faint">未填 RC 單號</span>
                            )}
                            {lot.onAccount && (
                              stock.accountSettled ? (
                                <span className="rounded border border-success/40 bg-success/10 px-1.5 py-0.5 text-[10px] font-medium text-success leading-none shrink-0">
                                  已銷帳
                                </span>
                              ) : (
                                <span className="rounded border border-warning/40 bg-warning/10 px-1.5 py-0.5 text-[10px] font-medium text-warning leading-none shrink-0">
                                  掛帳
                                </span>
                              )
                            )}
                            {stock.overAllocated && (
                              <span className="rounded border border-danger/45 bg-danger/15 px-1.5 py-0.5 text-[10px] font-medium text-danger leading-none shrink-0">
                                超額異常
                              </span>
                            )}
                            {stock.overdueLoanCount > 0 && (
                              <span className="rounded border border-danger/40 bg-danger/10 px-1.5 py-0.5 text-[10px] font-medium text-danger leading-none shrink-0">
                                逾期未還 {stock.overdueLoanCount}
                              </span>
                            )}
                          </div>
                        </div>

                        {/* Col 2: BOM 料號 — 主視覺 */}
                        <div
                          className="min-w-0 font-mono text-xs font-medium text-ink-subtle truncate"
                          title={lot.bomPartNo || undefined}
                        >
                          {lot.bomPartNo || <span className="text-ink-faint/50 font-normal">—</span>}
                        </div>

                        {/* Col 3: 專案 / PCB 板號 — 次要輔助 */}
                        <div className="min-w-0">
                          <div
                            className={`text-xs truncate ${projectLabel ? 'text-ink-muted' : 'text-ink-faint/70'}`}
                            title={projectLabel || undefined}
                          >
                            {projectLabel || '未綁定專案'}
                          </div>
                          {lot.pcbNo && (
                            <div className="mt-0.5 text-[11px] font-mono text-ink-faint/80 truncate" title={lot.pcbNo}>
                              PCB {lot.pcbNo}
                            </div>
                          )}
                        </div>

                        {/* Col 4: 容量 / 板廠 */}
                        <div className="min-w-0 text-xs">
                          <div className="font-medium text-ink-subtle truncate">{lot.capacity || '—'}</div>
                          {lot.vendor && <div className="text-[11px] text-ink-faint truncate">{lot.vendor}</div>}
                        </div>

                        {/* Col 5: 總數 */}
                        <div className="text-right font-mono text-xs text-ink-muted tabular-nums">
                          {stock.total}
                        </div>

                        {/* Col 6: 在手 */}
                        <div
                          className={`text-right font-mono text-sm font-semibold tabular-nums ${
                            stock.overAllocated
                              ? 'text-danger font-bold'
                              : stock.onHand > 0
                                ? 'text-success'
                                : 'text-warning'
                          }`}
                          title={
                            stock.overAllocated
                              ? `已分配總數超過領料總數 ${Math.abs(stock.onHand)} 顆`
                              : undefined
                          }
                        >
                          {stock.onHand}
                        </div>

                        {/* Col 7: 外借 / 送測 */}
                        <div className="flex items-center justify-center gap-1.5 text-[11px] font-mono tabular-nums">
                          <span className={stock.lentOut > 0 ? 'text-warning font-medium' : 'text-ink-faint/60'}>
                            借{stock.lentOut}
                          </span>
                          <span className="text-edge">/</span>
                          <span className={stock.testing > 0 ? 'text-info font-medium' : 'text-ink-faint/60'}>
                            測{stock.testing}
                          </span>
                        </div>

                        {/* Col 8: 驗證狀態 */}
                        <div className="flex justify-end">
                          {highlight ? (
                            <span
                              className={`inline-block rounded border px-1.5 py-0.5 text-[11px] font-medium whitespace-nowrap ${statusBadgeClass(highlight)}`}
                            >
                              {highlight}
                            </span>
                          ) : (
                            <span className="text-xs text-ink-faint/50">—</span>
                          )}
                        </div>
                      </div>

                      {/* 展開的流向與送測子列 */}
                      {isExpanded && lot.allocations.length > 0 && (
                        <div className="border-t border-edge/60 bg-canvas/75 divide-y divide-edge/40">
                          {lot.allocations.map((alloc) => {
                            const overdue = isAllocationOverdue(alloc, today);
                            const returned = !!alloc.returnedAt;
                            const syncedField = alloc.specFieldId ? specFieldById.get(alloc.specFieldId) : undefined;
                            const displayRecipient = getDisplayRecipient(alloc.recipient, alloc.kind);
                            return (
                              <div
                                key={alloc.id}
                                onClick={() => setSelectedLotId(lot.id)}
                                className={`flex items-center justify-between gap-3 pl-10 pr-4 py-1.5 text-xs cursor-pointer hover:bg-surface/40 transition-colors ${
                                  returned ? 'opacity-60' : ''
                                }`}
                              >
                                <div className="flex items-center gap-2 min-w-0 flex-wrap">
                                  <span className="rounded border border-edge bg-surface px-1.5 py-0.5 text-[10px] font-medium text-ink-subtle">
                                    {normalizeSampleAllocationKind(alloc.kind)}
                                  </span>
                                  <span className="font-mono font-medium text-ink tabular-nums">{alloc.qty} 顆</span>
                                  {displayRecipient && (
                                    <span className="text-ink-subtle">{displayRecipient}</span>
                                  )}
                                  {alloc.ticketNo && (
                                    <span className="font-mono text-[11px] text-accent">{alloc.ticketNo}</span>
                                  )}
                                  {alloc.testItem && (
                                    <span className="text-[11px] text-ink-muted">{alloc.testItem}</span>
                                  )}
                                  {syncedField && (
                                    <span className="text-[10px] text-ink-faint">
                                      →{' '}
                                      {specSheets.length <= 1
                                        ? formatSpecFieldShortLabel(syncedField)
                                        : formatSpecFieldOptionLabel(
                                            sheetNameById.get(syncedField.sheetId ?? fallbackSheetId ?? '') ?? '總表',
                                            syncedField,
                                          )}
                                    </span>
                                  )}
                                  {overdue && (
                                    <span className="rounded bg-danger/15 px-1.5 py-0.5 text-[10px] font-medium text-danger">
                                      逾期未還
                                    </span>
                                  )}
                                </div>

                                <div className="flex items-center gap-2 shrink-0" onClick={(e) => e.stopPropagation()}>
                                  {alloc.verificationStatus && (
                                    <span
                                      className={`rounded border px-1.5 py-0.5 text-[10px] font-medium ${statusBadgeClass(alloc.verificationStatus)}`}
                                    >
                                      {alloc.verificationStatus}
                                    </span>
                                  )}
                                  {!isClosedAllocationKind(alloc.kind) && (
                                    <button
                                      type="button"
                                      title={returned ? '點擊取消歸還' : '標記為已歸還'}
                                      onClick={() => toggleReturnAllocation(lot.id, alloc.id)}
                                      className={`inline-flex items-center gap-1 rounded border px-1.5 py-0.5 text-[10px] font-medium transition-colors ${
                                        returned
                                          ? 'border-success/45 bg-success/15 text-success hover:bg-success/25'
                                          : 'border-edge bg-surface text-ink-subtle hover:border-success/50 hover:text-success'
                                      }`}
                                    >
                                      {returned ? <CheckCircle2 size={10} /> : <RotateCcw size={10} />}
                                      {returned ? '已歸還' : '歸還'}
                                    </button>
                                  )}
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </section>
      )}
        </>
      )}

      {/* 新增樣品批次 Modal */}
      <NewSampleModal
        open={newModalOpen}
        projects={projects}
        programs={programs}
        onClose={() => setNewModalOpen(false)}
        onCreate={(input) => {
          const id = addLot(input);
          setFocusAllocId(null);
          setSelectedLotId(id);
        }}
      />

      {/* 右側滿高樣品詳情抽屜 */}
      <SampleDetailDrawer
        lot={selectedLot}
        focusAllocId={focusAllocId}
        projects={projects}
        programs={programs}
        specFields={specFields}
        specSheets={specSheets}
        onClose={() => {
          setSelectedLotId(null);
          setFocusAllocId(null);
        }}
        onUpdateLot={updateLot}
        onDeleteLot={deleteLot}
        onAddAllocation={addAllocation}
        onUpdateAllocation={updateAllocation}
        onToggleReturn={toggleReturnAllocation}
        onDeleteAllocation={deleteAllocation}
        onSyncToSpecMatrix={handleSyncToSpecMatrix}
        onOpenProject={onOpenProject}
      />
    </div>
  );
}
