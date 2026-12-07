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

  function deleteProgram(id: string) {
    setPrograms((prev) => prev.filter((p) => p.id !== id));
  }

  return { programs, addProgram, renameProgram, deleteProgram };
}
