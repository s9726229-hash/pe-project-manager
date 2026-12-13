import type {
  Program,
  Project,
  SampleAllocation,
  SampleAllocationKind,
  SampleLot,
  SampleVerificationStatus,
  SpecFieldDef,
  SpecFieldType,
} from '../types';
import {
  formatVerificationCell,
  parseVerificationCell,
  stringifySpecValue,
  type VerificationStatus,
} from './specMatrixUtils';

export const SAMPLE_ALLOCATION_KINDS: SampleAllocationKind[] = [
  'PCBA Qual',
  '環測',
  'Thermal shock',
  '安規',
  'FAE',
  '借出',
  '轉帳他人',
  '報廢',
  '其他',
];

export const SAMPLE_TESTING_KINDS = new Set<SampleAllocationKind>([
  'PCBA Qual',
  '環測',
  'Thermal shock',
  '安規',
  'FAE',
  '其他',
  // 舊版相容
  '送PCBA Qual',
  '送環測',
  '送產工',
  '送FAE',
  '其他送測',
]);

export const SAMPLE_CLOSED_KINDS = new Set<SampleAllocationKind>([
  '入庫',
  '轉帳他人',
  '報廢',
  // 舊版相容
  '耗損報廢',
]);

export function isTestingAllocationKind(kind: SampleAllocationKind): boolean {
  return SAMPLE_TESTING_KINDS.has(kind);
}

export function isClosedAllocationKind(kind: SampleAllocationKind): boolean {
  return SAMPLE_CLOSED_KINDS.has(kind);
}

export function formatSpecFieldOptionLabel(sheetName: string, field: Pick<SpecFieldDef, 'label' | 'group'>): string {
  const fieldPart = field.group?.trim() ? `${field.group.trim()} · ${field.label}` : field.label;
  return `${sheetName} / ${fieldPart}`;
}

export interface SampleStockSummary {
  total: number;
  onHand: number;
  overAllocated: boolean;
  lentOut: number;
  testing: number;
  stockedIn: number;
  transferred: number;
  scrapped: number;
  closedOut: number;
  accountSettled: boolean;
  overdueLoanCount: number;
  activeTestingCount: number;
}

/**
 * 依據領料總數與所有流向子紀錄，自動計算「在手 / 外借 / 送測 / 入庫 / 轉帳 / 報廢」顆數與掛帳銷帳狀態。
 */
export function computeSampleStock(lot: SampleLot, today: string): SampleStockSummary {
  const total = Math.max(0, Math.floor(Number(lot.totalQty) || 0));
  let lentOut = 0;
  let testing = 0;
  let stockedIn = 0;
  let transferred = 0;
  let scrapped = 0;
  let overdueLoanCount = 0;
  let activeTestingCount = 0;

  for (const alloc of lot.allocations ?? []) {
    const qty = Math.max(0, Math.floor(Number(alloc.qty) || 0));
    const isReturned = !!alloc.returnedAt;

    if (alloc.kind === '入庫') {
      stockedIn += qty;
      continue;
    }
    if (alloc.kind === '轉帳他人') {
      transferred += qty;
      continue;
    }
    if (alloc.kind === '報廢' || alloc.kind === '耗損報廢') {
      scrapped += qty;
      continue;
    }

    if (isReturned) continue;

    if (alloc.kind === '借出') {
      lentOut += qty;
      if (alloc.dueReturnDate && alloc.dueReturnDate < today) {
        overdueLoanCount += 1;
      }
    } else {
      testing += qty;
      const isOngoingOrPending =
        alloc.verificationStatus === 'Ongoing' ||
        alloc.verificationStatus === '待測' ||
        (!alloc.verificationStatus && alloc.kind !== '其他');
      if (isOngoingOrPending) {
        activeTestingCount += 1;
      }
      if (alloc.dueReturnDate && alloc.dueReturnDate < today) {
        overdueLoanCount += 1;
      }
    }
  }

  const closedOut = stockedIn + transferred + scrapped;
  // 保留真實餘額（可能為負數），讓超額分配異常能清楚顯示而不是被夾為 0 隱藏。
  const onHand = total - lentOut - testing - closedOut;
  const overAllocated = onHand < 0;
  const accountSettled = lot.onAccount && total > 0 && closedOut >= total && !overAllocated;
  return {
    total,
    onHand,
    overAllocated,
    lentOut,
    testing,
    stockedIn,
    transferred,
    scrapped,
    closedOut,
    accountSettled,
    overdueLoanCount,
    activeTestingCount,
  };
}

/** 計算新增或編輯某筆流向紀錄時，該批樣品目前允許分配的最大顆數（上限 = 目前在手 + 編輯對象原本佔用的顆數）。 */
export function getMaxAllocatableQty(lot: SampleLot, editingAllocId?: string): number {
  const stock = computeSampleStock(lot, '');
  if (!editingAllocId) {
    return Math.max(0, stock.onHand);
  }
  const target = (lot.allocations ?? []).find((a) => a.id === editingAllocId);
  if (!target) return Math.max(0, stock.onHand);
  const occupiesStock = isClosedAllocationKind(target.kind) || !target.returnedAt;
  const currentOccupied = occupiesStock ? Math.max(0, Math.floor(Number(target.qty) || 0)) : 0;
  return Math.max(0, stock.onHand + currentOccupied);
}

export function isAllocationOverdue(alloc: SampleAllocation, today: string): boolean {
  if (alloc.returnedAt || isClosedAllocationKind(alloc.kind)) return false;
  return !!alloc.dueReturnDate && alloc.dueReturnDate < today;
}

export interface SampleSpecSyncEntry {
  ticketNo?: string;
  previousTicketNo?: string;
  verificationStatus?: SampleVerificationStatus;
}

function findTicketLineIndex(lines: string[], ticketNo: string): number {
  const target = ticketNo.trim().toLowerCase();
  if (!target) return -1;
  return lines.findIndex((l) => l.toLowerCase().includes(target));
}

function mergeTicketLineIntoNote(
  existingNote: string,
  ticketNo: string,
  previousTicketNo?: string,
): string {
  const cleanTicket = ticketNo.trim();
  const cleanPrev = previousTicketNo?.trim() ?? '';

  const lines = existingNote
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  if (!cleanTicket) {
    if (!cleanPrev) return existingNote;
    const prevIdx = findTicketLineIndex(lines, cleanPrev);
    if (prevIdx !== -1) lines.splice(prevIdx, 1);
    return lines.join('\n');
  }

  const prevIdx = cleanPrev ? findTicketLineIndex(lines, cleanPrev) : -1;
  const currIdx = findTicketLineIndex(lines, cleanTicket);

  if (prevIdx !== -1 && currIdx !== -1 && prevIdx !== currIdx) {
    lines[currIdx] = cleanTicket;
    lines.splice(prevIdx, 1);
  } else if (currIdx !== -1) {
    lines[currIdx] = cleanTicket;
  } else if (prevIdx !== -1) {
    lines[prevIdx] = cleanTicket;
  } else {
    lines.push(cleanTicket);
  }
  return lines.join('\n');
}

function mergeTextSpecLine(existingText: string, entry: SampleSpecSyncEntry): string {
  const ticket = entry.ticketNo?.trim() ?? '';
  const prevTicket = entry.previousTicketNo?.trim() ?? '';
  const status = entry.verificationStatus?.trim() ?? '';
  const line = [ticket, status].filter(Boolean).join(' ');

  const lines = existingText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  if (!line) {
    if (!prevTicket) return existingText;
    const prevIdx = findTicketLineIndex(lines, prevTicket);
    if (prevIdx !== -1) lines.splice(prevIdx, 1);
    return lines.join('\n');
  }

  const prevIdx = prevTicket ? findTicketLineIndex(lines, prevTicket) : -1;
  const currIdx = ticket ? findTicketLineIndex(lines, ticket) : -1;

  if (prevIdx !== -1 && currIdx !== -1 && prevIdx !== currIdx) {
    lines[currIdx] = line;
    lines.splice(prevIdx, 1);
  } else if (currIdx !== -1) {
    lines[currIdx] = line;
  } else if (prevIdx !== -1) {
    lines[prevIdx] = line;
  } else {
    lines.push(line);
  }
  return lines.join('\n');
}

/**
 * 將樣品送測紀錄非破壞性地自動合併至「專案總表」指定儲存格（只列驗證狀態 ＆ 測試單號）：
 * - 「驗證狀態」型別欄位：頂部更新驗證狀態，下方備註區僅列測試單號（保留既有其他單號，同單號或改名皆原地取代不重複）。
 * - 「文字」型別欄位：精簡列為「測試單號 驗證狀態」（行尾狀態字眼由總表自動渲染為彩色膠囊）。
 */
export function mergeSampleSyncIntoSpecValue(
  existingRaw: string | string[] | undefined,
  fieldType: SpecFieldType,
  entry: SampleSpecSyncEntry,
): string {
  if (fieldType === '驗證狀態') {
    const parsed = parseVerificationCell(existingRaw);
    const nextStatus = (entry.verificationStatus ?? parsed.status) as VerificationStatus | '';
    const nextNote =
      entry.ticketNo?.trim() || entry.previousTicketNo?.trim()
        ? mergeTicketLineIntoNote(parsed.note, entry.ticketNo ?? '', entry.previousTicketNo)
        : parsed.note;
    return formatVerificationCell(nextStatus, nextNote);
  }

  const existingText = stringifySpecValue(existingRaw);
  return mergeTextSpecLine(existingText, entry);
}

/**
 * 取得這批樣品目前的最新驗證狀態摘要（優先顯示進行中／失敗，其次最新送測紀錄狀態）。
 */
export function getLotVerificationHighlight(lot: SampleLot): SampleVerificationStatus | null {
  const withStatus = (lot.allocations ?? []).filter((a) => !!a.verificationStatus);
  if (withStatus.length === 0) return null;
  if (withStatus.some((a) => a.verificationStatus === 'FAIL')) return 'FAIL';
  if (withStatus.some((a) => a.verificationStatus === 'Ongoing')) return 'Ongoing';
  if (withStatus.some((a) => a.verificationStatus === '待測')) return '待測';
  if (withStatus.some((a) => a.verificationStatus === 'PASS')) return 'PASS';
  return withStatus[withStatus.length - 1].verificationStatus ?? null;
}

export interface SampleVerificationRow {
  id: string;
  lot: SampleLot;
  alloc: SampleAllocation;
  projectId?: string;
  projectLabel: string;
  programId?: string;
  programName?: string;
  specFieldLabel?: string;
  returned: boolean;
  overdue: boolean;
}

export interface VerificationKpiSummary {
  total: number;
  totalQty: number;
  activeCount: number; // Ongoing + 待測
  failCount: number;
  passCount: number;
  overdueCount: number;
  passRatePct: number | null; // 分母為有效已定案筆數（PASS + FAIL + Ongoing + 待測，排除 N/A）
}

function verificationStatusPriority(row: SampleVerificationRow): number {
  const status = row.alloc.verificationStatus;
  if (status === 'FAIL') return 0;
  if (row.overdue) return 1;
  if (status === 'Ongoing') return 2;
  if (status === '待測') return 3;
  if (!status) return 4;
  if (status === 'PASS') return 5;
  return 6; // N/A
}

/**
 * 將所有樣品批次底下的送測流向紀錄攤平為「樣品驗證進度」單一資料來源，
 * 預設依風險與進度排序（FAIL → 逾期未還 → Ongoing → 待測 → PASS → N/A，同級以送測日期新到舊）。
 */
export function flattenSampleVerificationRows(
  lots: SampleLot[],
  projectById: Map<string, Project>,
  programById: Map<string, Program>,
  specFieldById: Map<string, SpecFieldDef>,
  sheetNameById: Map<string, string>,
  fallbackSheetId: string | undefined,
  today: string,
): SampleVerificationRow[] {
  const rows: SampleVerificationRow[] = [];

  for (const lot of lots) {
    const project = lot.projectId ? projectById.get(lot.projectId) : undefined;
    const program = project?.programId ? programById.get(project.programId) : undefined;
    const projectLabel = project
      ? program
        ? `${program.name} · ${project.name}`
        : project.name
      : lot.pcbNo.trim()
        ? `未綁定專案 (PCB ${lot.pcbNo.trim()})`
        : '未綁定專案';

    for (const alloc of lot.allocations ?? []) {
      if (!isTestingAllocationKind(alloc.kind)) continue;
      const syncedField = alloc.specFieldId ? specFieldById.get(alloc.specFieldId) : undefined;
      const specFieldLabel = syncedField
        ? formatSpecFieldOptionLabel(
            sheetNameById.get(syncedField.sheetId ?? fallbackSheetId ?? '') ?? '專案總表',
            syncedField,
          )
        : undefined;

      rows.push({
        id: `${lot.id}::${alloc.id}`,
        lot,
        alloc,
        projectId: lot.projectId,
        projectLabel,
        programId: program?.id,
        programName: program?.name,
        specFieldLabel,
        returned: !!alloc.returnedAt,
        overdue: isAllocationOverdue(alloc, today),
      });
    }
  }

  rows.sort((a, b) => {
    const rankDiff = verificationStatusPriority(a) - verificationStatusPriority(b);
    if (rankDiff !== 0) return rankDiff;
    return (b.alloc.date ?? '').localeCompare(a.alloc.date ?? '');
  });

  return rows;
}

export function computeVerificationKpi(rows: SampleVerificationRow[]): VerificationKpiSummary {
  let totalQty = 0;
  let activeCount = 0;
  let failCount = 0;
  let passCount = 0;
  let overdueCount = 0;
  let validDenominator = 0;

  for (const row of rows) {
    totalQty += Math.max(0, Math.floor(Number(row.alloc.qty) || 0));
    if (row.overdue) overdueCount += 1;
    const st = row.alloc.verificationStatus;
    if (st === 'FAIL') {
      failCount += 1;
      validDenominator += 1;
    } else if (st === 'PASS') {
      passCount += 1;
      validDenominator += 1;
    } else if (st === 'Ongoing' || st === '待測') {
      activeCount += 1;
      validDenominator += 1;
    } else if (st !== 'N/A' && row.alloc.kind !== '其他') {
      activeCount += 1;
      validDenominator += 1;
    }
  }

  const passRatePct = validDenominator > 0 ? Math.round((passCount / validDenominator) * 100) : null;
  return {
    total: rows.length,
    totalQty,
    activeCount,
    failCount,
    passCount,
    overdueCount,
    passRatePct,
  };
}
