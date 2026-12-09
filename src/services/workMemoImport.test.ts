import { describe, expect, it } from 'vitest';
import type { Program, Project, Task } from '../types';
import { DEFAULT_PROJECT_ID } from '../hooks/useProjects';
import { toProgramTaskProjectId } from './projectUtils';
import {
  buildMemoImportPlan,
  buildSyncMemoBatch,
  formatExternalRefBadge,
  parseWorkMemoMarkdown,
  suggestProjectIdForMemo,
} from './workMemoImport';

const SAMPLE_MD = `
# 工作備忘清單（wj_chang）

> **最後更新**：2026-12-07

## 短期｜待我處理（需要本人行動或回覆）

| # | 項目 | 來源 | 記錄日期 | 期限 | 狀態 |
| --- | --- | --- | --- | --- | --- |
| 100 | E28DC KIC 新組態：登記sample需求 | Mail Drew Chen | 2026-12-01 | 2026-12-04 | 工單待更新 |
| 127 | E28DC M.2 2280（Q2810284EAE4811G-NS）溫濕度測試掉碟 | Mail 彭鎮岳 | 2026-12-03 | — | 待處理 |

## 短期｜等對方回覆

| # | 項目 | 來源 | 記錄日期 | 期限 | 狀態 |
| --- | --- | --- | --- | --- | --- |
| 2 | DDR系統合併，比較範例給PM | 使用者留言 | 2026-11-18 | — | 待回覆 |

## 長期｜待我處理

| # | 項目 | 說明 | 來源 | 記錄日期 | 狀態 |
| --- | --- | --- | --- | --- | --- |
| 88 | Auto BOM改版需求與系統交接 | 浩任提供改版需求全文 | Mail＋Teams 吳浩任 | 2026-11-27 | 待處理 |

## 長期｜等對方回覆

| # | 項目 | 說明 | 來源 | 記錄日期 | 狀態 |
| --- | --- | --- | --- | --- | --- |
| 2 | S12板材疊構評估 | 負責人：士元 | 使用者留言 | 2026-11-18 | 已請士元追SI確認 |
`;

const programs: Program[] = [
  { id: 'pg-e28', name: 'E28' },
  { id: 'pg-s12', name: 'S12' },
  { id: 'pg-sys', name: '系統專案' },
  { id: 'pg-stale-empty', name: '呆滯顆粒' },
  { id: 'pg-stale-real', name: '呆滯顆粒' },
];

const projects: Project[] = [
  {
    id: 'p-fips',
    name: 'M.2 2280-D-M-H1-FIPS',
    productLine: 'Q2810284EAE4811G-NS',
    grade: 'DC',
    startDate: '2026-01-01',
    appliedTemplateId: '',
    status: '進行中',
    owner: '',
    notes: '',
    milestones: [],
    programId: 'pg-e28',
  },
  {
    id: 'p-e1s',
    name: '1U-short(E1.S)',
    productLine: 'Q2620284EAE8811H',
    grade: 'DC',
    startDate: '2026-01-01',
    appliedTemplateId: '',
    status: '進行中',
    owner: '',
    notes: '',
    milestones: [],
    programId: 'pg-e28',
  },
  {
    id: 'p-stale-item',
    name: 'Dell 拆解',
    productLine: '',
    grade: '',
    startDate: '2026-01-01',
    appliedTemplateId: '',
    status: '進行中',
    owner: '',
    notes: '',
    milestones: [],
    programId: 'pg-stale-real',
  },
];

describe('workMemoImport', () => {
  it('parses all four quadrants and disambiguates short #2 from long #2', () => {
    const parsed = parseWorkMemoMarkdown(SAMPLE_MD);

    expect(parsed.lastUpdated).toBe('2026-12-07');
    expect(parsed.sectionCount).toBe(4);
    expect(parsed.items).toHaveLength(5);

    const short100 = parsed.items.find((i) => i.externalRef === 'short:100');
    expect(short100).toMatchObject({
      displayRef: '#100',
      horizon: 'short',
      waitingOn: 'me',
      dueDate: '2026-12-04',
      recordedDate: '2026-12-01',
      source: 'Mail Drew Chen',
      notes: '工單待更新',
    });

    const short127 = parsed.items.find((i) => i.externalRef === 'short:127');
    expect(short127?.dueDate).toBeUndefined();
    expect(short127?.notes).toBeUndefined(); // skips redundant "待處理"

    const short2 = parsed.items.find((i) => i.externalRef === 'short:2');
    const long2 = parsed.items.find((i) => i.externalRef === 'long:2');
    expect(short2?.title).toContain('DDR系統合併');
    expect(short2?.horizon).toBe('short');
    expect(short2?.waitingOn).toBe('other');
    expect(long2?.title).toBe('S12板材疊構評估');
    expect(long2?.horizon).toBe('long');
    expect(long2?.waitingOn).toBe('other');
    expect(long2?.notes).toBe('負責人：士元\n進展：已請士元追SI確認');
  });

  it('auto-matches PCB board numbers, spec prefixes, programs, and non-empty duplicate programs', () => {
    expect(
      suggestProjectIdForMemo(
        { title: 'E28DC M.2 2280（Q2810284EAE4811G-NS）溫濕度測試掉碟' },
        projects,
        programs
      ).projectId
    ).toBe('p-fips');

    expect(
      suggestProjectIdForMemo(
        { title: '提供Dell E28DC E1.S 2TB台灣板策備BOM（18-Q262000002）' },
        projects,
        programs
      ).projectId
    ).toBe('p-e1s');

    expect(
      suggestProjectIdForMemo({ title: 'S12板材疊構評估' }, projects, programs).projectId
    ).toBe(toProgramTaskProjectId('pg-s12'));

    expect(
      suggestProjectIdForMemo({ title: 'Auto BOM改版需求與系統交接' }, projects, programs).projectId
    ).toBe(toProgramTaskProjectId('pg-sys'));

    expect(
      suggestProjectIdForMemo({ title: 'PCB呆滯報廢 待主管確認' }, projects, programs).projectId
    ).toBe(toProgramTaskProjectId('pg-stale-real'));

    expect(
      suggestProjectIdForMemo({ title: '回覆金恩緯：SSV9完成時間' }, projects, programs).projectId
    ).toBe(DEFAULT_PROJECT_ID);
  });

  it('plans incremental sync preserving user projectId while updating waitingOn/notes and surfacing missing tasks', () => {
    const parsed = parseWorkMemoMarkdown(SAMPLE_MD);
    const existingTasks: Task[] = [
      {
        id: 'existing-100',
        projectId: 'p-e1s', // user manually assigned to a specific project
        title: 'E28DC KIC 新組態：登記sample需求',
        status: '進行中',
        horizon: 'short',
        waitingOn: 'other', // moved back to 'me' in new MD
        dueDate: '2026-12-04',
        notes: '舊進展',
        source: 'Mail Drew Chen',
        recordedDate: '2026-12-01',
        externalRef: 'short:100',
        followUpDate: '2026-12-05',
      },
      {
        id: 'existing-127',
        projectId: 'p-fips',
        title: 'E28DC M.2 2280（Q2810284EAE4811G-NS）溫濕度測試掉碟',
        status: '待辦',
        horizon: 'short',
        waitingOn: 'me',
        source: 'Mail 彭鎮岳',
        recordedDate: '2026-12-03',
        externalRef: 'short:127',
      },
      {
        id: 'existing-removed',
        projectId: DEFAULT_PROJECT_ID,
        title: '已從新版 MD 結案移除的項目',
        status: '待辦',
        externalRef: 'short:999',
      },
    ];

    const plan = buildMemoImportPlan(parsed.items, existingTasks, projects, programs);

    expect(plan.unchangedCount).toBe(1); // short:127 unchanged
    expect(plan.updateItems).toHaveLength(1);
    expect(plan.updateItems[0].taskId).toBe('existing-100');
    expect(plan.updateItems[0].projectId).toBe('p-e1s'); // preserved user classification
    expect(plan.updateItems[0].patch).toMatchObject({
      waitingOn: 'me',
      notes: '工單待更新',
    });
    expect(plan.updateItems[0].changes).toContain('球權→待我處理');
    expect(plan.updateItems[0].changes).toContain('進展備註');

    expect(plan.createItems).toHaveLength(3); // short:2, long:88, long:2
    expect(plan.missingTasks).toHaveLength(1);
    expect(plan.missingTasks[0].taskId).toBe('existing-removed');
    expect(plan.missingTasks[0].selected).toBe(false);

    // User ticks missing task to mark done
    plan.missingTasks[0].selected = true;
    const batch = buildSyncMemoBatch(plan);
    expect(batch.toCreate).toHaveLength(3);
    expect(batch.toUpdate).toHaveLength(1);
    expect(batch.toUpdate[0].patch.projectId).toBeUndefined(); // unchanged, not overwritten
    expect(batch.toCompleteIds).toEqual(['existing-removed']);
  });

  it('formats external ref badges cleanly', () => {
    expect(formatExternalRefBadge('short:100')).toBe('#100');
    expect(formatExternalRefBadge('long:2')).toBe('#L2');
    expect(formatExternalRefBadge('short:title:abc')).toBeUndefined();
  });

  it('parses daily delta format (今日新增 / 項目進展 / 已移除) and avoids false missing tasks', () => {
    const DELTA_MD = `
# 工作備忘每日異動（wj_chang）

> **掃描範圍**：2026-12-08 18:00 ～ 2026-12-09 18:00
> **產出時間**：2026-12-09 18:36

## 今日新增

| # | 項目 | 來源 | 記錄日期 | 期限 | 狀態 | 分類 |
| --- | --- | --- | --- | --- | --- | --- |
| 150 | 簽核樣品投產確認單N2612034 | Teams Cherry Yu | 2026-12-09 | — | 待處理（浩任12/9轉知：回本人身上） | 短期・待我處理 |
| 157 | 生管工單異常608-261120001 | Mail 周立穎 | 2026-12-09 | 2026-12-11 | Eileen 12/9交期改壓12/11 | 短期・等對方回覆 |

## 項目進展（狀態更新）

| # | 項目 | 分類 | 最新狀態 |
| --- | --- | --- | --- |
| 2 | DDR系統：合併比較範例給PM | 短期・待我處理（自「等對方回覆」移入） | Jimmy 12/9提出新方案，待本人回覆 |
| 1 | DCN TP系統調整 | 長期・等對方回覆 | E2611061-01驗收人簽核中（12/9更新） |

## 已移除（結案）

| # | 項目 | 原分類 | 結案依據 |
| --- | --- | --- | --- |
| 132 | 提供E28DC U.2 PCB TDR report | 短期・等對方回覆 | 舊制建議結案轉結案 |
| 135 | E28 U.2 首次打件技轉會議 | 短期・等對方回覆 | 舊制建議結案轉結案 |
`;

    const parsed = parseWorkMemoMarkdown(DELTA_MD);
    expect(parsed.mode).toBe('delta');
    expect(parsed.lastUpdated).toBe('2026-12-09');
    expect(parsed.sectionCount).toBe(3);
    expect(parsed.items).toHaveLength(4);
    expect(parsed.removedItems).toHaveLength(2);

    // Must ignore parenthetical "(自「等對方回覆」移入)" and classify as waitingOn: 'me'
    const short2 = parsed.items.find((i) => i.externalRef === 'short:2');
    expect(short2).toMatchObject({
      horizon: 'short',
      waitingOn: 'me',
      statusOnly: true,
    });

    const long1 = parsed.items.find((i) => i.externalRef === 'long:1');
    expect(long1).toMatchObject({
      displayRef: '#L1',
      horizon: 'long',
      waitingOn: 'other',
      statusOnly: true,
    });

    const existingTasks: Task[] = [
      {
        id: 't-short-2',
        projectId: toProgramTaskProjectId('pg-sys'),
        title: 'DDR系統：合併比較範例給PM',
        status: '進行中',
        horizon: 'short',
        waitingOn: 'other',
        notes: '舊進展',
        externalRef: 'short:2',
      },
      {
        id: 't-long-1',
        projectId: toProgramTaskProjectId('pg-sys'),
        title: 'DCN TP系統調整',
        status: '進行中',
        horizon: 'long',
        waitingOn: 'other',
        notes: 'MIS已回覆可行\n進展：舊進度',
        externalRef: 'long:1',
      },
      {
        id: 't-untouched',
        projectId: DEFAULT_PROJECT_ID,
        title: '其他未出現在今日異動中的既有任務',
        status: '待辦',
        externalRef: 'short:99',
      },
      {
        id: 't-removed-open',
        projectId: DEFAULT_PROJECT_ID,
        title: '提供E28DC U.2 PCB TDR report',
        status: '進行中',
        externalRef: 'short:132',
      },
      {
        id: 't-removed-already-done',
        projectId: DEFAULT_PROJECT_ID,
        title: 'E28 U.2 首次打件技轉會議',
        status: '已完成',
        externalRef: 'short:135',
      },
    ];

    const plan = buildMemoImportPlan(parsed.items, existingTasks, projects, programs, {
      mode: parsed.mode,
      removedItems: parsed.removedItems,
    });

    expect(plan.mode).toBe('delta');
    expect(plan.createItems).toHaveLength(2); // #150, #157
    expect(plan.updateItems).toHaveLength(2); // #2, #L1

    const updateLong1 = plan.updateItems.find((u) => u.taskId === 't-long-1');
    // Must preserve original "說明" before "\n進展："
    expect(updateLong1?.patch.notes).toBe('MIS已回覆可行\n進展：E2611061-01驗收人簽核中（12/9更新）');

    const updateShort2 = plan.updateItems.find((u) => u.taskId === 't-short-2');
    expect(updateShort2?.patch.waitingOn).toBe('me');
    expect(updateShort2?.changes).toContain('球權→待我處理');

    // Only explicitly removed & still-open #132 appears in missingTasks; #99 is untouched and #135 is already done
    expect(plan.missingTasks).toHaveLength(1);
    expect(plan.missingTasks[0]).toMatchObject({
      taskId: 't-removed-open',
      selected: true,
      displayRef: '#132',
      reason: '舊制建議結案轉結案',
    });
    expect(plan.unchangedCount).toBe(1); // #135 already completed
  });

  it('tolerates bold cells, #/L-prefixed numbers, date timestamps, and empty placeholder rows', () => {
    const LOOSE_DELTA = `
# 每日異動

### 新增項目
| 編號 | 任務名稱 | 類別 | 到期日 | 進度 |
| - | - | - | - | - |
| **#160** | 確認板材規格 | **短期｜等對方** | 2026/12/15 18:00 | 等待廠商回覆 |
| #L5 | 系統長期重構 | 等對方 | — | 評估中 |

### 已結案
| No. | 項目 | 原分類 | 移除原因 |
| - | - | - | - |
| — | （無） | — | — |
`;
    const parsed = parseWorkMemoMarkdown(LOOSE_DELTA);
    expect(parsed.mode).toBe('delta');
    expect(parsed.items).toHaveLength(2);
    expect(parsed.removedItems).toHaveLength(0);

    expect(parsed.items[0]).toMatchObject({
      externalRef: 'short:160',
      displayRef: '#160',
      horizon: 'short',
      waitingOn: 'other',
      dueDate: '2026-12-15',
      notes: '等待廠商回覆',
    });
    expect(parsed.items[1]).toMatchObject({
      externalRef: 'long:5',
      displayRef: '#L5',
      horizon: 'long',
      waitingOn: 'other',
    });
  });

  it('matches existing tasks by title even when # column is omitted in delta MD', () => {
    const NO_NUM_DELTA = `
## 項目進展（狀態更新）
| 項目 | 分類 | 最新狀態 |
| --- | --- | --- |
| DCN TP系統調整 | 長期・等對方回覆 | 12/10 最新進度 |

## 已移除（結案）
| 項目 | 原分類 | 結案依據 |
| --- | --- | --- |
| 提供E28DC U.2 PCB TDR report | 短期・等對方回覆 | 已完成 |
`;
    const parsed = parseWorkMemoMarkdown(NO_NUM_DELTA);
    const existingTasks: Task[] = [
      {
        id: 't-1',
        projectId: toProgramTaskProjectId('pg-sys'),
        title: 'DCN TP系統調整',
        status: '進行中',
        horizon: 'long',
        waitingOn: 'other',
        notes: '原說明\n進展：舊進度',
        externalRef: 'long:1',
      },
      {
        id: 't-2',
        projectId: DEFAULT_PROJECT_ID,
        title: '提供E28DC U.2 PCB TDR report',
        status: '進行中',
        externalRef: 'short:132',
      },
    ];

    const plan = buildMemoImportPlan(parsed.items, existingTasks, projects, programs, {
      mode: parsed.mode,
      removedItems: parsed.removedItems,
    });

    expect(plan.createItems).toHaveLength(0);
    expect(plan.updateItems).toHaveLength(1);
    expect(plan.updateItems[0].taskId).toBe('t-1');
    expect(plan.updateItems[0].patch.notes).toBe('原說明\n進展：12/10 最新進度');
    expect(plan.missingTasks).toHaveLength(1);
    expect(plan.missingTasks[0].taskId).toBe('t-2');
  });
});
