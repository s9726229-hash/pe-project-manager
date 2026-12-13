import { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowUpRight,
  Ban,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  CircleDot,
  Clock,
  Link2,
  Package,
  Plus,
  RotateCcw,
  Trash2,
  X,
  XCircle,
} from 'lucide-react';
import type {
  Program,
  Project,
  SampleAllocation,
  SampleAllocationKind,
  SampleLot,
  SampleVerificationStatus,
  SpecFieldDef,
  SpecSheet,
} from '../../types';
import type { NewSampleAllocationInput } from '../../hooks/useSamples';
import { DEFAULT_PROJECT_ID } from '../../hooks/useProjects';
import { localTodayIso } from '../../services/dateUtils';
import { formatProjectFullLabel } from '../../services/projectUtils';
import {
  computeSampleStock,
  formatSpecFieldOptionLabel,
  getMaxAllocatableQty,
  isAllocationOverdue,
  isClosedAllocationKind,
  isTestingAllocationKind,
  SAMPLE_ALLOCATION_KINDS,
  type SampleSpecSyncEntry,
} from '../../services/sampleUtils';
import {
  detectStatusTone,
  VERIFICATION_STATUS_OPTIONS,
  type CellStatusTone,
} from '../../services/specMatrixUtils';

interface SampleDetailDrawerProps {
  lot: SampleLot | null;
  focusAllocId?: string | null;
  projects: Project[];
  programs: Program[];
  specFields: SpecFieldDef[];
  specSheets: SpecSheet[];
  onClose: () => void;
  onUpdateLot: (id: string, patch: Partial<Omit<SampleLot, 'id' | 'createdAt'>>) => void;
  onDeleteLot: (id: string) => void;
  onAddAllocation: (lotId: string, input: NewSampleAllocationInput) => SampleAllocation;
  onUpdateAllocation: (
    lotId: string,
    allocId: string,
    patch: Partial<Omit<SampleAllocation, 'id'>>
  ) => void;
  onToggleReturn: (lotId: string, allocId: string) => void;
  onDeleteAllocation: (lotId: string, allocId: string) => void;
  onSyncToSpecMatrix: (projectId: string, fieldId: string, entry: SampleSpecSyncEntry) => void;
  onOpenProject?: (projectId: string) => void;
}

const DEFAULT_KIND_BADGE_STYLE = 'border-edge bg-surface/60 text-ink-subtle';

const KIND_BADGE_STYLE: Record<SampleAllocationKind, string> = {
  'PCBA Qual': 'border-accent/40 bg-accent/12 text-accent',
  環測: 'border-info/40 bg-info/12 text-info',
  'Thermal shock': 'border-info/40 bg-info/12 text-info',
  安規: 'border-accent/40 bg-accent/12 text-accent',
  FAE: 'border-accent/40 bg-accent/12 text-accent',
  借出: 'border-warning/40 bg-warning/12 text-warning',
  轉帳他人: 'border-success/40 bg-success/12 text-success',
  報廢: 'border-danger/40 bg-danger/12 text-danger',
  其他: 'border-edge bg-surface/80 text-ink-subtle',
  // 舊版相容
  '送PCBA Qual': 'border-accent/40 bg-accent/12 text-accent',
  入庫: 'border-success/40 bg-success/12 text-success',
  送環測: 'border-info/40 bg-info/12 text-info',
  送產工: 'border-accent/40 bg-accent/12 text-accent',
  送FAE: 'border-accent/40 bg-accent/12 text-accent',
  其他送測: 'border-info/40 bg-info/12 text-info',
  耗損報廢: 'border-danger/40 bg-danger/12 text-danger',
};

interface KindFieldMeta {
  qtyLabel: string;
  recipientLabel: string;
  recipientPlaceholder: string;
  ticketLabel?: string;
  ticketPlaceholder?: string;
}

const DEFAULT_KIND_FIELD_META: KindFieldMeta = {
  qtyLabel: '數量（顆）',
  recipientLabel: '單位 / 對象',
  recipientPlaceholder: '例：負責單位或人員',
  ticketLabel: '單號（選填）',
  ticketPlaceholder: '例：T1553 / REL2607035',
};

const KIND_FIELD_META: Record<SampleAllocationKind, KindFieldMeta> = {
  'PCBA Qual': {
    qtyLabel: '送測數量（顆）',
    recipientLabel: '送測單位 / 對象',
    recipientPlaceholder: '例：產工 / PCBA Qual',
    ticketLabel: '測試單號（T / REL）',
    ticketPlaceholder: '例：T1553',
  },
  環測: {
    qtyLabel: '送測數量（顆）',
    recipientLabel: '送測單位 / 對象',
    recipientPlaceholder: '例：環測室',
    ticketLabel: '測試單號（T / REL）',
    ticketPlaceholder: '例：REL2607035',
  },
  'Thermal shock': {
    qtyLabel: '送測數量（顆）',
    recipientLabel: '送測單位 / 對象',
    recipientPlaceholder: '例：環測室 / 可靠度實驗室',
    ticketLabel: '測試單號（T / REL）',
    ticketPlaceholder: '例：REL2607035',
  },
  安規: {
    qtyLabel: '送測數量（顆）',
    recipientLabel: '送測單位 / 對象',
    recipientPlaceholder: '例：安規實驗室',
    ticketLabel: '測試單號（選填）',
    ticketPlaceholder: '例：EMC2612001',
  },
  FAE: {
    qtyLabel: '送測數量（顆）',
    recipientLabel: '送測對象',
    recipientPlaceholder: '例：FAE 小陳',
    ticketLabel: '測試單號（選填）',
    ticketPlaceholder: '例：T1553',
  },
  借出: {
    qtyLabel: '借出數量（顆）',
    recipientLabel: '借用人 / 單位',
    recipientPlaceholder: '例：FAE 小王 / RD',
  },
  轉帳他人: {
    qtyLabel: '轉帳數量（顆）',
    recipientLabel: '轉帳接收人 / 部門',
    recipientPlaceholder: '例：PM Alex / RD',
    ticketLabel: '轉帳單號（選填）',
    ticketPlaceholder: '例：TR2612001',
  },
  報廢: {
    qtyLabel: '報廢數量（顆）',
    recipientLabel: '報廢原因 / 說明',
    recipientPlaceholder: '例：破壞性實驗 / 燒毀',
    ticketLabel: '報廢單號（選填）',
    ticketPlaceholder: '例：SC2612001',
  },
  其他: {
    qtyLabel: '數量（顆）',
    recipientLabel: '對象 / 用途說明',
    recipientPlaceholder: '例：外部實驗室 / 客戶確認',
    ticketLabel: '測試單號（選填）',
    ticketPlaceholder: '例：T1553',
  },
  // 舊版相容
  '送PCBA Qual': {
    qtyLabel: '送測數量（顆）',
    recipientLabel: '送測單位 / 對象',
    recipientPlaceholder: '例：產工 / PCBA Qual',
    ticketLabel: '測試單號（T / REL）',
    ticketPlaceholder: '例：T1553',
  },
  入庫: {
    qtyLabel: '入庫數量（顆）',
    recipientLabel: '入庫倉別 / 經手人',
    recipientPlaceholder: '例：樣品倉 / 退料入庫',
    ticketLabel: '入庫單號（選填）',
    ticketPlaceholder: '例：IN2612001',
  },
  送環測: {
    qtyLabel: '送測數量（顆）',
    recipientLabel: '送測單位 / 對象',
    recipientPlaceholder: '例：環測室',
    ticketLabel: '測試單號（T / REL）',
    ticketPlaceholder: '例：REL2607035',
  },
  送產工: {
    qtyLabel: '送測數量（顆）',
    recipientLabel: '送測單位 / 對象',
    recipientPlaceholder: '例：產工',
    ticketLabel: '測試單號（T / REL）',
    ticketPlaceholder: '例：T1553',
  },
  送FAE: {
    qtyLabel: '送測數量（顆）',
    recipientLabel: '送測對象',
    recipientPlaceholder: '例：FAE 小陳',
    ticketLabel: '測試單號（選填）',
    ticketPlaceholder: '例：T1553',
  },
  其他送測: {
    qtyLabel: '送測數量（顆）',
    recipientLabel: '送測單位 / 對象',
    recipientPlaceholder: '例：外部實驗室',
    ticketLabel: '測試單號（T / REL）',
    ticketPlaceholder: '例：T1553',
  },
  耗損報廢: {
    qtyLabel: '報廢數量（顆）',
    recipientLabel: '報廢原因 / 說明',
    recipientPlaceholder: '例：破壞性實驗 / 燒毀',
    ticketLabel: '報廢單號（選填）',
    ticketPlaceholder: '例：SC2612001',
  },
};

function getKindBadgeStyle(kind: SampleAllocationKind): string {
  return KIND_BADGE_STYLE[kind] ?? DEFAULT_KIND_BADGE_STYLE;
}

function getKindFieldMeta(kind: SampleAllocationKind): KindFieldMeta {
  return KIND_FIELD_META[kind] ?? DEFAULT_KIND_FIELD_META;
}

const TONE_STYLE: Record<Exclude<CellStatusTone, null>, string> = {
  success: 'bg-success/15 text-success border-success/40',
  warning: 'bg-warning/15 text-warning border-warning/40',
  danger: 'bg-danger/15 text-danger border-danger/40',
  info: 'bg-info/15 text-info border-info/40',
  muted: 'bg-surface/80 text-ink-faint border-edge/70',
};

function renderToneIcon(tone: Exclude<CellStatusTone, null>) {
  switch (tone) {
    case 'success':
      return <CheckCircle2 size={10} className="shrink-0" aria-hidden="true" />;
    case 'warning':
      return <Clock size={10} className="shrink-0" aria-hidden="true" />;
    case 'danger':
      return <XCircle size={10} className="shrink-0" aria-hidden="true" />;
    case 'info':
      return <CircleDot size={10} className="shrink-0" aria-hidden="true" />;
    case 'muted':
      return <Ban size={10} className="shrink-0" aria-hidden="true" />;
  }
}

export default function SampleDetailDrawer({
  lot,
  focusAllocId,
  projects,
  programs,
  specFields,
  specSheets,
  onClose,
  onUpdateLot,
  onDeleteLot,
  onAddAllocation,
  onUpdateAllocation,
  onToggleReturn,
  onDeleteAllocation,
  onSyncToSpecMatrix,
  onOpenProject,
}: SampleDetailDrawerProps) {
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [syncFlashId, setSyncFlashId] = useState<string | null>(null);
  const [allocError, setAllocError] = useState<{ id: string; message: string } | null>(null);
  // 既有流向／送測紀錄預設折疊為精簡摘要，點擊任一筆才展開編輯
  const [expandedAllocIds, setExpandedAllocIds] = useState<Set<string>>(() => new Set());
  // 記錄焦點進入單號欄時的舊單號，待輸入完成（blur / Enter）才同步總表並原地取代
  const ticketBeforeEditRef = useRef<Record<string, string>>({});

  // 新增流向／送測表單狀態
  const [newKind, setNewKind] = useState<SampleAllocationKind>('PCBA Qual');
  const [newQty, setNewQty] = useState('1');
  const [newRecipient, setNewRecipient] = useState('');
  const [newDate, setNewDate] = useState(localTodayIso());
  const [newDueReturn, setNewDueReturn] = useState('');
  const [newTicketNo, setNewTicketNo] = useState('');
  const [newTestItem, setNewTestItem] = useState('');
  const [newStatus, setNewStatus] = useState<SampleVerificationStatus | undefined>('Ongoing');
  const [newSpecFieldId, setNewSpecFieldId] = useState('');
  const [newNote, setNewNote] = useState('');

  useEffect(() => {
    setConfirmDelete(false);
    setSyncFlashId(null);
    setAllocError(null);
    setExpandedAllocIds(focusAllocId ? new Set([focusAllocId]) : new Set());
  }, [lot?.id, focusAllocId]);

  useEffect(() => {
    if (!lot) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') onClose();
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [lot, onClose]);

  if (!lot) return null;

  const today = localTodayIso();
  const stock = computeSampleStock(lot, today);
  const selectableProjects = projects.filter((p) => p.id !== DEFAULT_PROJECT_ID);
  const fallbackSheetId = specSheets[0]?.id;
  const sheetNameById = new Map(specSheets.map((s) => [s.id, s.name]));
  const specFieldById = new Map(specFields.map((f) => [f.id, f]));

  const fieldsBySheet = specSheets
    .map((sheet) => ({
      sheet,
      fields: specFields.filter((f) => (f.sheetId ?? fallbackSheetId) === sheet.id),
    }))
    .filter((g) => g.fields.length > 0);

  function toggleAllocExpanded(id: string) {
    setExpandedAllocIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function triggerSync(
    projectId: string | undefined,
    specFieldId: string | undefined,
    allocId: string,
    entry: SampleSpecSyncEntry,
  ) {
    if (!projectId || !specFieldId) return;
    onSyncToSpecMatrix(projectId, specFieldId, entry);
    setSyncFlashId(allocId);
    window.setTimeout(() => {
      setSyncFlashId((curr) => (curr === allocId ? null : curr));
    }, 2000);
  }

  function handlePatchLot(patch: Partial<Omit<SampleLot, 'id' | 'createdAt'>>) {
    onUpdateLot(lot!.id, patch);
  }

  function handleChangeProject(nextProjectId: string) {
    const picked = selectableProjects.find((p) => p.id === nextProjectId);
    const patch: Partial<Omit<SampleLot, 'id' | 'createdAt'>> = {
      projectId: nextProjectId || undefined,
    };
    if (picked?.productLine?.trim() && !lot!.pcbNo.trim()) {
      patch.pcbNo = picked.productLine.trim();
    }
    handlePatchLot(patch);
  }

  function handlePatchAllocation(alloc: SampleAllocation, patch: Partial<Omit<SampleAllocation, 'id'>>) {
    onUpdateAllocation(lot!.id, alloc.id, patch);
    const merged: SampleAllocation = { ...alloc, ...patch };
    // 狀態與總表欄位切換為離散動作，立即同步；單號輸入則於 onBlur / Enter 時同步，避免逐字打字產生殘影列
    const shouldSync =
      !!lot!.projectId &&
      !!merged.specFieldId &&
      isTestingAllocationKind(merged.kind) &&
      ('verificationStatus' in patch || 'specFieldId' in patch);
    if (shouldSync) {
      triggerSync(lot!.projectId, merged.specFieldId, alloc.id, {
        ticketNo: merged.ticketNo,
        verificationStatus: merged.verificationStatus,
      });
    }
  }

  function handleCommitTicketSync(alloc: SampleAllocation) {
    const prevTicket = ticketBeforeEditRef.current[alloc.id] ?? '';
    const nextTicket = alloc.ticketNo ?? '';
    ticketBeforeEditRef.current[alloc.id] = nextTicket;
    if (prevTicket.trim() === nextTicket.trim()) return;
    if (!lot!.projectId || !alloc.specFieldId || !isTestingAllocationKind(alloc.kind)) return;
    triggerSync(lot!.projectId, alloc.specFieldId, alloc.id, {
      ticketNo: nextTicket,
      previousTicketNo: prevTicket,
      verificationStatus: alloc.verificationStatus,
    });
  }

  function handleChangeAllocationKind(alloc: SampleAllocation, nextKind: SampleAllocationKind) {
    const nextClosed = isClosedAllocationKind(nextKind);
    const nextTesting = isTestingAllocationKind(nextKind);
    if (alloc.returnedAt && nextClosed && alloc.qty > stock.onHand) {
      setAllocError({
        id: alloc.id,
        message: `目前在手僅 ${Math.max(0, stock.onHand)} 顆，無法將已歸還的 ${alloc.qty} 顆改為「${nextKind}」`,
      });
      return;
    }
    setAllocError((curr) => (curr?.id === alloc.id ? null : curr));
    const patch: Partial<Omit<SampleAllocation, 'id'>> = { kind: nextKind };
    if (nextClosed) {
      patch.dueReturnDate = undefined;
      patch.returnedAt = undefined;
      patch.testItem = undefined;
      patch.verificationStatus = undefined;
      patch.specFieldId = undefined;
    } else if (!nextTesting) {
      patch.testItem = undefined;
      patch.verificationStatus = undefined;
      patch.specFieldId = undefined;
    }
    handlePatchAllocation(alloc, patch);
  }

  function handleEditAllocationQty(alloc: SampleAllocation, rawValue: string) {
    const nextQty = Math.max(1, Math.floor(Number(rawValue) || 1));
    const returned = !!alloc.returnedAt && !isClosedAllocationKind(alloc.kind);
    if (!returned) {
      const maxAllowed = getMaxAllocatableQty(lot!, alloc.id);
      if (nextQty > maxAllowed) {
        setAllocError({
          id: alloc.id,
          message: `超過可用上限（此筆最多可填 ${maxAllowed} 顆），已阻擋超額修改`,
        });
        return;
      }
    }
    setAllocError((curr) => (curr?.id === alloc.id ? null : curr));
    handlePatchAllocation(alloc, { qty: nextQty });
  }

  function handleSafeToggleReturn(alloc: SampleAllocation) {
    if (alloc.returnedAt && alloc.qty > stock.onHand) {
      setAllocError({
        id: alloc.id,
        message: `目前在手僅 ${Math.max(0, stock.onHand)} 顆，無法取消歸還（需佔用 ${alloc.qty} 顆）`,
      });
      return;
    }
    setAllocError((curr) => (curr?.id === alloc.id ? null : curr));
    onToggleReturn(lot!.id, alloc.id);
  }

  const availableForNew = getMaxAllocatableQty(lot);
  const parsedNewQty = Math.floor(Number(newQty) || 0);
  const isNewQtyExceeded = parsedNewQty > availableForNew;
  const isNewQtyInvalid = parsedNewQty < 1 || isNewQtyExceeded;

  function handleCreateAllocation(e: React.FormEvent) {
    e.preventDefault();
    if (isNewQtyInvalid) return;
    const qtyNum = parsedNewQty;
    const isTest = isTestingAllocationKind(newKind);
    const isClosed = isClosedAllocationKind(newKind);
    if (!newRecipient.trim() && !newTicketNo.trim() && !newTestItem.trim()) return;

    const created = onAddAllocation(lot!.id, {
      kind: newKind,
      qty: qtyNum,
      recipient: newRecipient.trim() || newKind,
      date: newDate || today,
      dueReturnDate: isClosed ? undefined : newDueReturn || undefined,
      ticketNo: newTicketNo.trim() || undefined,
      testItem: isTest ? newTestItem.trim() || undefined : undefined,
      verificationStatus: isTest ? newStatus : undefined,
      specFieldId: isTest && lot!.projectId ? newSpecFieldId || undefined : undefined,
      note: newNote.trim() || undefined,
    });

    if (isTest && lot!.projectId && created.specFieldId) {
      triggerSync(lot!.projectId, created.specFieldId, created.id, {
        ticketNo: created.ticketNo,
        verificationStatus: created.verificationStatus,
      });
    }

    setNewQty('1');
    setNewRecipient('');
    setNewDueReturn('');
    setNewTicketNo('');
    setNewTestItem('');
    setNewSpecFieldId('');
    setNewNote('');
  }

  const isNewTesting = isTestingAllocationKind(newKind);
  const isNewClosed = isClosedAllocationKind(newKind);
  const newMeta = getKindFieldMeta(newKind);
  const canAddAlloc = !isNewQtyInvalid && Boolean(newRecipient.trim() || newTicketNo.trim() || newTestItem.trim());
  const closedOutTooltip = `入庫 ${stock.stockedIn} · 轉帳 ${stock.transferred} · 報廢 ${stock.scrapped}`;

  return (
    <div className="fixed inset-0 z-50 flex justify-end" role="dialog" aria-modal="true" aria-label="樣品詳情">
      <div className="fixed inset-0 bg-black/35" onClick={onClose} aria-hidden="true" />

      <aside className="relative z-10 flex h-full w-full max-w-[34rem] flex-col border-l border-edge bg-panel shadow-2xl">
        {/* 頂部標題 */}
        <div className="flex items-center justify-between gap-2 border-b border-edge px-4 py-3 shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <Package size={16} className="text-accent shrink-0" aria-hidden="true" />
            <h2 className="text-sm font-semibold text-ink truncate">樣品詳情</h2>
            <span className="text-[10px] text-ink-faint shrink-0">· 自動儲存</span>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            {lot.projectId && onOpenProject && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenProject(lot.projectId!);
                }}
                className="inline-flex items-center gap-1 rounded-md border border-accent/40 bg-accent/15 px-2.5 py-1 text-xs font-medium text-accent hover:bg-accent/25 transition-colors"
              >
                開啟專案 <ArrowUpRight size={12} aria-hidden="true" />
              </button>
            )}
            <button
              type="button"
              aria-label="關閉樣品詳情"
              onClick={onClose}
              className="p-1 rounded text-ink-faint hover:text-ink transition-colors"
            >
              <X size={16} />
            </button>
          </div>
        </div>

        {/* 主體捲動區 */}
        <div className="flex-1 overflow-y-auto px-4 py-4 space-y-4">
          {/* 即時數量總覽條 */}
          <div className="grid grid-cols-5 gap-1.5 rounded-xl border border-edge bg-surface/50 p-2.5 text-center">
            <div>
              <div className="text-[10px] text-ink-faint">領料總數</div>
              <div className="text-base font-bold font-mono text-ink tabular-nums">{stock.total}</div>
            </div>
            <div>
              <div className="text-[10px] text-ink-faint">目前在手</div>
              <div
                className={`text-base font-bold font-mono tabular-nums ${
                  stock.overAllocated
                    ? 'text-danger'
                    : stock.onHand > 0
                      ? 'text-success'
                      : 'text-warning'
                }`}
              >
                {stock.onHand}
              </div>
            </div>
            <div>
              <div className="text-[10px] text-ink-faint">外借中</div>
              <div className="text-base font-bold font-mono text-warning tabular-nums">{stock.lentOut}</div>
            </div>
            <div>
              <div className="text-[10px] text-ink-faint">送測中</div>
              <div className="text-base font-bold font-mono text-info tabular-nums">{stock.testing}</div>
            </div>
            <div title={closedOutTooltip}>
              <div className="text-[10px] text-ink-faint">已移出</div>
              <div className="text-base font-bold font-mono text-ink-muted tabular-nums">{stock.closedOut}</div>
            </div>
          </div>

          {stock.overAllocated && (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-xl border border-danger/45 bg-danger/10 px-3 py-2 text-xs text-danger"
            >
              <AlertTriangle size={14} className="shrink-0 mt-0.5" aria-hidden="true" />
              <span>
                超額異常：目前外借＋送測＋已移出總數超過領料總數 {Math.abs(stock.onHand)} 顆，請調高領料總數或修正既有流向顆數。
              </span>
            </div>
          )}

          {/* 批次基本資料（以 RC 單號 ＆ BOM 料號為主，專案作為對應總表用途） */}
          <div className="space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1">
                <label className="text-[11px] font-medium text-ink-faint block">領料單號 (RC)</label>
                <input
                  aria-label="詳情領料單號"
                  value={lot.requisitionNo}
                  onChange={(e) => handlePatchLot({ requisitionNo: e.target.value })}
                  placeholder="例：RC2612001"
                  className="w-full h-8 bg-surface border border-edge rounded-lg px-2.5 font-mono text-xs text-ink outline-none focus:border-accent"
                />
              </div>
              <div className="space-y-1">
                <label className="text-[11px] font-medium text-ink-faint block">BOM 料號</label>
                <input
                  aria-label="詳情BOM料號"
                  value={lot.bomPartNo}
                  onChange={(e) => handlePatchLot({ bomPartNo: e.target.value })}
                  placeholder="例：18-Q280000000"
                  className="w-full h-8 bg-surface border border-edge rounded-lg px-2.5 font-mono text-xs text-ink outline-none focus:border-accent"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1">
                <label className="text-[11px] font-medium text-ink-faint block">對應專案（選填，同步總表用）</label>
                <select
                  aria-label="詳情歸屬專案"
                  value={lot.projectId ?? ''}
                  onChange={(e) => handleChangeProject(e.target.value)}
                  className="w-full h-8 bg-surface border border-edge rounded-lg px-2 text-xs text-ink outline-none focus:border-accent"
                >
                  <option value="" className="bg-panel text-ink">未綁定專案</option>
                  {selectableProjects.map((p) => (
                    <option key={p.id} value={p.id} className="bg-panel text-ink">
                      {formatProjectFullLabel(p, programs)}
                    </option>
                  ))}
                </select>
              </div>
              <div className="space-y-1">
                <label className="text-[11px] font-medium text-ink-faint block">PCB 板號</label>
                <input
                  aria-label="詳情PCB板號"
                  value={lot.pcbNo}
                  onChange={(e) => handlePatchLot({ pcbNo: e.target.value })}
                  placeholder="輸入 PCB 板號"
                  className="w-full h-8 bg-surface border border-edge rounded-lg px-2.5 font-mono text-xs text-ink outline-none focus:border-accent"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
              <div className="space-y-1">
                <label className="text-[11px] font-medium text-ink-faint block">容量 / 組態</label>
                <input
                  aria-label="詳情容量"
                  value={lot.capacity}
                  onChange={(e) => handlePatchLot({ capacity: e.target.value })}
                  placeholder="1TB"
                  className="w-full h-8 bg-surface border border-edge rounded-lg px-2 text-xs text-ink outline-none focus:border-accent"
                />
              </div>
              <div className="space-y-1">
                <label className="text-[11px] font-medium text-ink-faint block">板廠 / 版本</label>
                <input
                  aria-label="詳情板廠"
                  value={lot.vendor}
                  onChange={(e) => handlePatchLot({ vendor: e.target.value })}
                  placeholder="健鼎"
                  className="w-full h-8 bg-surface border border-edge rounded-lg px-2 text-xs text-ink outline-none focus:border-accent"
                />
              </div>
              <div className="space-y-1">
                <label className="text-[11px] font-medium text-ink-faint block">領料總數</label>
                <input
                  type="number"
                  min={0}
                  aria-label="詳情領料總數"
                  value={lot.totalQty}
                  onChange={(e) => handlePatchLot({ totalQty: Math.max(0, Math.floor(Number(e.target.value) || 0)) })}
                  className="w-full h-8 bg-surface border border-edge rounded-lg px-2 font-mono text-xs text-ink outline-none focus:border-accent"
                />
              </div>
              <div className="space-y-1">
                <label className="text-[11px] font-medium text-ink-faint block">掛帳</label>
                <button
                  type="button"
                  aria-pressed={lot.onAccount}
                  onClick={() => handlePatchLot({ onAccount: !lot.onAccount })}
                  className={`w-full h-8 rounded-lg border text-xs font-medium transition-colors ${
                    stock.accountSettled
                      ? 'border-success/45 bg-success/15 text-success'
                      : lot.onAccount
                        ? 'border-warning/45 bg-warning/15 text-warning'
                        : 'border-edge bg-surface/60 text-ink-muted hover:text-ink'
                  }`}
                  title={stock.accountSettled ? '全數樣品已入庫／轉帳／報廢，已自動判讀為銷帳' : undefined}
                >
                  {stock.accountSettled ? '已銷帳' : lot.onAccount ? '有掛帳' : '無掛帳'}
                </button>
              </div>
            </div>

            <div className="space-y-1">
              <label className="text-[11px] font-medium text-ink-faint block">批次備註</label>
              <textarea
                aria-label="詳情批次備註"
                rows={2}
                value={lot.note}
                onChange={(e) => handlePatchLot({ note: e.target.value })}
                placeholder="顆粒批號、韌體版本或備註..."
                className="w-full bg-surface border border-edge rounded-lg px-2.5 py-1.5 text-xs text-ink outline-none focus:border-accent resize-y"
              />
            </div>
          </div>

          {/* 流向與送測子紀錄（預設折疊摘要，點擊展開編輯） */}
          <div className="border-t border-edge pt-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-xs font-semibold text-ink">
                流向 ＆ 送測紀錄（{lot.allocations.length}）
              </h3>
              <span className="text-[11px] text-ink-faint">
                點擊單筆展開可修改全部欄位 · 總表自動同步
              </span>
            </div>

            {lot.allocations.length === 0 ? (
              <p className="rounded-lg border border-edge/60 bg-surface/35 px-3 py-4 text-center text-xs text-ink-faint">
                目前全部 {stock.total} 顆皆在手，尚未有借出、送測或移出紀錄。
              </p>
            ) : (
              <div className="space-y-2">
                {lot.allocations.map((alloc) => {
                  const isTest = isTestingAllocationKind(alloc.kind);
                  const isClosed = isClosedAllocationKind(alloc.kind);
                  const overdue = isAllocationOverdue(alloc, today);
                  const returned = !!alloc.returnedAt;
                  const canReturn = !isClosed;
                  const isExpanded = expandedAllocIds.has(alloc.id);
                  const syncedField = alloc.specFieldId ? specFieldById.get(alloc.specFieldId) : undefined;
                  const syncedFieldLabel = syncedField
                    ? formatSpecFieldOptionLabel(
                        sheetNameById.get(syncedField.sheetId ?? fallbackSheetId ?? '') ?? '專案總表',
                        syncedField,
                      )
                    : null;
                  const allocMeta = getKindFieldMeta(alloc.kind);
                  const selectableKinds = SAMPLE_ALLOCATION_KINDS.includes(alloc.kind)
                    ? SAMPLE_ALLOCATION_KINDS
                    : [alloc.kind, ...SAMPLE_ALLOCATION_KINDS];

                  return (
                    <div
                      key={alloc.id}
                      className={`rounded-xl border transition-colors overflow-hidden ${
                        returned
                          ? 'border-edge/50 bg-surface/25 opacity-75'
                          : overdue
                            ? 'border-danger/45 bg-danger/5'
                            : 'border-edge bg-surface/45'
                      }`}
                    >
                      {/* 預設精簡摘要列（點擊展開/收合詳細表單） */}
                      <div
                        role="button"
                        tabIndex={0}
                        aria-expanded={isExpanded}
                        onClick={() => toggleAllocExpanded(alloc.id)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            toggleAllocExpanded(alloc.id);
                          }
                        }}
                        className="flex items-start justify-between gap-2 px-3 py-2 cursor-pointer hover:bg-surface/65 transition-colors"
                      >
                        <div className="min-w-0 flex-1 space-y-1">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span className="text-ink-faint shrink-0">
                              {isExpanded ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
                            </span>
                            <span className={`rounded border px-1.5 py-0.5 text-[11px] font-medium leading-none ${getKindBadgeStyle(alloc.kind)}`}>
                              {alloc.kind}
                            </span>
                            <span className="font-mono text-xs font-semibold text-ink tabular-nums">
                              {alloc.qty} 顆
                            </span>
                            <span className="text-xs font-medium text-ink-subtle truncate">
                              {alloc.recipient}
                            </span>
                            {alloc.ticketNo && (
                              <span className="font-mono text-[11px] text-accent">
                                {alloc.ticketNo}
                              </span>
                            )}
                            {alloc.testItem && (
                              <span className="text-[11px] text-ink-muted">{alloc.testItem}</span>
                            )}
                            {alloc.verificationStatus && (
                              <span
                                className={`inline-flex items-center gap-0.5 rounded border px-1.5 py-0.5 text-[10px] font-medium leading-none ${
                                  TONE_STYLE[detectStatusTone(alloc.verificationStatus) ?? 'muted']
                                }`}
                              >
                                {renderToneIcon(detectStatusTone(alloc.verificationStatus) ?? 'muted')}
                                {alloc.verificationStatus}
                              </span>
                            )}
                          </div>

                          <div className="flex items-center gap-2 flex-wrap pl-5 text-[11px] text-ink-faint">
                            <span className="font-mono">{alloc.date}</span>
                            {alloc.dueReturnDate && !returned && !isClosed && (
                              <span className={`font-mono ${overdue ? 'text-danger font-medium' : ''}`}>
                                {overdue ? `逾期未還 (${alloc.dueReturnDate})` : `預計還 ${alloc.dueReturnDate.slice(5)}`}
                              </span>
                            )}
                            {returned && (
                              <span className="font-mono text-[10px] text-ink-faint">
                                已還 {alloc.returnedAt?.slice(5)}
                              </span>
                            )}
                            {syncedFieldLabel && (
                              <span className="inline-flex items-center gap-1 text-[10px] text-accent/90 truncate max-w-[16rem]" title={syncedFieldLabel}>
                                <Link2 size={10} className="shrink-0" aria-hidden="true" />
                                <span className="truncate">{syncedFieldLabel}</span>
                              </span>
                            )}
                            {syncFlashId === alloc.id && (
                              <span className="text-[10px] font-medium text-success">✓ 已同步</span>
                            )}
                            {!isExpanded && alloc.note && (
                              <span className="truncate max-w-[14rem]">· {alloc.note}</span>
                            )}
                          </div>
                        </div>

                        <div className="flex items-center gap-1 shrink-0 pt-0.5" onClick={(e) => e.stopPropagation()}>
                          {canReturn && (
                            <button
                              type="button"
                              title={returned ? '點擊取消歸還' : '標記為已歸還'}
                              onClick={() => handleSafeToggleReturn(alloc)}
                              className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[11px] font-medium transition-colors ${
                                returned
                                  ? 'border-success/45 bg-success/15 text-success hover:bg-success/25'
                                  : 'border-edge bg-surface text-ink-subtle hover:border-success/50 hover:text-success'
                              }`}
                            >
                              {returned ? (
                                <CheckCircle2 size={10} aria-hidden="true" />
                              ) : (
                                <RotateCcw size={10} aria-hidden="true" />
                              )}
                              {returned ? '已歸還' : '歸還'}
                            </button>
                          )}
                          <button
                            type="button"
                            aria-label={`刪除流向紀錄 ${alloc.recipient}`}
                            onClick={() => onDeleteAllocation(lot.id, alloc.id)}
                            className="p-1 rounded text-ink-faint hover:text-danger transition-colors"
                          >
                            <Trash2 size={12} />
                          </button>
                        </div>
                      </div>

                      {!isExpanded && allocError?.id === alloc.id && (
                        <div role="alert" className="border-t border-danger/30 bg-danger/10 px-3 py-1.5 text-[11px] text-danger flex items-center gap-1">
                          <AlertTriangle size={11} className="shrink-0" aria-hidden="true" />
                          {allocError.message}
                        </div>
                      )}

                      {/* 展開後的完整編輯表單（可修改所有欄位） */}
                      {isExpanded && (
                        <div className="border-t border-edge/50 bg-panel/45 px-3 py-2.5 space-y-2.5">
                          {/* 流向類別 ＋ 數量 ＋ 對象 */}
                          <div className="grid grid-cols-1 sm:grid-cols-[8.5rem_5.5rem_1fr] gap-2">
                            <div className="space-y-0.5">
                              <label className="text-[10px] text-ink-faint block">流向類別</label>
                              <select
                                aria-label={`流向類別 ${alloc.recipient}`}
                                value={alloc.kind}
                                onChange={(e) =>
                                  handleChangeAllocationKind(alloc, e.target.value as SampleAllocationKind)
                                }
                                className="w-full h-7 bg-surface border border-edge/80 rounded-md px-1.5 text-[11px] text-ink outline-none focus:border-accent"
                              >
                                {selectableKinds.map((k) => (
                                  <option key={k} value={k} className="bg-panel text-ink">
                                    {k}
                                  </option>
                                ))}
                              </select>
                            </div>
                            <div className="space-y-0.5">
                              <label className="text-[10px] text-ink-faint block">
                                {allocMeta.qtyLabel}
                                {!returned && (
                                  <span className="ml-1 font-mono text-ink-faint/80">
                                    (上限 {getMaxAllocatableQty(lot, alloc.id)})
                                  </span>
                                )}
                              </label>
                              <input
                                type="number"
                                min={1}
                                max={returned ? undefined : getMaxAllocatableQty(lot, alloc.id)}
                                aria-label={`數量 ${alloc.recipient}`}
                                value={alloc.qty}
                                onChange={(e) => handleEditAllocationQty(alloc, e.target.value)}
                                className="w-full h-7 bg-surface border border-edge/80 rounded-md px-2 font-mono text-[11px] text-ink outline-none focus:border-accent"
                              />
                            </div>
                            <div className="space-y-0.5">
                              <label className="text-[10px] text-ink-faint block">{allocMeta.recipientLabel}</label>
                              <input
                                aria-label={`對象 ${alloc.recipient}`}
                                value={alloc.recipient}
                                onChange={(e) =>
                                  handlePatchAllocation(alloc, { recipient: e.target.value })
                                }
                                placeholder={allocMeta.recipientPlaceholder}
                                className="w-full h-7 bg-surface border border-edge/80 rounded-md px-2 text-[11px] text-ink outline-none focus:border-accent"
                              />
                            </div>
                          </div>

                          {allocError?.id === alloc.id && (
                            <p role="alert" className="text-[11px] text-danger flex items-center gap-1">
                              <AlertTriangle size={11} className="shrink-0" aria-hidden="true" />
                              {allocError.message}
                            </p>
                          )}

                          {/* 日期 ＋ 預計歸還日（或移出單號） */}
                          <div className="grid grid-cols-2 gap-2">
                            <div className="space-y-0.5">
                              <label className="text-[10px] text-ink-faint block">日期</label>
                              <input
                                type="date"
                                aria-label={`日期 ${alloc.recipient}`}
                                value={alloc.date}
                                onChange={(e) =>
                                  handlePatchAllocation(alloc, { date: e.target.value || today })
                                }
                                className="w-full h-7 bg-surface border border-edge/80 rounded-md px-2 font-mono text-[11px] text-ink outline-none focus:border-accent"
                              />
                            </div>
                            {!isClosed ? (
                              <div className="space-y-0.5">
                                <label className="text-[10px] text-ink-faint block">預計歸還日（選填）</label>
                                <input
                                  type="date"
                                  aria-label={`預計歸還日 ${alloc.recipient}`}
                                  value={alloc.dueReturnDate ?? ''}
                                  onChange={(e) =>
                                    handlePatchAllocation(alloc, {
                                      dueReturnDate: e.target.value || undefined,
                                    })
                                  }
                                  className="w-full h-7 bg-surface border border-edge/80 rounded-md px-2 font-mono text-[11px] text-ink outline-none focus:border-accent"
                                />
                              </div>
                            ) : (
                              <div className="space-y-0.5">
                                <label className="text-[10px] text-ink-faint block">{allocMeta.ticketLabel ?? '單號（選填）'}</label>
                                <input
                                  aria-label={`單號 ${alloc.recipient}`}
                                  value={alloc.ticketNo ?? ''}
                                  onFocus={() => {
                                    ticketBeforeEditRef.current[alloc.id] = alloc.ticketNo ?? '';
                                  }}
                                  onChange={(e) =>
                                    handlePatchAllocation(alloc, { ticketNo: e.target.value || undefined })
                                  }
                                  onBlur={() => handleCommitTicketSync(alloc)}
                                  onKeyDown={(e) => {
                                    if (e.key === 'Enter') {
                                      e.preventDefault();
                                      e.currentTarget.blur();
                                    }
                                  }}
                                  placeholder={allocMeta.ticketPlaceholder}
                                  className="w-full h-7 bg-surface border border-edge/80 rounded-md px-2 font-mono text-[11px] text-ink outline-none focus:border-accent"
                                />
                              </div>
                            )}
                          </div>

                          {isTest && (
                            <div className="grid grid-cols-2 gap-2">
                              <div className="space-y-0.5">
                                <label className="text-[10px] text-ink-faint block">{allocMeta.ticketLabel ?? '單號（選填）'}</label>
                                <input
                                  aria-label={`單號 ${alloc.recipient}`}
                                  value={alloc.ticketNo ?? ''}
                                  onFocus={() => {
                                    ticketBeforeEditRef.current[alloc.id] = alloc.ticketNo ?? '';
                                  }}
                                  onChange={(e) =>
                                    handlePatchAllocation(alloc, { ticketNo: e.target.value || undefined })
                                  }
                                  onBlur={() => handleCommitTicketSync(alloc)}
                                  onKeyDown={(e) => {
                                    if (e.key === 'Enter') {
                                      e.preventDefault();
                                      e.currentTarget.blur();
                                    }
                                  }}
                                  placeholder={allocMeta.ticketPlaceholder}
                                  className="w-full h-7 bg-surface border border-edge/80 rounded-md px-2 font-mono text-[11px] text-ink outline-none focus:border-accent"
                                />
                              </div>
                              <div className="space-y-0.5">
                                <label className="text-[10px] text-ink-faint block">測項</label>
                                <input
                                  aria-label={`測項 ${alloc.recipient}`}
                                  value={alloc.testItem ?? ''}
                                  onChange={(e) =>
                                    handlePatchAllocation(alloc, { testItem: e.target.value || undefined })
                                  }
                                  placeholder="例：溫濕度 / SMT / SI"
                                  className="w-full h-7 bg-surface border border-edge/80 rounded-md px-2 text-[11px] text-ink outline-none focus:border-accent"
                                />
                              </div>
                            </div>
                          )}

                          {isTest && (
                            <>
                              <div className="space-y-1">
                                <label className="text-[10px] text-ink-faint block">驗證狀態</label>
                                <div className="flex items-center gap-1 flex-wrap">
                                  {VERIFICATION_STATUS_OPTIONS.map((opt) => {
                                    const selected = alloc.verificationStatus === opt;
                                    const tone = detectStatusTone(opt) ?? 'muted';
                                    return (
                                      <button
                                        key={opt}
                                        type="button"
                                        aria-pressed={selected}
                                        onClick={() =>
                                          handlePatchAllocation(alloc, {
                                            verificationStatus: selected ? undefined : (opt as SampleVerificationStatus),
                                          })
                                        }
                                        className={`inline-flex items-center gap-1 rounded-md border px-1.5 py-0.5 text-[11px] font-medium transition-colors ${
                                          selected
                                            ? TONE_STYLE[tone]
                                            : 'border-edge/70 bg-surface/60 text-ink-muted hover:text-ink'
                                        }`}
                                      >
                                        {renderToneIcon(tone)}
                                        {opt}
                                      </button>
                                    );
                                  })}
                                </div>
                              </div>

                              {lot.projectId && fieldsBySheet.length > 0 && (
                                <div className="space-y-0.5">
                                  <label className="text-[10px] text-ink-faint flex items-center gap-1">
                                    <Link2 size={10} className="text-accent" aria-hidden="true" />
                                    自動同步至專案總表欄位
                                  </label>
                                  <select
                                    aria-label={`同步總表欄位 ${alloc.recipient}`}
                                    value={alloc.specFieldId ?? ''}
                                    onChange={(e) =>
                                      handlePatchAllocation(alloc, {
                                        specFieldId: e.target.value || undefined,
                                      })
                                    }
                                    className="w-full h-7 bg-surface border border-edge/80 rounded-md px-2 text-[11px] text-ink-subtle outline-none focus:border-accent"
                                  >
                                    <option value="" className="bg-panel text-ink">不同步至專案總表</option>
                                    {fieldsBySheet.map(({ sheet, fields }) => (
                                      <optgroup key={sheet.id} label={sheet.name}>
                                        {fields.map((f) => (
                                          <option key={f.id} value={f.id} className="bg-panel text-ink">
                                            {formatSpecFieldOptionLabel(sheet.name, f)}
                                          </option>
                                        ))}
                                      </optgroup>
                                    ))}
                                  </select>
                                </div>
                              )}
                            </>
                          )}

                          <div className="space-y-0.5">
                            <label className="text-[10px] text-ink-faint block">備註</label>
                            <input
                              aria-label={`流向備註 ${alloc.recipient}`}
                              value={alloc.note ?? ''}
                              onChange={(e) =>
                                handlePatchAllocation(alloc, { note: e.target.value || undefined })
                              }
                              placeholder="補充說明..."
                              className="w-full h-7 bg-surface border border-edge/80 rounded-md px-2 text-[11px] text-ink outline-none focus:border-accent"
                            />
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}

            {/* 新增流向／送測／入庫／轉帳表單 */}
            <form
              onSubmit={handleCreateAllocation}
              className="rounded-xl border border-edge/80 bg-surface/40 p-3 space-y-2.5"
            >
              <div className="text-[11px] font-semibold text-ink-subtle flex items-center justify-between">
                <span>＋ 新增流向 / 送測 / 移出紀錄</span>
                <span className={`font-mono ${availableForNew === 0 || stock.overAllocated ? 'text-danger font-medium' : 'text-ink-faint'}`}>
                  可用在手 {availableForNew} 顆
                </span>
              </div>

              <div className="flex flex-wrap gap-1">
                {SAMPLE_ALLOCATION_KINDS.map((k) => (
                  <button
                    key={k}
                    type="button"
                    onClick={() => {
                      setNewKind(k);
                      if (k === '其他') {
                        setNewStatus(undefined);
                      } else if (isTestingAllocationKind(k) && !newStatus) {
                        setNewStatus('Ongoing');
                      }
                    }}
                    className={`rounded-md border px-2 py-1 text-[11px] font-medium transition-colors ${
                      newKind === k
                        ? getKindBadgeStyle(k)
                        : 'border-edge bg-panel/60 text-ink-muted hover:text-ink'
                    }`}
                  >
                    {k}
                  </button>
                ))}
              </div>

              {/* 數量 ＋ 對象（均有明確上方標題） */}
              <div className="grid grid-cols-[6.5rem_1fr] gap-2">
                <div className="space-y-0.5">
                  <label className="text-[10px] text-ink-faint block">{newMeta.qtyLabel}</label>
                  <input
                    type="number"
                    min={1}
                    max={availableForNew > 0 ? availableForNew : undefined}
                    aria-label="新增流向顆數"
                    value={newQty}
                    onChange={(e) => setNewQty(e.target.value)}
                    className={`w-full h-8 bg-panel border rounded-lg px-2 font-mono text-xs text-ink outline-none ${
                      isNewQtyExceeded ? 'border-danger focus:border-danger' : 'border-edge focus:border-accent'
                    }`}
                  />
                </div>
                <div className="space-y-0.5">
                  <label className="text-[10px] text-ink-faint block">{newMeta.recipientLabel}</label>
                  <input
                    aria-label="新增流向對象"
                    value={newRecipient}
                    onChange={(e) => setNewRecipient(e.target.value)}
                    placeholder={newMeta.recipientPlaceholder}
                    className="w-full h-8 bg-panel border border-edge rounded-lg px-2.5 text-xs text-ink outline-none focus:border-accent"
                  />
                </div>
              </div>

              {availableForNew === 0 ? (
                <p role="alert" className="text-[11px] text-danger flex items-center gap-1">
                  <AlertTriangle size={11} className="shrink-0" aria-hidden="true" />
                  目前可用在手為 0 顆，請先歸還既有外借／送測或調高領料總數後再新增。
                </p>
              ) : isNewQtyExceeded ? (
                <p role="alert" className="text-[11px] text-danger flex items-center gap-1">
                  <AlertTriangle size={11} className="shrink-0" aria-hidden="true" />
                  超過可用在手上限（目前最多可分配 {availableForNew} 顆），無法新增。
                </p>
              ) : null}

              <div className="grid grid-cols-2 gap-2">
                <div className="space-y-0.5">
                  <label className="text-[10px] text-ink-faint block">日期</label>
                  <input
                    type="date"
                    aria-label="新增流向日期"
                    value={newDate}
                    onChange={(e) => setNewDate(e.target.value)}
                    className="w-full h-7 bg-panel border border-edge rounded-md px-2 font-mono text-[11px] text-ink outline-none focus:border-accent"
                  />
                </div>
                {!isNewClosed ? (
                  <div className="space-y-0.5">
                    <label className="text-[10px] text-ink-faint block">預計歸還日（選填）</label>
                    <input
                      type="date"
                      aria-label="新增預計歸還日"
                      value={newDueReturn}
                      onChange={(e) => setNewDueReturn(e.target.value)}
                      className="w-full h-7 bg-panel border border-edge rounded-md px-2 font-mono text-[11px] text-ink outline-none focus:border-accent"
                    />
                  </div>
                ) : (
                  <div className="space-y-0.5">
                    <label className="text-[10px] text-ink-faint block">{newMeta.ticketLabel ?? '單號（選填）'}</label>
                    <input
                      aria-label="新增流向單號"
                      value={newTicketNo}
                      onChange={(e) => setNewTicketNo(e.target.value)}
                      placeholder={newMeta.ticketPlaceholder}
                      className="w-full h-7 bg-panel border border-edge rounded-md px-2 font-mono text-[11px] text-ink outline-none focus:border-accent"
                    />
                  </div>
                )}
              </div>

              {isNewTesting && (
                <div className="space-y-2 pt-1">
                  <div className="grid grid-cols-2 gap-2">
                    <div className="space-y-0.5">
                      <label className="text-[10px] text-ink-faint block">{newMeta.ticketLabel ?? '單號'}</label>
                      <input
                        aria-label="新增送測單號"
                        value={newTicketNo}
                        onChange={(e) => setNewTicketNo(e.target.value)}
                        placeholder={newMeta.ticketPlaceholder}
                        className="w-full h-7 bg-panel border border-edge rounded-md px-2 font-mono text-[11px] text-ink outline-none focus:border-accent"
                      />
                    </div>
                    <div className="space-y-0.5">
                      <label className="text-[10px] text-ink-faint block">測項</label>
                      <input
                        aria-label="新增測項"
                        value={newTestItem}
                        onChange={(e) => setNewTestItem(e.target.value)}
                        placeholder="例：溫濕度"
                        className="w-full h-7 bg-panel border border-edge rounded-md px-2 text-[11px] text-ink outline-none focus:border-accent"
                      />
                    </div>
                  </div>

                  <div className="flex items-center gap-1 flex-wrap">
                    {VERIFICATION_STATUS_OPTIONS.map((opt) => {
                      const selected = newStatus === opt;
                      const tone = detectStatusTone(opt) ?? 'muted';
                      return (
                        <button
                          key={opt}
                          type="button"
                          onClick={() =>
                            setNewStatus(selected ? undefined : (opt as SampleVerificationStatus))
                          }
                          className={`inline-flex items-center gap-1 rounded-md border px-1.5 py-0.5 text-[11px] font-medium transition-colors ${
                            selected
                              ? TONE_STYLE[tone]
                              : 'border-edge/70 bg-panel/60 text-ink-muted hover:text-ink'
                          }`}
                        >
                          {renderToneIcon(tone)}
                          {opt}
                        </button>
                      );
                    })}
                  </div>

                  {lot.projectId && fieldsBySheet.length > 0 && (
                    <select
                      aria-label="新增同步總表欄位"
                      value={newSpecFieldId}
                      onChange={(e) => setNewSpecFieldId(e.target.value)}
                      className="w-full h-7 bg-panel border border-edge rounded-md px-2 text-[11px] text-ink-subtle outline-none focus:border-accent"
                    >
                      <option value="" className="bg-panel text-ink">選填：自動同步至專案總表欄位...</option>
                      {fieldsBySheet.map(({ sheet, fields }) => (
                        <optgroup key={sheet.id} label={sheet.name}>
                          {fields.map((f) => (
                            <option key={f.id} value={f.id} className="bg-panel text-ink">
                              {formatSpecFieldOptionLabel(sheet.name, f)}
                            </option>
                          ))}
                        </optgroup>
                      ))}
                    </select>
                  )}
                </div>
              )}

              <div className="flex items-center gap-2">
                <input
                  aria-label="新增流向備註"
                  value={newNote}
                  onChange={(e) => setNewNote(e.target.value)}
                  placeholder="備註（選填）..."
                  className="flex-1 h-7 bg-panel border border-edge rounded-md px-2 text-[11px] text-ink outline-none focus:border-accent"
                />
                <button
                  type="submit"
                  disabled={!canAddAlloc}
                  className="h-7 inline-flex items-center gap-1 rounded-md bg-accent px-3 text-xs font-medium text-canvas hover:bg-accent/85 disabled:opacity-40 transition-colors shrink-0"
                >
                  <Plus size={12} /> 新增紀錄
                </button>
              </div>
            </form>
          </div>
        </div>

        {/* 抽屜底部：刪除批次 */}
        <div className="border-t border-edge bg-surface/50 px-4 py-3 shrink-0">
          {confirmDelete ? (
            <div className="flex items-center justify-between gap-2 text-xs">
              <span className="text-danger">確認刪除此樣品批次與所有流向紀錄？</span>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    onDeleteLot(lot.id);
                    onClose();
                  }}
                  className="rounded-md bg-danger px-2.5 py-1 text-white font-medium hover:bg-danger/85"
                >
                  確認刪除
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmDelete(false)}
                  className="text-ink-faint hover:text-ink"
                >
                  取消
                </button>
              </div>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setConfirmDelete(true)}
              className="inline-flex items-center gap-1.5 text-xs text-ink-faint hover:text-danger transition-colors"
            >
              <Trash2 size={13} aria-hidden="true" /> 刪除此樣品批次
            </button>
          )}
        </div>
      </aside>
    </div>
  );
}
