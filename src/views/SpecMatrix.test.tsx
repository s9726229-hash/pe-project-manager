import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import SpecMatrix from './SpecMatrix';
import { useProjects } from '../hooks/useProjects';
import { useSpecFields } from '../hooks/useSpecFields';
import { usePrograms } from '../hooks/usePrograms';
import { saveToStorage, STORAGE_KEYS } from '../services/storage';
import type { Program, Project, SpecFieldDef } from '../types';

function Harness() {
  const projectsApi = useProjects();
  const specFieldsApi = useSpecFields();
  const programsApi = usePrograms();
  return (
    <SpecMatrix
      projectsApi={projectsApi}
      specFieldsApi={specFieldsApi}
      programsApi={programsApi}
      onOpenProject={vi.fn()}
    />
  );
}

describe('SpecMatrix custom sheets, frozen PCB header, filters, and quick verification pills', () => {
  beforeEach(() => {
    localStorage.clear();
    const programs: Program[] = [
      { id: 'pg-e28', name: 'E28' },
      { id: 'pg-s12', name: 'S12' },
    ];
    const projects: Project[] = [
      {
        id: 'p1',
        name: 'U.2',
        productLine: 'Q3010284EAE8E11F',
        grade: 'DC',
        startDate: '2026-07-01',
        appliedTemplateId: '',
        status: '進行中',
        owner: 'WJ',
        notes: 'Dell',
        milestones: [],
        programId: 'pg-e28',
        specValues: { f1: 'Ongoing\nREL001', f2: 'PASS' },
      },
      {
        id: 'p2',
        name: 'Slim S7',
        productLine: 'A252012SEAE8411E',
        grade: '工規',
        startDate: '2026-07-01',
        appliedTemplateId: '',
        status: '進行中',
        owner: '',
        notes: '',
        milestones: [],
        programId: 'pg-s12',
        specValues: { f1: 'PASS', f2: 'PASS' },
      },
    ];
    const fields: SpecFieldDef[] = [
      { id: 'f1', label: 'AML01 PCBA 480GB', type: '驗證狀態', order: 0, group: 'AML01' },
      { id: 'f2', label: 'AML01 Thermal 480GB', type: '驗證狀態', order: 1, group: 'AML01' },
    ];
    saveToStorage(STORAGE_KEYS.programs, programs);
    saveToStorage(STORAGE_KEYS.projects, projects);
    saveToStorage(STORAGE_KEYS.specFields, fields);
  });

  afterEach(cleanup);

  it('shows PCB board number in frozen header, filters attention rows, and edits status via pill buttons', async () => {
    const user = userEvent.setup();
    render(<Harness />);

    // PCB board number & grade shown directly in top frozen project header
    expect(screen.getByText('Q3010284EAE8E11F')).toBeTruthy();
    expect(screen.getByText('A252012SEAE8411E')).toBeTruthy();

    // Filter to attention rows only (Ongoing / FAIL / 待測): f1 stays, f2 (all PASS) hidden
    await user.click(screen.getByRole('button', { name: /僅看進行中\/異常/ }));
    expect(screen.getByText('PCBA 480GB')).toBeTruthy();
    expect(screen.queryByText('Thermal 480GB')).toBeNull();

    // Quick-switch program pill to S12
    await user.click(screen.getByRole('button', { name: /S12/ }));
    expect(screen.queryByText('Q3010284EAE8E11F')).toBeNull();
    expect(screen.getByText('A252012SEAE8411E')).toBeTruthy();
    // Reset program pill & attention filter
    await user.click(screen.getByRole('button', { name: /全部主控/ }));
    await user.click(screen.getByRole('button', { name: /僅看進行中\/異常/ }));

    // Edit f1 cell for p1 using quick pill buttons -> change Ongoing to PASS
    await user.click(screen.getByText('REL001'));
    await user.click(screen.getByRole('button', { name: 'PASS' }));
    await user.click(screen.getByRole('button', { name: '完成' }));

    // Now f1 is PASS on both p1 and p2 -> attention filter hides both
    await user.click(screen.getByRole('button', { name: /僅看進行中\/異常/ }));
    expect(screen.queryByText('PCBA 480GB')).toBeNull();
  });

  it('creates a new custom sheet with completely independent fields', async () => {
    const user = userEvent.setup();
    render(<Harness />);

    // Default sheet has AML01 fields
    expect(screen.getByRole('tab', { name: /驗證需求/ })).toBeTruthy();
    expect(screen.getByText('PCBA 480GB')).toBeTruthy();

    // Create new sheet "樣品紀錄"
    await user.click(screen.getByRole('button', { name: /新增分頁/ }));
    await user.type(screen.getByLabelText('新總表分頁名稱'), '樣品紀錄{enter}');

    // New sheet is active and empty (independent from 驗證需求)
    expect(screen.getByText(/「樣品紀錄」分頁尚未建立任何欄位/)).toBeTruthy();

    // Add a field directly into "樣品紀錄"
    await user.click(screen.getByRole('button', { name: /新增此分頁欄位/ }));
    await user.type(screen.getByLabelText('新規格欄位名稱'), '手邊數量{enter}');
    await user.click(screen.getByLabelText('關閉欄位管理'));

    expect(screen.getByText('手邊數量')).toBeTruthy();
    expect(screen.queryByText('PCBA 480GB')).toBeNull();

    // Switch back to 驗證需求 -> original fields intact, 手邊數量 not shown here
    await user.click(screen.getByRole('tab', { name: /驗證需求/ }));
    expect(screen.getByText('PCBA 480GB')).toBeTruthy();
    expect(screen.queryByText('手邊數量')).toBeNull();
  });

  it('supports one-click N/A badge on text cells and collapsible group headers', async () => {
    const user = userEvent.setup();
    saveToStorage(STORAGE_KEYS.specFields, [
      { id: 'f-text', label: '安規', type: '文字', order: 0 },
      { id: 'f1', label: 'AML01 PCBA 480GB', type: '驗證狀態', order: 1, group: 'AML01' },
    ]);

    render(<Harness />);

    // Collapsing AML01 hides its child row, expanding brings it back
    expect(screen.getByText('PCBA 480GB')).toBeTruthy();
    await user.click(screen.getByRole('button', { name: /AML01/ }));
    expect(screen.queryByText('PCBA 480GB')).toBeNull();
    await user.click(screen.getByRole('button', { name: /AML01/ }));
    expect(screen.getByText('PCBA 480GB')).toBeTruthy();

    // Text field cell: click empty cell -> one-click 設為 N/A -> renders N/A badge
    const emptyCells = screen.getAllByText('—');
    await user.click(emptyCells[0]);
    await user.click(screen.getByRole('button', { name: /標記 U\.2 安規 為 N\/A/ }));
    expect(screen.getByTitle('不適用 (N/A)')).toBeTruthy();

    // 隱藏空白列：僅含 N/A 與空白的「安規」列會被隱藏，有實質資料的「PCBA 480GB」保留
    await user.click(screen.getByRole('button', { name: /隱藏空白列/ }));
    expect(screen.queryByText('安規')).toBeNull();
    expect(screen.getByText('PCBA 480GB')).toBeTruthy();
  });
});
