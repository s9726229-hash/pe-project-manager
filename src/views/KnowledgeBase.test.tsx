import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { useKnowledge } from '../hooks/useKnowledge';
import KnowledgeBase from './KnowledgeBase';

function makeApi(overrides: Partial<ReturnType<typeof useKnowledge>> = {}): ReturnType<typeof useKnowledge> {
  return {
    categories: [
      { id: 'c1', name: '驗證條件' },
      { id: 'c2', name: 'other' },
    ],
    notes: [
      {
        id: 'n1',
        categoryId: 'c1',
        title: 'PCB驗證條件',
        content: '<table><tbody><tr><td>Sourcer</td><td>Nathan</td></tr></tbody></table>',
        createdAt: '2026-12-07T08:00:00.000Z',
        updatedAt: '2026-12-07T08:00:00.000Z',
      },
      {
        id: 'n2',
        categoryId: 'c2',
        title: 'LGA驗證',
        content: '<p>確認錫球規格</p>',
        pinned: true,
        createdAt: '2026-12-07T08:00:00.000Z',
        updatedAt: '2026-12-07T08:00:00.000Z',
      },
    ],
    addCategory: vi.fn(() => 'c-new'),
    renameCategory: vi.fn(),
    moveCategory: vi.fn(),
    reorderCategory: vi.fn(),
    deleteCategory: vi.fn(),
    addNote: vi.fn(() => 'n-new'),
    updateNote: vi.fn(),
    deleteNote: vi.fn(),
    restoreNote: vi.fn(),
    ...overrides,
  };
}

describe('KnowledgeBase (Plan A tree directory)', () => {
  afterEach(cleanup);

  it('starts with categories collapsed by default, shows pinned notes, supports expanding and search', () => {
    render(<KnowledgeBase knowledgeApi={makeApi()} />);

    expect(screen.getByText('常用置頂')).toBeTruthy();
    // 預設分類收合，不直接展開一般分類內的筆記預覽
    expect(screen.queryByText('Sourcer Nathan')).toBeNull();

    // 展開「驗證條件」分類後顯示筆記與表格預覽
    fireEvent.click(screen.getByRole('button', { name: /^驗證條件/ }));
    expect(screen.getByText('Sourcer Nathan')).toBeTruthy();

    fireEvent.change(screen.getByLabelText('搜尋知識庫筆記'), { target: { value: '錫球' } });
    expect(screen.queryByText('PCB驗證條件')).toBeNull();
    expect(screen.getAllByText('LGA驗證').length).toBeGreaterThanOrEqual(1);
  });

  it('supports moving a note to another category and safely reassigning notes when deleting a category', () => {
    const updateNote = vi.fn();
    const deleteCategory = vi.fn();
    render(<KnowledgeBase knowledgeApi={makeApi({ updateNote, deleteCategory })} />);

    // Default selected note is pinned n2 (in c2); move it to c1
    fireEvent.change(screen.getByLabelText('筆記所屬分類'), { target: { value: 'c1' } });
    expect(updateNote).toHaveBeenCalledWith('n2', { categoryId: 'c1' });

    // Open category manager and delete c1 -> defaults reassigning its note to c2
    fireEvent.click(screen.getByRole('button', { name: /管理分類/ }));
    fireEvent.click(screen.getByRole('button', { name: '刪除分類 驗證條件' }));
    fireEvent.click(screen.getByRole('button', { name: '確認刪除' }));
    expect(deleteCategory).toHaveBeenCalledWith('c1', 'c2');
  });

  it('shows an Undo toast after deleting a note and calls restoreNote when clicked', () => {
    const deleteNote = vi.fn();
    const restoreNote = vi.fn();
    render(<KnowledgeBase knowledgeApi={makeApi({ deleteNote, restoreNote })} />);

    fireEvent.click(screen.getByRole('button', { name: '刪除筆記' }));
    fireEvent.click(screen.getByRole('button', { name: '確認' }));
    expect(deleteNote).toHaveBeenCalledWith('n2');

    const undoButton = screen.getByRole('button', { name: /復原/ });
    fireEvent.click(undoButton);
    expect(restoreNote).toHaveBeenCalledWith(expect.objectContaining({ id: 'n2', title: 'LGA驗證' }));
  });

  it('restores pinned note editor content when switching away and back after focusing/editing, without spurious blur writes', () => {
    const updateNote = vi.fn();
    const { container } = render(<KnowledgeBase knowledgeApi={makeApi({ updateNote })} />);

    const getEditor = () => container.querySelector('.rich-editor') as HTMLDivElement;
    expect(getEditor().textContent).toContain('確認錫球規格');

    // Focus & blur pinned note n2 without editing -> should not call updateNote
    fireEvent.focus(getEditor());
    fireEvent.blur(getEditor());
    expect(updateNote).not.toHaveBeenCalled();

    // Expand 驗證條件 category and switch to n1 (non-pinned)
    fireEvent.click(screen.getByRole('button', { name: /^驗證條件/ }));
    fireEvent.click(screen.getByRole('button', { name: /PCB驗證條件/ }));
    expect(getEditor().textContent).toContain('Nathan');

    // Click back to pinned note n2 in 常用置頂 -> editor must show n2 content again
    const pinnedButtons = screen.getAllByRole('button', { name: /LGA驗證/ });
    fireEvent.click(pinnedButtons[0]);
    expect(getEditor().textContent).toContain('確認錫球規格');
    expect(getEditor().textContent).not.toContain('Nathan');
  });

  it('keeps the current note selected when unpinning the initially selected pinned note', () => {
    const initialApi = makeApi();
    let notes = [...initialApi.notes];
    const updateNote = vi.fn((id: string, patch: Partial<(typeof notes)[number]>) => {
      notes = notes.map((n) => (n.id === id ? { ...n, ...patch } : n));
    });

    const { rerender } = render(<KnowledgeBase knowledgeApi={makeApi({ notes, updateNote })} />);
    expect((screen.getByLabelText('筆記標題') as HTMLInputElement).value).toBe('LGA驗證');

    fireEvent.click(screen.getByRole('button', { name: '已置頂' }));
    expect(updateNote).toHaveBeenCalledWith('n2', { pinned: false });

    rerender(<KnowledgeBase knowledgeApi={makeApi({ notes, updateNote })} />);
    expect((screen.getByLabelText('筆記標題') as HTMLInputElement).value).toBe('LGA驗證');
  });
});
