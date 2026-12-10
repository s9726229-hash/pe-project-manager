import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Milestone } from '../../types';
import MilestoneRow from './MilestoneRow';

afterEach(cleanup);

describe('MilestoneRow (3-level nested sub-steps)', () => {
  it('renders depth-1 parent steps with expand arrow, child count pill, and collapsible tree child rows', () => {
    const stage: Milestone = {
      id: 'dvt',
      name: 'DVT',
      groupOrder: 1,
      subMilestones: [
        {
          id: 'rel',
          name: 'Module Reliability Test',
          groupOrder: 1,
          subMilestones: [
            {
              id: 'c1',
              name: '溫濕度測試',
              groupOrder: 1,
              durationDays: 7,
              plannedStartDate: '2026-12-01',
              plannedDate: '2026-12-08',
              status: '已完成',
            },
            {
              id: 'c2',
              name: 'Thermal shock',
              groupOrder: 2,
              durationDays: 5,
              plannedStartDate: '2026-12-08',
              plannedDate: '2026-12-13',
              status: '進行中',
            },
          ],
        },
        {
          id: 'safety',
          name: '安規需求驗證',
          groupOrder: 2,
          durationDays: 14,
          plannedStartDate: '2026-12-13',
          plannedDate: '2026-12-27',
          status: '待辦',
        },
      ],
    };

    const onChange = vi.fn();
    const onAddSubItem = vi.fn();

    render(
      <MilestoneRow
        milestone={stage}
        onChange={onChange}
        onStartDateChange={vi.fn()}
        onEndDateChange={vi.fn()}
        onAddSubItem={onAddSubItem}
        onDelete={vi.fn()}
      />
    );

    // 父步驟顯示「子項 1/2」與彙總日期區間，子步驟預設展開顯示
    expect(screen.getByText('子項 1/2')).toBeTruthy();
    expect(screen.getByText('2026-12-01 ~ 2026-12-13')).toBeTruthy();
    expect(screen.getByDisplayValue('溫濕度測試')).toBeTruthy();
    expect(screen.getByDisplayValue('Thermal shock')).toBeTruthy();

    // 收合父步驟隱藏子項，再展開恢復顯示
    fireEvent.click(screen.getByRole('button', { name: '收合子項目 Module Reliability Test' }));
    expect(screen.queryByDisplayValue('Thermal shock')).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: '展開子項目 Module Reliability Test' }));
    expect(screen.getByDisplayValue('Thermal shock')).toBeTruthy();

    // 一般葉步驟也可一鍵新增子項目
    fireEvent.click(screen.getByRole('button', { name: '新增子項目到 安規需求驗證' }));
    expect(onAddSubItem).toHaveBeenCalledWith('safety');

    // 修改子步驟狀態會向上更新父節點
    fireEvent.change(screen.getByLabelText('Thermal shock 狀態'), { target: { value: '已完成' } });
    expect(onChange).toHaveBeenCalled();
  });
});
