import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { useProjects } from '../hooks/useProjects';
import type { usePrograms } from '../hooks/usePrograms';
import type { useSpecFields } from '../hooks/useSpecFields';
import type { useSamples } from '../hooks/useSamples';
import type { SampleLot } from '../types';
import Samples from './Samples';

function makeApis(initialLots: SampleLot[]) {
  let lots = initialLots;
  const addLot = vi.fn(() => 'lot-new');
  const updateLot = vi.fn();
  const deleteLot = vi.fn();
  const addAllocation = vi.fn((_lotId, input) => ({ id: 'alloc-new', ...input }));
  const updateAllocation = vi.fn();
  const toggleReturnAllocation = vi.fn();
  const deleteAllocation = vi.fn();
  const updateProject = vi.fn();

  const samplesApi = {
    lots,
    addLot,
    updateLot,
    deleteLot,
    addAllocation,
    updateAllocation,
    toggleReturnAllocation,
    deleteAllocation,
    unlinkProject: vi.fn(),
  } as unknown as ReturnType<typeof useSamples>;

  const projectsApi = {
    projects: [
      {
        id: 'p-1',
        name: 'M.2 2280-D-M-H1',
        productLine: 'Q3010284',
        grade: 'DC',
        startDate: '2026-12-01',
        appliedTemplateId: '',
        status: '進行中' as const,
        owner: 'Rita',
        notes: '',
        programId: 'pg-e28',
        milestones: [],
        specValues: {
          'f-env': 'PASS\nREL2607001',
        },
      },
    ],
    updateProject,
  } as unknown as ReturnType<typeof useProjects>;

  const programsApi = {
    programs: [{ id: 'pg-e28', name: 'E28' }],
  } as unknown as ReturnType<typeof usePrograms>;

  const specFieldsApi = {
    sheets: [{ id: 's-1', name: '驗證需求' }],
    fields: [{ id: 'f-env', label: '環測', group: 'AML01', type: '驗證狀態' as const, order: 0, sheetId: 's-1' }],
  } as unknown as ReturnType<typeof useSpecFields>;

  return {
    samplesApi,
    projectsApi,
    programsApi,
    specFieldsApi,
    addLot,
    addAllocation,
    updateAllocation,
    toggleReturnAllocation,
    updateProject,
  };
}

describe('Samples view', () => {
  afterEach(cleanup);

  it('displays BOM part no & requisition no, computes live stock, and auto-syncs testing status to SpecMatrix', () => {
    const lot: SampleLot = {
      id: 'lot-1',
      projectId: 'p-1',
      pcbNo: 'Q3010284',
      bomPartNo: '18-Q280000000',
      requisitionNo: 'MR2612001',
      capacity: '1TB',
      vendor: '健鼎',
      totalQty: 10,
      onAccount: true,
      note: '',
      allocations: [
        {
          id: 'a-1',
          kind: '送環測',
          qty: 3,
          recipient: '環測室',
          date: '2026-12-10',
          ticketNo: 'REL2607035',
          verificationStatus: 'Ongoing',
          specFieldId: 'f-env',
        },
      ],
      createdAt: '2026-12-10T00:00:00.000Z',
      updatedAt: '2026-12-10T00:00:00.000Z',
    };

    const { samplesApi, projectsApi, programsApi, specFieldsApi, updateAllocation, updateProject } =
      makeApis([lot]);

    render(
      <Samples
        samplesApi={samplesApi}
        projectsApi={projectsApi}
        programsApi={programsApi}
        specFieldsApi={specFieldsApi}
        onOpenProject={vi.fn()}
      />,
    );

    // 列表以領料單號 (RC) 與 BOM 料號為主欄，專案資訊為次要輔助，並自動計算在手數量（10 - 3 = 7）
    expect(screen.getByText('領料單號 (RC)')).toBeTruthy();
    expect(screen.getByText('BOM 料號')).toBeTruthy();
    expect(screen.getByText('18-Q280000000')).toBeTruthy();
    expect(screen.getByText('MR2612001')).toBeTruthy();
    expect(screen.getByTitle('E28 · M.2 2280-D-M-H1')).toBeTruthy();
    expect(screen.getByText('目前在手 7 顆', { exact: false })).toBeTruthy();

    // 點擊批次列開啟右側詳情抽屜：基本資料預設精簡摘要卡，既有流向紀錄預設折疊，點「新增流向」才展開新增表單
    fireEvent.click(screen.getByText('MR2612001'));
    expect(screen.getByRole('dialog', { name: '樣品詳情' })).toBeTruthy();
    expect(screen.getByRole('button', { name: '編輯資料' })).toBeTruthy();
    expect(screen.getByTitle('驗證需求 / AML01 · 環測')).toBeTruthy();
    expect(screen.queryByLabelText('單號 環測室')).toBeNull();
    expect(screen.queryByLabelText('新增送測單號')).toBeNull();

    // 展開「新增流向」表單：顯示分群後的新版 9 種流向按鈕
    fireEvent.click(screen.getByRole('button', { name: /新增流向/ }));
    for (const kindLabel of [
      'PCBA QUAL',
      'Reliability',
      'Thermal shock',
      '安規',
      'FAE',
      '借出',
      '轉帳他人',
      '報廢',
      '其他',
    ]) {
      expect(screen.getByRole('button', { name: kindLabel })).toBeTruthy();
    }

    // 僅 PCBA QUAL / Reliability / Thermal shock 顯示測試單號；安規／FAE／其他不顯示測試單號但維持驗證欄位
    expect(screen.getByLabelText('新增送測單號')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: '安規' }));
    expect(screen.queryByLabelText('新增送測單號')).toBeNull();
    expect(screen.getByLabelText('新增測項')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Reliability' }));
    expect(screen.getByLabelText('新增送測單號')).toBeTruthy();

    // 送測類對象為選填：即使不填對象與測試單號也能直接送出，並支援一鍵快選同步總表欄位
    const addRecordBtn = screen.getByRole('button', { name: /新增紀錄/ }) as HTMLButtonElement;
    expect(addRecordBtn.disabled).toBe(false);
    const quickSyncChip = screen.getByRole('button', { name: 'AML01 · 環測' });
    fireEvent.click(quickSyncChip);
    expect((screen.getByLabelText('新增同步總表欄位') as HTMLSelectElement).value).toBe('f-env');

    // 切換到非送測流向（如借出）：對象為必填，未填時停用送出並提示缺欄，填對象後即可送出
    fireEvent.click(screen.getByRole('button', { name: '借出' }));
    expect(addRecordBtn.disabled).toBe(true);
    expect(screen.getByText(/尚缺必填欄位/)).toBeTruthy();
    fireEvent.change(screen.getByLabelText('新增流向對象'), { target: { value: 'RD 小王' } });
    expect(addRecordBtn.disabled).toBe(false);

    // 點擊流向卡片展開編輯後，可修改類別、數量、對象、日期、預計歸還日與驗證狀態
    fireEvent.click(screen.getByText('環測室'));
    expect(screen.getByLabelText('流向類別 環測室')).toBeTruthy();
    expect(screen.getByLabelText('數量 環測室')).toBeTruthy();
    expect(screen.getByLabelText('對象 環測室')).toBeTruthy();
    expect(screen.getByLabelText('日期 環測室')).toBeTruthy();
    expect(screen.getByLabelText('預計歸還日 環測室')).toBeTruthy();
    expect(screen.getByLabelText('單號 環測室')).toBeTruthy();

    // 修改數量與類別
    fireEvent.change(screen.getByLabelText('數量 環測室'), { target: { value: '4' } });
    expect(updateAllocation).toHaveBeenCalledWith('lot-1', 'a-1', { qty: 4 });

    fireEvent.change(screen.getByLabelText('流向類別 環測室'), { target: { value: 'Thermal shock' } });
    expect(updateAllocation).toHaveBeenCalledWith('lot-1', 'a-1', { kind: 'Thermal shock' });

    // 單號逐字輸入時不會每按一鍵就同步總表（避免產生 R / RE / REK / REKK 殘影）
    const ticketInput = screen.getByLabelText('單號 環測室');
    fireEvent.focus(ticketInput);
    fireEvent.change(ticketInput, { target: { value: 'R' } });
    fireEvent.change(ticketInput, { target: { value: 'RE' } });
    fireEvent.change(ticketInput, { target: { value: 'REKK' } });
    expect(updateProject).not.toHaveBeenCalled();

    // 將送測狀態改為 PASS -> 自動非破壞性同步至專案總表（僅列驗證狀態與測試單號）
    const passButtons = screen.getAllByRole('button', { name: 'PASS' });
    fireEvent.click(passButtons[0]);

    expect(updateAllocation).toHaveBeenCalledWith('lot-1', 'a-1', { verificationStatus: 'PASS' });
    expect(updateProject).toHaveBeenCalledWith('p-1', {
      specValues: {
        'f-env': 'PASS\nREL2607001\nREL2607035',
      },
    });
  });

  it('creates a new sample lot with BOM part no and requisition no via modal', () => {
    const { samplesApi, projectsApi, programsApi, specFieldsApi, addLot } = makeApis([]);

    render(
      <Samples
        samplesApi={samplesApi}
        projectsApi={projectsApi}
        programsApi={programsApi}
        specFieldsApi={specFieldsApi}
        onOpenProject={vi.fn()}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: /新增樣品批次/ }));
    expect(screen.getByRole('dialog', { name: '新增樣品批次' })).toBeTruthy();

    fireEvent.change(screen.getByLabelText('新樣品歸屬專案'), { target: { value: 'p-1' } });
    fireEvent.change(screen.getByLabelText('新樣品BOM料號'), { target: { value: '18-Q280000099' } });
    fireEvent.change(screen.getByLabelText('新樣品領料單號'), { target: { value: 'MR2612099' } });
    fireEvent.click(screen.getByRole('button', { name: '2TB' }));
    fireEvent.click(screen.getByRole('button', { name: '燿華' }));
    fireEvent.change(screen.getByLabelText('新樣品領料總數'), { target: { value: '8' } });

    fireEvent.click(screen.getByRole('button', { name: '建立樣品批次' }));

    expect(addLot).toHaveBeenCalledWith(expect.objectContaining({
      projectId: 'p-1',
      pcbNo: 'Q3010284',
      bomPartNo: '18-Q280000099',
      requisitionNo: 'MR2612099',
      capacity: '2TB',
      vendor: '燿華',
      totalQty: 8,
      onAccount: true,
    }));
  });

  it('blocks over-allocated new/edited sample allocations and flags negative on-hand anomaly', () => {
    const lotWithFive: SampleLot = {
      id: 'lot-five',
      projectId: 'p-1',
      pcbNo: 'Q3010284',
      bomPartNo: '18-Q280000005',
      requisitionNo: 'RC2612005',
      capacity: '1TB',
      vendor: '健鼎',
      totalQty: 5,
      onAccount: true,
      note: '',
      allocations: [],
      createdAt: '2026-12-13T00:00:00.000Z',
      updatedAt: '2026-12-13T00:00:00.000Z',
    };
    const overAllocatedLot: SampleLot = {
      ...lotWithFive,
      id: 'lot-over',
      requisitionNo: 'RC2612099',
      allocations: [
        { id: 'a-over', kind: '環測', qty: 99, recipient: '環測室', date: '2026-12-13', verificationStatus: 'Ongoing' },
      ],
    };

    const { samplesApi, projectsApi, programsApi, specFieldsApi, addAllocation } = makeApis([
      lotWithFive,
      overAllocatedLot,
    ]);

    render(
      <Samples
        samplesApi={samplesApi}
        projectsApi={projectsApi}
        programsApi={programsApi}
        specFieldsApi={specFieldsApi}
        onOpenProject={vi.fn()}
      />,
    );

    // 列表上直接顯示超額異常與真實負數 -94
    expect(screen.getByText('超額異常 1 批')).toBeTruthy();
    expect(screen.getByText('超額異常')).toBeTruthy();
    expect(screen.getByText('-94')).toBeTruthy();

    // 開啟領料 5 顆的批次，嘗試送測 99 顆 -> 被阻擋且顯示錯誤警告
    fireEvent.click(screen.getByText('RC2612005'));
    fireEvent.change(screen.getByLabelText('新增流向顆數'), { target: { value: '99' } });
    fireEvent.change(screen.getByLabelText('新增流向對象'), { target: { value: '環測室' } });

    expect(screen.getByText(/超過可用在手上限（目前最多可分配 5 顆）/)).toBeTruthy();
    const submitBtn = screen.getByRole('button', { name: /新增紀錄/ }) as HTMLButtonElement;
    expect(submitBtn.disabled).toBe(true);
    fireEvent.click(submitBtn);
    expect(addAllocation).not.toHaveBeenCalled();
  });

  it('switches to 驗證進度 tab, supports inline status sync to SpecMatrix, return toggle, grouping, and focused drawer open', () => {
    const lot: SampleLot = {
      id: 'lot-ver',
      projectId: 'p-1',
      pcbNo: 'Q3010284',
      bomPartNo: '18-Q280000010',
      requisitionNo: 'RC2612010',
      capacity: '1TB',
      vendor: '健鼎',
      totalQty: 10,
      onAccount: true,
      note: '',
      allocations: [
        {
          id: 'a-loan',
          kind: '借出',
          qty: 1,
          recipient: 'RD 小張',
          date: '2026-12-10',
        },
        {
          id: 'a-test',
          kind: '環測',
          qty: 3,
          recipient: '環測室',
          date: '2026-12-11',
          ticketNo: 'REL2612888',
          testItem: '溫濕度 85/85',
          verificationStatus: 'Ongoing',
          specFieldId: 'f-env',
        },
      ],
      createdAt: '2026-12-10T00:00:00.000Z',
      updatedAt: '2026-12-11T00:00:00.000Z',
    };

    const {
      samplesApi,
      projectsApi,
      programsApi,
      specFieldsApi,
      updateAllocation,
      toggleReturnAllocation,
      updateProject,
    } = makeApis([lot]);

    render(
      <Samples
        samplesApi={samplesApi}
        projectsApi={projectsApi}
        programsApi={programsApi}
        specFieldsApi={specFieldsApi}
        onOpenProject={vi.fn()}
      />,
    );

    // 切到「驗證進度」分頁（只顯示 1 筆送測，不含借出）
    fireEvent.click(screen.getByRole('tab', { name: /驗證進度/ }));
    expect(screen.getByText('REL2612888')).toBeTruthy();
    expect(screen.queryByText('RD 小張')).toBeNull();

    // 預設以「依驗證項目」分組（舊資料「環測」自動正規化歸併為 Reliability），可切換「依專案」
    expect(screen.getByRole('button', { name: '依驗證項目' }).getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByText('Reliability')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: '依專案' }));
    expect(screen.getAllByText(/E28 · M\.2 2280-D-M-H1/).length).toBeGreaterThanOrEqual(2);

    // 原地修改驗證狀態為 PASS → 同步更新 allocation 與專案總表
    fireEvent.change(screen.getByLabelText('變更 REL2612888 驗證狀態'), { target: { value: 'PASS' } });
    expect(updateAllocation).toHaveBeenCalledWith('lot-ver', 'a-test', { verificationStatus: 'PASS' });
    expect(updateProject).toHaveBeenCalledWith('p-1', {
      specValues: {
        'f-env': 'PASS\nREL2607001\nREL2612888',
      },
    });

    // 原地一鍵標記歸還
    fireEvent.click(screen.getByLabelText('標記歸還 REL2612888'));
    expect(toggleReturnAllocation).toHaveBeenCalledWith('lot-ver', 'a-test');

    // 點擊該送測列 → 開啟詳情抽屜並自動展開該筆送測紀錄（單號欄位立即可見）
    fireEvent.click(screen.getByText('REL2612888'));
    expect(screen.getByRole('dialog', { name: '樣品詳情' })).toBeTruthy();
    expect(screen.getByLabelText('單號 環測室')).toBeTruthy();
  });
});
