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
});
