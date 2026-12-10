import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { TemplateStep } from '../../types';
import { applyTemplateSteps } from '../../services/scheduling';
import StepEditor from './StepEditor';

afterEach(cleanup);

const steps: TemplateStep[] = [{
  id: 'phase', name: '工程階段', groupOrder: 1, subSteps: [
    { id: 'design', name: '設計', groupOrder: 1, durationDays: 3 },
    { id: 'review', name: '審查', groupOrder: 1, durationDays: 1 },
    { id: 'build', name: '製作', groupOrder: 2, durationDays: 2 },
  ],
}];

describe('StepEditor', () => {
  it('changes group order when moving a group', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<StepEditor steps={[
      steps[0],
      { id: 'release', name: '發布階段', groupOrder: 2, subSteps: [{ id: 'ship', name: '發布', groupOrder: 1, durationDays: 1 }] },
    ]} onChange={onChange} />);

    await user.click(screen.getByRole('button', { name: '工程階段移到下一組' }));

    expect(onChange).toHaveBeenLastCalledWith(expect.arrayContaining([
      expect.objectContaining({ id: 'phase', groupOrder: 2 }),
      expect.objectContaining({ id: 'release', groupOrder: 1 }),
    ]));
  });

  it('moves every parallel header into the adjacent schedule group', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    const parallelGroups: TemplateStep[] = [
      { id: 'design', name: 'Design', groupOrder: 1, subSteps: [{ id: 'design-task', name: 'Design task', groupOrder: 1, durationDays: 3 }] },
      { id: 'review', name: 'Review', groupOrder: 1, subSteps: [{ id: 'review-task', name: 'Review task', groupOrder: 1, durationDays: 1 }] },
      { id: 'release', name: 'Release', groupOrder: 2, subSteps: [{ id: 'release-task', name: 'Release task', groupOrder: 1, durationDays: 2 }] },
    ];
    render(<StepEditor steps={parallelGroups} onChange={onChange} />);

    await user.click(screen.getByRole('button', { name: 'Design移到下一組' }));

    const movedSteps = onChange.mock.lastCall?.[0] as TemplateStep[];
    expect(movedSteps.map(({ id, groupOrder }) => ({ id, groupOrder }))).toEqual([
      { id: 'design', groupOrder: 2 },
      { id: 'review', groupOrder: 2 },
      { id: 'release', groupOrder: 1 },
    ]);

    const scheduled = applyTemplateSteps(movedSteps, '2026-07-03');
    expect(scheduled.map((milestone) => ({
      name: milestone.name,
      plannedStartDate: milestone.subMilestones?.[0]?.plannedStartDate,
    }))).toEqual([
      { name: 'Design', plannedStartDate: '2026-07-05' },
      { name: 'Review', plannedStartDate: '2026-07-05' },
      { name: 'Release', plannedStartDate: '2026-07-03' },
    ]);
  });

  it('uses left parallel rail indicators without centered dividers and exposes durations as numeric fields', () => {
    render(<StepEditor steps={steps} onChange={vi.fn()} />);

    expect(screen.queryByText('並行啟動')).toBeNull();
    expect(screen.queryByText('依序啟動')).toBeNull();
    expect(screen.getAllByTitle('第 1 批並行（共 2 項，批次工期 3 天）')).toHaveLength(2);
    expect(screen.getByTitle('第 2 步（工期 2 天）')).toBeTruthy();
    expect(screen.getAllByRole('spinbutton')).toHaveLength(3);
    expect(screen.getAllByRole('spinbutton')[0].className).toContain('w-20');
    expect(screen.getAllByRole('spinbutton')[0].className).toContain('text-sm');
    expect(screen.getAllByRole('spinbutton')[0].className).toContain('border');
  });

  it('uses unified left parallel rail table for top-level parallel leaf steps', () => {
    render(<StepEditor steps={[
      { id: 'electrical', name: '電性驗證', groupOrder: 1, durationDays: 3 },
      { id: 'mechanical', name: '機構驗證', groupOrder: 1, durationDays: 5 },
    ]} onChange={vi.fn()} />);

    expect(screen.queryByText('並行啟動')).toBeNull();
    expect(screen.getAllByTitle('第 1 批並行（共 2 項，批次工期 5 天）')).toHaveLength(2);
  });

  it('moves a task to its next group and adds a task parallel to its group', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<StepEditor steps={steps} onChange={onChange} />);

    await user.click(screen.getByRole('button', { name: '設計移到下一組' }));
    expect(onChange).toHaveBeenLastCalledWith(expect.objectContaining({
      0: expect.objectContaining({ subSteps: expect.arrayContaining([expect.objectContaining({ id: 'design', groupOrder: 2 })]) }),
    }));

    await user.click(screen.getByRole('button', { name: '審查加入同組並行任務' }));
    expect(onChange).toHaveBeenLastCalledWith(expect.objectContaining({
      0: expect.objectContaining({ subSteps: expect.arrayContaining([expect.objectContaining({ groupOrder: 1, name: '新子步驟' })]) }),
    }));
  });

  it('supports nested child sub-steps with collapsible arrow, badge, and aggregated duration', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();

    // 1) 點擊「為 設計 新增子步驟」會將葉步驟轉為父步驟並承接原工期 3 天
    render(<StepEditor steps={steps} onChange={onChange} />);
    await user.click(screen.getByRole('button', { name: '為 設計 新增子步驟' }));

    const nextSteps = onChange.mock.lastCall?.[0] as TemplateStep[];
    const updatedDesign = nextSteps[0].subSteps?.find((s) => s.id === 'design');
    expect(updatedDesign?.durationDays).toBeUndefined();
    expect(updatedDesign?.subSteps).toHaveLength(1);
    expect(updatedDesign?.subSteps?.[0]).toEqual(expect.objectContaining({
      name: '新子步驟',
      durationDays: 3,
      groupOrder: 1,
    }));

    cleanup();

    // 2) 渲染已含第 3 層子步驟的範本：顯示「子項 2」、彙總工期「共 12 天」，並可透過左側箭頭收合／展開
    const nestedSteps: TemplateStep[] = [
      {
        id: 'dvt',
        name: 'DVT',
        groupOrder: 1,
        subSteps: [
          {
            id: 'rel',
            name: 'Module Reliability Test',
            groupOrder: 1,
            subSteps: [
              { id: 'c1', name: '溫濕度測試', groupOrder: 1, durationDays: 7 },
              { id: 'c2', name: 'Thermal shock', groupOrder: 2, durationDays: 5 },
            ],
          },
        ],
      },
    ];

    render(<StepEditor steps={nestedSteps} onChange={vi.fn()} />);
    expect(screen.getByText('子項 2')).toBeTruthy();
    expect(screen.getByText('共 12 天')).toBeTruthy();
    expect(screen.getByDisplayValue('溫濕度測試')).toBeTruthy();
    expect(screen.getByDisplayValue('Thermal shock')).toBeTruthy();

    // 收合後隱藏子步驟，再點擊重新展開
    await user.click(screen.getByRole('button', { name: '收合子步驟 Module Reliability Test' }));
    expect(screen.queryByDisplayValue('溫濕度測試')).toBeNull();

    await user.click(screen.getByRole('button', { name: '展開子步驟 Module Reliability Test' }));
    expect(screen.getByDisplayValue('溫濕度測試')).toBeTruthy();
  });
});
