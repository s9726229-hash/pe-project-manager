import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import SpecFieldManagerDrawer from './SpecFieldManagerDrawer';
import { useSpecFields } from '../../hooks/useSpecFields';
import { saveToStorage, STORAGE_KEYS } from '../../services/storage';
import type { Project, SpecFieldDef } from '../../types';

function Wrapper({ projects }: { projects: Project[] }) {
  const specFieldsApi = useSpecFields();
  return (
    <SpecFieldManagerDrawer
      open={true}
      onClose={vi.fn()}
      specFieldsApi={specFieldsApi}
      projects={projects}
      onRemoveFieldValues={vi.fn()}
    />
  );
}

const sampleProject = (id: string, specValues: Record<string, string>): Project => ({
  id,
  name: id,
  productLine: '',
  grade: '',
  startDate: '2026-07-01',
  appliedTemplateId: '',
  status: '進行中',
  owner: '',
  notes: '',
  milestones: [],
  specValues,
});

describe('SpecFieldManagerDrawer', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  afterEach(() => {
    cleanup();
  });

  it('shows consolidated group cards, duplicate warning, usage count, and batch add', async () => {
    const user = userEvent.setup();
    const initial: SpecFieldDef[] = [
      { id: 'f1', label: 'PCB料號', type: '文字', order: 0 },
      { id: 'f2', label: 'AML01 480GB', type: '文字', order: 1, group: 'AML01' },
      { id: 'f3', label: 'AML02 480GB', type: '文字', order: 2, group: 'AML02' },
      { id: 'f4', label: 'AML01 480GB', type: '文字', order: 3, group: 'AML01' },
    ];
    saveToStorage(STORAGE_KEYS.specFields, initial);

    render(<Wrapper projects={[sampleProject('p1', { f1: '18-Q280', f2: 'PASS' })]} />);

    // 即使 order 穿插，AML01 仍整合成單一分組卡片，且重複欄位顯示「重複」
    expect(screen.getAllByText('重複')).toHaveLength(2);
    expect(screen.getAllByText('1案')).toHaveLength(2);

    // 刪除有資料的欄位會提示受影響專案數
    await user.click(screen.getByRole('button', { name: '刪除欄位 PCB料號' }));
    expect(screen.getByRole('button', { name: '清空1案刪除' })).toBeTruthy();

    // 在 AML02 組內批次新增兩欄
    await user.click(screen.getByRole('button', { name: '新增欄位到 AML02' }));
    await user.click(screen.getByRole('button', { name: '批次新增' }));
    await user.type(screen.getByLabelText('批次項目清單'), '960GB, 1920GB');
    await user.click(screen.getByRole('button', { name: /批次新增 \(2\)/ }));

    expect(screen.getByDisplayValue('AML02 960GB')).toBeTruthy();
    expect(screen.getByDisplayValue('AML02 1920GB')).toBeTruthy();
  });

  it('duplicates an entire group with replaced prefix', async () => {
    const user = userEvent.setup();
    saveToStorage(STORAGE_KEYS.specFields, [
      { id: 'f1', label: 'AML01 PCBA 480GB', type: '文字', order: 0, group: 'AML01' },
      { id: 'f2', label: 'AML01 PCBA 960GB', type: '文字', order: 1, group: 'AML01' },
    ]);

    render(<Wrapper projects={[]} />);

    await user.click(screen.getByRole('button', { name: '複製分組 AML01' }));
    const input = screen.getByLabelText('複製後的新分組名稱') as HTMLInputElement;
    expect(input.value).toBe('AML02');

    await user.click(screen.getByRole('button', { name: '建立 2 欄' }));
    expect(screen.getByDisplayValue('AML02 PCBA 480GB')).toBeTruthy();
    expect(screen.getByDisplayValue('AML02 PCBA 960GB')).toBeTruthy();
  });

  it('batch-converts an entire group between 文字 and 驗證狀態 in one click', async () => {
    const user = userEvent.setup();
    saveToStorage(STORAGE_KEYS.specFields, [
      { id: 'f1', label: 'AML01 480GB', type: '文字', order: 0, group: 'AML01' },
      { id: 'f2', label: 'AML01 960GB', type: '文字', order: 1, group: 'AML01' },
    ]);

    render(<Wrapper projects={[]} />);

    await user.click(screen.getByRole('button', { name: '整組轉換 AML01 型別為驗證狀態' }));
    expect((screen.getByLabelText('欄位型別 AML01 480GB') as HTMLSelectElement).value).toBe('驗證狀態');
    expect((screen.getByLabelText('欄位型別 AML01 960GB') as HTMLSelectElement).value).toBe('驗證狀態');

    await user.click(screen.getByRole('button', { name: '整組轉換 AML01 型別為文字' }));
    expect((screen.getByLabelText('欄位型別 AML01 480GB') as HTMLSelectElement).value).toBe('文字');
  });
});
