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

  it('shows pinned notes, category tree with counts, spaced table preview, and supports search', () => {
    render(<KnowledgeBase knowledgeApi={makeApi()} />);

    expect(screen.getByText('常用置頂')).toBeTruthy();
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
});
