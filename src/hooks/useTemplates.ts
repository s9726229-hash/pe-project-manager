import { useEffect, useState } from 'react';
import type { Template, TemplateCategory, TemplateStep } from '../types';
import { hasStorageKey, loadFromStorage, newId, saveToStorage, STORAGE_KEYS } from '../services/storage';
import { buildSeedCategories, buildSeedTemplates } from '../services/seedTemplates';

function cloneStepsWithNewIds(steps: TemplateStep[]): TemplateStep[] {
  return steps.map((step) => ({
    ...step,
    id: newId(),
    checklistItems: step.checklistItems ? [...step.checklistItems] : undefined,
    subSteps: step.subSteps ? cloneStepsWithNewIds(step.subSteps) : undefined,
  }));
}

export function useTemplates() {
  const [categories, setCategories] = useState<TemplateCategory[]>(() => {
    if (!hasStorageKey(STORAGE_KEYS.templateCategories) && !hasStorageKey(STORAGE_KEYS.templates)) {
      return buildSeedCategories();
    }
    return loadFromStorage(STORAGE_KEYS.templateCategories, [] as TemplateCategory[]);
  });
  const [templates, setTemplates] = useState<Template[]>(() => {
    if (!hasStorageKey(STORAGE_KEYS.templateCategories) && !hasStorageKey(STORAGE_KEYS.templates)) {
      return buildSeedTemplates();
    }
    return loadFromStorage(STORAGE_KEYS.templates, [] as Template[]);
  });

  useEffect(() => {
    saveToStorage(STORAGE_KEYS.templateCategories, categories);
  }, [categories]);

  useEffect(() => {
    saveToStorage(STORAGE_KEYS.templates, templates);
  }, [templates]);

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

  function deleteCategory(id: string, reassignToCategoryId?: string) {
    setCategories((prev) => prev.filter((c) => c.id !== id));
    if (reassignToCategoryId && reassignToCategoryId !== id) {
      setTemplates((prev) =>
        prev.map((t) =>
          t.categoryId === id ? { ...t, categoryId: reassignToCategoryId, isDefault: false } : t
        )
      );
    } else {
      setTemplates((prev) => prev.filter((t) => t.categoryId !== id));
    }
  }

  function addTemplate(categoryId: string, name: string) {
    const newTemplate: Template = { id: newId(), categoryId, name, steps: [] };
    setTemplates((prev) => [...prev, newTemplate]);
    return newTemplate.id;
  }

  function duplicateTemplate(templateId: string): string | null {
    const source = templates.find((t) => t.id === templateId);
    if (!source) return null;
    const clonedId = newId();
    const clone: Template = {
      ...source,
      id: clonedId,
      name: source.name + '（複製）',
      isDefault: false,
      steps: cloneStepsWithNewIds(source.steps)
    };
    setTemplates((prev) => [...prev, clone]);
    return clonedId;
  }

  function deleteTemplate(templateId: string) {
    setTemplates((prev) => prev.filter((t) => t.id !== templateId));
  }

  function renameTemplate(templateId: string, name: string) {
    setTemplates((prev) => prev.map((t) => (t.id === templateId ? { ...t, name } : t)));
  }

  function moveTemplateCategory(templateId: string, categoryId: string) {
    setTemplates((prev) =>
      prev.map((t) => (t.id === templateId ? { ...t, categoryId, isDefault: false } : t))
    );
  }

  function setDefaultTemplate(categoryId: string, templateId: string) {
    setTemplates((prev) =>
      prev.map((t) => (t.categoryId === categoryId ? { ...t, isDefault: t.id === templateId } : t))
    );
  }

  function updateTemplateSteps(templateId: string, steps: TemplateStep[]) {
    setTemplates((prev) => prev.map((t) => (t.id === templateId ? { ...t, steps } : t)));
  }

  return {
    categories,
    templates,
    addCategory,
    renameCategory,
    moveCategory,
    reorderCategory,
    deleteCategory,
    addTemplate,
    duplicateTemplate,
    deleteTemplate,
    renameTemplate,
    moveTemplateCategory,
    setDefaultTemplate,
    updateTemplateSteps
  };
}
