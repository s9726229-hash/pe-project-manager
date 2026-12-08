import { useEffect, useState } from 'react';
import type { Program } from '../types';
import { loadFromStorage, newId, saveToStorage, STORAGE_KEYS } from '../services/storage';

export function usePrograms() {
  const [programs, setPrograms] = useState<Program[]>(() => loadFromStorage(STORAGE_KEYS.programs, [] as Program[]));

  useEffect(() => {
    saveToStorage(STORAGE_KEYS.programs, programs);
  }, [programs]);

  function addProgram(name: string) {
    const trimmed = name.trim();
    const existing = programs.find((p) => p.name.trim().toLowerCase() === trimmed.toLowerCase());
    if (existing) return existing.id;
    const program: Program = { id: newId(), name: trimmed };
    setPrograms((prev) => [...prev, program]);
    return program.id;
  }

  function renameProgram(id: string, name: string) {
    setPrograms((prev) => prev.map((p) => (p.id === id ? { ...p, name } : p)));
  }

  function moveProgram(id: string, direction: 'up' | 'down') {
    setPrograms((prev) => {
      const idx = prev.findIndex((p) => p.id === id);
      const swapIdx = direction === 'up' ? idx - 1 : idx + 1;
      if (idx === -1 || swapIdx < 0 || swapIdx >= prev.length) return prev;
      const next = [...prev];
      [next[idx], next[swapIdx]] = [next[swapIdx], next[idx]];
      return next;
    });
  }

  function reorderProgram(dragId: string, targetId: string, position: 'before' | 'after' = 'before') {
    if (dragId === targetId) return;
    setPrograms((prev) => {
      const fromIdx = prev.findIndex((p) => p.id === dragId);
      if (fromIdx === -1) return prev;
      const next = [...prev];
      const [moved] = next.splice(fromIdx, 1);
      const toIdx = next.findIndex((p) => p.id === targetId);
      if (toIdx === -1) return prev;
      next.splice(position === 'after' ? toIdx + 1 : toIdx, 0, moved);
      return next;
    });
  }

  function deleteProgram(id: string) {
    setPrograms((prev) => prev.filter((p) => p.id !== id));
  }

  return { programs, addProgram, renameProgram, moveProgram, reorderProgram, deleteProgram };
}
