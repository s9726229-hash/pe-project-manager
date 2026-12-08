import { useEffect, useState } from 'react';
import type { KnowledgeCategory, KnowledgeNote } from '../types';
import { hasStorageKey, loadFromStorage, newId, saveToStorage, STORAGE_KEYS } from '../services/storage';
import { buildSeedKnowledgeCategories } from '../services/seedKnowledge';

function nowIso(): string {
  return new Date().toISOString();
}

export function useKnowledge() {
  const [categories, setCategories] = useState<KnowledgeCategory[]>(() =>
    hasStorageKey(STORAGE_KEYS.knowledgeCategories)
      ? loadFromStorage(STORAGE_KEYS.knowledgeCategories, [] as KnowledgeCategory[])
      : buildSeedKnowledgeCategories()
  );
  const [notes, setNotes] = useState<KnowledgeNote[]>(() =>
    loadFromStorage(STORAGE_KEYS.knowledgeNotes, [] as KnowledgeNote[])
  );

  useEffect(() => {
    saveToStorage(STORAGE_KEYS.knowledgeCategories, categories);
  }, [categories]);

  useEffect(() => {
    saveToStorage(STORAGE_KEYS.knowledgeNotes, notes);
  }, [notes]);

  function addCategory(name: string): string {
    const trimmed = name.trim();
    const existing = categories.find((c) => c.name.trim().toLowerCase() === trimmed.toLowerCase());
    if (existing) return existing.id;
    const id = newId();
    setCategories((prev) => [...prev, { id, name: trimmed }]);
    return id;
  }

  function renameCategory(id: string, name: string) {
    setCategories((prev) => prev.map((c) => (c.id === id ? { ...c, name } : c)));
  }

  function moveCategory(id: string, direction: 'up' | 'down') {
    setCategories((prev) => {
      const idx = prev.findIndex((c) => c.id === id);
      const swapIdx = direction === 'up' ? idx - 1 : idx + 1;
      if (idx === -1 || swapIdx < 0 || swapIdx >= prev.length) return prev;
      const next = [...prev];
      [next[idx], next[swapIdx]] = [next[swapIdx], next[idx]];
      return next;
    });
  }

  function reorderCategory(dragId: string, targetId: string, position: 'before' | 'after' = 'before') {
    if (dragId === targetId) return;
    setCategories((prev) => {
      const fromIdx = prev.findIndex((c) => c.id === dragId);
      if (fromIdx === -1) return prev;
      const next = [...prev];
      const [moved] = next.splice(fromIdx, 1);
      const toIdx = next.findIndex((c) => c.id === targetId);
      if (toIdx === -1) return prev;
      next.splice(position === 'after' ? toIdx + 1 : toIdx, 0, moved);
      return next;
    });
  }

  /**
   * 刪除分類：若指定了 reassignToCategoryId，將該分類底下的筆記安全移轉至目標分類，
   * 否則一併清除該分類底下的筆記（僅在無其他分類時使用）。
   */
  function deleteCategory(id: string, reassignToCategoryId?: string) {
    setCategories((prev) => prev.filter((c) => c.id !== id));
    if (reassignToCategoryId && reassignToCategoryId !== id) {
      setNotes((prev) =>
        prev.map((n) => (n.categoryId === id ? { ...n, categoryId: reassignToCategoryId, updatedAt: nowIso() } : n))
      );
    } else {
      setNotes((prev) => prev.filter((n) => n.categoryId !== id));
    }
  }

  function addNote(categoryId: string, title: string, content: string) {
    const note: KnowledgeNote = { id: newId(), categoryId, title, content, createdAt: nowIso(), updatedAt: nowIso() };
    setNotes((prev) => [note, ...prev]);
    return note.id;
  }

  function updateNote(id: string, patch: Partial<KnowledgeNote>) {
    setNotes((prev) => prev.map((n) => (n.id === id ? { ...n, ...patch, updatedAt: nowIso() } : n)));
  }

  function deleteNote(id: string) {
    setNotes((prev) => prev.filter((n) => n.id !== id));
  }

  function restoreNote(note: KnowledgeNote) {
    setNotes((prev) => (prev.some((n) => n.id === note.id) ? prev : [note, ...prev]));
  }

  return {
    categories,
    notes,
    addCategory,
    renameCategory,
    moveCategory,
    reorderCategory,
    deleteCategory,
    addNote,
    updateNote,
    deleteNote,
    restoreNote,
  };
}
