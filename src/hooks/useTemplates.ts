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

  function addCategory(name: string) {
    setCategories((prev) => [...prev, { id: newId(), name }]);
  }

  function renameCategory(id: string, name: string) {
    setCategories((prev) => prev.map((c) => (c.id === id ? { ...c, name } : c)));
  }

  function deleteCategory(id: string) {
    setCategories((prev) => prev.filter((c) => c.id !== id));
    setTemplates((prev) => prev.filter((t) => t.categoryId !== id));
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
    deleteCategory,
    addTemplate,
    duplicateTemplate,
    deleteTemplate,
    renameTemplate,
    setDefaultTemplate,
    updateTemplateSteps
  };
}
