import { describe, expect, it } from 'vitest';
import type { SampleLot } from '../types';
import {
  computeSampleStock,
  computeVerificationKpi,
  flattenSampleVerificationRows,
  getMaxAllocatableQty,
  mergeSampleSyncIntoSpecValue,
} from './sampleUtils';

function makeLot(overrides: Partial<SampleLot> = {}): SampleLot {
  return {
    id: 'lot-1',
    projectId: 'p-1',
    pcbNo: 'Q3010284',
    bomPartNo: '18-Q280000000',
    requisitionNo: 'REQ-20261211',
    capacity: '1TB',
    vendor: '健鼎',
    totalQty: 10,
    onAccount: true,
    note: '',
    allocations: [],
    createdAt: '2026-12-11T00:00:00.000Z',
    updatedAt: '2026-12-11T00:00:00.000Z',
    ...overrides,
  };
}

describe('sampleUtils', () => {
  it('computes on-hand, lent-out, testing, scrapped, and overdue loan counts accurately (including new & legacy kinds)', () => {
    const lot = makeLot({
      totalQty: 12,
      allocations: [
        { id: 'a1', kind: '借出', qty: 2, recipient: 'FAE 小王', date: '2026-12-01', dueReturnDate: '2026-12-05' },
        { id: 'a2', kind: '借出', qty: 1, recipient: 'RD', date: '2026-12-01', returnedAt: '2026-12-04' },
        { id: 'a3', kind: 'Thermal shock', qty: 2, recipient: '環測室', date: '2026-12-02', ticketNo: 'REL2607035', verificationStatus: 'Ongoing' },
        { id: 'a3b', kind: '送環測', qty: 1, recipient: '舊版環測', date: '2026-12-02', ticketNo: 'REL2607001', verificationStatus: 'PASS' },
        { id: 'a3c', kind: '其他', qty: 1, recipient: '客戶確認', date: '2026-12-02' },
        { id: 'a4', kind: '入庫', qty: 1, recipient: '樣品倉', date: '2026-12-03', ticketNo: 'IN001' },
        { id: 'a5', kind: '轉帳他人', qty: 1, recipient: 'PM Alex', date: '2026-12-03', ticketNo: 'TR001' },
        { id: 'a6', kind: '報廢', qty: 1, recipient: '測試燒毀', date: '2026-12-03' },
        { id: 'a7', kind: '耗損報廢', qty: 1, recipient: '舊版報廢', date: '2026-12-03' },
      ],
    });

    const summary = computeSampleStock(lot, '2026-12-11');
    expect(summary).toEqual({
      total: 12,
      onHand: 2, // 12 - 2(lent) - 4(testing: Thermal shock 2 + legacy 送環測 1 + 其他 1) - 4(stockedIn 1 + transferred 1 + scrapped 2)
      overAllocated: false,
      lentOut: 2,
      testing: 4,
      stockedIn: 1,
      transferred: 1,
      scrapped: 2,
      closedOut: 4,
      accountSettled: false,
      overdueLoanCount: 1,
      activeTestingCount: 1, // 僅 Thermal shock(Ongoing)，不含 PASS 與無狀態的「其他」
    });

    // 全部領料都已入庫／轉帳／報廢 → 自動判讀已銷帳
    const settledLot = makeLot({
      totalQty: 5,
      onAccount: true,
      allocations: [
        { id: 's1', kind: '轉帳他人', qty: 3, recipient: 'RD', date: '2026-12-10' },
        { id: 's2', kind: '報廢', qty: 2, recipient: '破壞性測試', date: '2026-12-10' },
      ],
    });
    expect(computeSampleStock(settledLot, '2026-12-11').accountSettled).toBe(true);
    expect(computeSampleStock(settledLot, '2026-12-11').onHand).toBe(0);
  });

  it('merges sample sync entries non-destructively with status & ticket no only', () => {
    // 1) 驗證狀態欄：保留既有單號 REL2607001，新增 REL2607035 並更新頂部狀態（不塞容量或測項）
    const first = mergeSampleSyncIntoSpecValue('PASS\nREL2607001', '驗證狀態', {
      ticketNo: 'REL2607035',
      verificationStatus: 'Ongoing',
    });
    expect(first).toBe('Ongoing\nREL2607001\nREL2607035');

    // 2) 同單號再更新為 PASS：只更新頂部狀態，不重複列出單號
    const updated = mergeSampleSyncIntoSpecValue(first, '驗證狀態', {
      ticketNo: 'REL2607035',
      verificationStatus: 'PASS',
    });
    expect(updated).toBe('PASS\nREL2607001\nREL2607035');

    // 3) 舊格式既有行同單號更新時，自動精簡為純測試單號
    const normalized = mergeSampleSyncIntoSpecValue('Ongoing\n512GB REAAA 溫濕度 Ongoing', '驗證狀態', {
      ticketNo: 'REAAA',
      verificationStatus: 'PASS',
    });
    expect(normalized).toBe('PASS\nREAAA');

    // 4) 改寫既有測試單號（REAAA -> REKK）：原地取代，不會殘留舊單號或逐字疊加
    const renamed = mergeSampleSyncIntoSpecValue('Ongoing\nREL2607001\nREAAA', '驗證狀態', {
      ticketNo: 'REKK',
      previousTicketNo: 'REAAA',
      verificationStatus: 'Ongoing',
    });
    expect(renamed).toBe('Ongoing\nREL2607001\nREKK');

    // 5) 清空測試單號（REKK -> ''）：移除舊單號列，保留其他單號與狀態
    const cleared = mergeSampleSyncIntoSpecValue(renamed, '驗證狀態', {
      ticketNo: '',
      previousTicketNo: 'REKK',
      verificationStatus: 'Ongoing',
    });
    expect(cleared).toBe('Ongoing\nREL2607001');

    // 6) 文字型別欄位：保留既有手動備註，僅列「測試單號 驗證狀態」
    const textFirst = mergeSampleSyncIntoSpecValue('手動備註', '文字', {
      ticketNo: 'T1553',
      verificationStatus: 'Ongoing',
    });
    expect(textFirst).toBe('手動備註\nT1553 Ongoing');

    const textUpdated = mergeSampleSyncIntoSpecValue(textFirst, '文字', {
      ticketNo: 'T1553',
      verificationStatus: 'PASS',
    });
    expect(textUpdated).toBe('手動備註\nT1553 PASS');
  });

  it('preserves negative onHand for over-allocated lots and computes max allocatable quantities accurately', () => {
    const normalLot = makeLot({
      totalQty: 5,
      allocations: [
        { id: 'a1', kind: '借出', qty: 3, recipient: 'FAE', date: '2026-12-10' },
        { id: 'a2', kind: '借出', qty: 2, recipient: 'RD', date: '2026-12-09', returnedAt: '2026-12-10' },
      ],
    });
    expect(getMaxAllocatableQty(normalLot)).toBe(2); // 5 - 3
    expect(getMaxAllocatableQty(normalLot, 'a1')).toBe(5); // 2 + 3
    expect(getMaxAllocatableQty(normalLot, 'a2')).toBe(2); // returned alloc doesn't occupy stock

    const overLot = makeLot({
      totalQty: 5,
      onAccount: true,
      allocations: [
        { id: 'o1', kind: '環測', qty: 99, recipient: '環測室', date: '2026-12-10' },
      ],
    });
    const overStock = computeSampleStock(overLot, '2026-12-11');
    expect(overStock.onHand).toBe(-94);
    expect(overStock.overAllocated).toBe(true);
    expect(overStock.accountSettled).toBe(false);
    expect(getMaxAllocatableQty(overLot)).toBe(0);
  });

  it('flattens only testing allocations for verification view, prioritizes FAIL/overdue, and computes KPI pass rate', () => {
    const lot = makeLot({
      totalQty: 10,
      allocations: [
        { id: 'loan', kind: '借出', qty: 1, recipient: 'RD', date: '2026-12-10' },
        { id: 'pass-1', kind: 'PCBA Qual', qty: 2, recipient: '產工', date: '2026-12-12', ticketNo: 'T1001', verificationStatus: 'PASS' },
        { id: 'fail-1', kind: '環測', qty: 2, recipient: '環測室', date: '2026-12-08', ticketNo: 'REL001', verificationStatus: 'FAIL', specFieldId: 'f-env' },
        { id: 'ongoing-1', kind: 'Thermal shock', qty: 2, recipient: '可靠度', date: '2026-12-11', ticketNo: 'REL002', verificationStatus: 'Ongoing', dueReturnDate: '2026-12-09' },
        { id: 'na-1', kind: '安規', qty: 1, recipient: '安規室', date: '2026-12-05', verificationStatus: 'N/A' },
      ],
    });

    const rows = flattenSampleVerificationRows(
      [lot],
      new Map([['p-1', { id: 'p-1', name: 'M.2 2280', programId: 'pg-1' } as never]]),
      new Map([['pg-1', { id: 'pg-1', name: 'E28' }]]),
      new Map([['f-env', { id: 'f-env', label: '環測', group: '可靠度', type: '驗證狀態', order: 0, sheetId: 's1' }]]),
      new Map([['s1', '驗證需求']]),
      's1',
      '2026-12-14',
    );

    expect(rows.map((r) => r.alloc.id)).toEqual(['fail-1', 'ongoing-1', 'pass-1', 'na-1']);
    expect(rows[0].specFieldLabel).toBe('驗證需求 / 可靠度 · 環測');
    expect(rows[1].overdue).toBe(true);

    const kpi = computeVerificationKpi(rows);
    expect(kpi).toEqual({
      total: 4,
      totalQty: 7,
      activeCount: 1,
      failCount: 1,
      passCount: 1,
      overdueCount: 1,
      passRatePct: 33, // 1 PASS / (1 FAIL + 1 PASS + 1 Ongoing)，排除 N/A
    });
  });
});
