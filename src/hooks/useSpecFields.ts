import { useEffect, useState } from 'react';
import type { SpecFieldDef, SpecFieldType } from '../types';
import { loadFromStorage, newId, saveToStorage, STORAGE_KEYS } from '../services/storage';
import { buildSeedSpecFields } from '../services/seedSpecFields';

export function useSpecFields() {
  const [fields, setFields] = useState<SpecFieldDef[]>(() =>
    loadFromStorage(STORAGE_KEYS.specFields, [] as SpecFieldDef[])
  );

  // 第一次載入且尚未有任何規格欄位資料時，寫入種子資料（跟範本/知識庫分類同一套邏輯）。
  useEffect(() => {
    if (fields.length === 0) setFields(buildSeedSpecFields());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    saveToStorage(STORAGE_KEYS.specFields, fields);
  }, [fields]);

  function addField(label: string, type: SpecFieldType) {
    const order = fields.length ? Math.max(...fields.map((f) => f.order)) + 1 : 0;
    const field: SpecFieldDef = { id: newId(), label, type, order, options: type === '選項' ? [] : undefined };
    setFields((prev) => [...prev, field]);
    return field.id;
  }

  function renameField(id: string, label: string) {
    setFields((prev) => prev.map((f) => (f.id === id ? { ...f, label } : f)));
  }

  function changeFieldType(id: string, type: SpecFieldType) {
    setFields((prev) =>
      prev.map((f) => (f.id === id ? { ...f, type, options: type === '選項' ? (f.options ?? []) : undefined } : f))
    );
  }

  function setFieldOptions(id: string, options: string[]) {
    setFields((prev) => prev.map((f) => (f.id === id ? { ...f, options } : f)));
  }

  function deleteField(id: string) {
    setFields((prev) => prev.filter((f) => f.id !== id));
  }

  function moveField(id: string, direction: 'up' | 'down') {
    setFields((prev) => {
      const sorted = [...prev].sort((a, b) => a.order - b.order);
      const idx = sorted.findIndex((f) => f.id === id);
      const swapIdx = direction === 'up' ? idx - 1 : idx + 1;
      if (idx === -1 || swapIdx < 0 || swapIdx >= sorted.length) return prev;
      const a = sorted[idx];
      const b = sorted[swapIdx];
      const orderA = a.order;
      const orderB = b.order;
      return prev.map((f) => {
        if (f.id === a.id) return { ...f, order: orderB };
        if (f.id === b.id) return { ...f, order: orderA };
        return f;
      });
    });
  }

  return {
    fields: [...fields].sort((a, b) => a.order - b.order),
    addField,
    renameField,
    changeFieldType,
    setFieldOptions,
    deleteField,
    moveField
  };
}
