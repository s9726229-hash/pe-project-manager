import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import ListManagerDrawer from './ListManagerDrawer';

describe('ListManagerDrawer', () => {
  afterEach(cleanup);

  it('supports optional merge reassign on delete, move buttons, and duplicate add guard', async () => {
    const user = userEvent.setup();
    const onDelete = vi.fn();
    const onMove = vi.fn();
    const onAdd = vi.fn();

    render(
      <ListManagerDrawer
        open={true}
        onClose={vi.fn()}
        title="主控/Other 清單管理"
        countSummary="2 組"
        hint="拖曳排序"
        itemNoun="主控"
        closeAriaLabel="關閉主控管理"
        emptyMessage="無"
        addPlaceholder="新增主控..."
        duplicateAddMessage="此主控名稱已存在"
        items={[
          { id: 'p1', name: 'E28', count: 3, countLabel: '3 個機種', hasDependents: true },
          { id: 'p2', name: 'S12', count: 1, countLabel: '1 個機種', hasDependents: true },
        ]}
        onAdd={onAdd}
        onMove={onMove}
        onReorder={vi.fn()}
        onDelete={onDelete}
        reassignMode="optional-unassign"
        reassignLabel={() => '機種與任務處理'}
      />
    );

    // Move second item up
    await user.click(screen.getByRole('button', { name: '上移主控 S12' }));
    expect(onMove).toHaveBeenCalledWith('p2', 'up');

    // Duplicate add is blocked with warning
    await user.type(screen.getByLabelText('新增主控名稱'), 'e28');
    expect(screen.getByText('此主控名稱已存在')).toBeTruthy();
    expect((screen.getByRole('button', { name: '新增' }) as HTMLButtonElement).disabled).toBe(true);

    // Delete with merge into another program
    await user.click(screen.getByRole('button', { name: '刪除主控 E28' }));
    await user.selectOptions(screen.getByLabelText('移轉目標主控'), 'p2');
    await user.click(screen.getByRole('button', { name: '確認刪除' }));
    expect(onDelete).toHaveBeenCalledWith('p1', 'p2');
  });
});
