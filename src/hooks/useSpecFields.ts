import { useEffect, useState } from 'react';
import type { SpecFieldDef, SpecFieldType, SpecSheet } from '../types';
import { hasStorageKey, loadFromStorage, newId, saveToStorage, STORAGE_KEYS } from '../services/storage';
import { buildSeedSpecFields } from '../services/seedSpecFields';
import { consolidateFieldsByGroup, normalizeSpecFieldType } from '../services/specMatrixUtils';

export const DEFAULT_SPEC_SHEET_ID = 'sheet-verification';
export const DEFAULT_SPEC_SHEET_NAME = '驗證需求';

function loadInitialSheets(): SpecSheet[] {
  if (!hasStorageKey(STORAGE_KEYS.specSheets)) {
    return [{ id: DEFAULT_SPEC_SHEET_ID, name: DEFAULT_SPEC_SHEET_NAME }];
  }
  const stored = loadFromStorage(STORAGE_KEYS.specSheets, [] as SpecSheet[])
    .filter(
      (s): s is SpecSheet =>
        !!s && typeof s.id === 'string' && typeof s.name === 'string' && s.name.trim().length > 0
    )
    .map((s) => ({ id: s.id, name: s.name.trim() }));
  return stored.length > 0
    ? stored
    : [{ id: DEFAULT_SPEC_SHEET_ID, name: DEFAULT_SPEC_SHEET_NAME }];
}

function resolveSheetId(
  candidate: string | undefined,
  validIds: Set<string>,
  fallbackId: string
): string {
  const trimmed = candidate?.trim();
  if (trimmed && validIds.has(trimmed)) return trimmed;
  return fallbackId;
}

function normalizeStoredField(
  field: SpecFieldDef,
  validSheetIds: Set<string>,
  fallbackSheetId: string
): SpecFieldDef {
  return {
    id: field.id,
    label: field.label,
    type: normalizeSpecFieldType(field.type),
    order: field.order,
    group: field.group?.trim() || undefined,
    sheetId: resolveSheetId(field.sheetId, validSheetIds, fallbackSheetId),
  };
}

function groupKeyOf(field: SpecFieldDef): string {
  return field.group?.trim() ?? '';
}

function splitGroupBuckets(fields: SpecFieldDef[]): Array<{ key: string; items: SpecFieldDef[] }> {
  const consolidated = consolidateFieldsByGroup(fields);
  const buckets: Array<{ key: string; items: SpecFieldDef[] }> = [];
  for (const f of consolidated) {
    const key = groupKeyOf(f);
    const last = buckets[buckets.length - 1];
    if (last && last.key === key) last.items.push(f);
    else buckets.push({ key, items: [f] });
  }
  return buckets;
}

function flattenBuckets(
  buckets: Array<{ key: string; items: SpecFieldDef[] }>,
  sheetId: string
): SpecFieldDef[] {
  const result: SpecFieldDef[] = [];
  for (const bucket of buckets) {
    for (const item of bucket.items) {
      result.push({ ...item, group: bucket.key || undefined, sheetId });
    }
  }
  return result;
}

function reindexGlobalOrder(fields: SpecFieldDef[]): SpecFieldDef[] {
  return fields.map((f, order) => ({ ...f, order }));
}

function updateFieldsInSheet(
  allFields: SpecFieldDef[],
  targetSheetId: string,
  updater: (sheetFields: SpecFieldDef[]) => SpecFieldDef[]
): SpecFieldDef[] {
  const sorted = [...allFields].sort((a, b) => a.order - b.order);
  const inSheet = sorted.filter((f) => f.sheetId === targetSheetId);
  const others = sorted.filter((f) => f.sheetId !== targetSheetId);
  const updatedSheetFields = updater(inSheet);
  if (updatedSheetFields === inSheet) return allFields;
  return reindexGlobalOrder([...others, ...updatedSheetFields]);
}

function replaceGroupTokenInLabel(label: string, oldGroup: string, newGroup: string): string {
  const trimmedOld = oldGroup.trim();
  const trimmedNew = newGroup.trim();
  if (!trimmedNew) return label;
  if (!trimmedOld) return `${trimmedNew} ${label}`.trim();
  const escaped = trimmedOld.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const re = new RegExp(escaped, 'gi');
  if (re.test(label)) {
    return label.replace(re, trimmedNew);
  }
  return `${trimmedNew} ${label}`.trim();
}

export function useSpecFields() {
  const [sheets, setSheets] = useState<SpecSheet[]>(loadInitialSheets);
  const [fields, setFields] = useState<SpecFieldDef[]>(() => {
    const initialSheets = loadInitialSheets();
    const validIds = new Set(initialSheets.map((s) => s.id));
    const fallbackId = initialSheets[0].id;
    const raw = hasStorageKey(STORAGE_KEYS.specFields)
      ? loadFromStorage(STORAGE_KEYS.specFields, [] as SpecFieldDef[])
      : buildSeedSpecFields();
    return raw.map((f) => normalizeStoredField(f, validIds, fallbackId));
  });

  useEffect(() => {
    saveToStorage(STORAGE_KEYS.specSheets, sheets);
  }, [sheets]);

  useEffect(() => {
    saveToStorage(STORAGE_KEYS.specFields, fields);
  }, [fields]);

  const defaultSheetId = sheets[0]?.id ?? DEFAULT_SPEC_SHEET_ID;
  const validSheetIds = new Set(sheets.map((s) => s.id));

  function targetSheetOf(sheetId?: string): string {
    return resolveSheetId(sheetId, validSheetIds, defaultSheetId);
  }

  // --- 分頁（Sheet）CRUD ---

  function addSheet(name: string): string {
    const trimmed = name.trim();
    const existing = sheets.find((s) => s.name.trim().toLowerCase() === trimmed.toLowerCase());
    if (existing) return existing.id;
    const id = newId();
    setSheets((prev) => [...prev, { id, name: trimmed }]);
    return id;
  }

  function renameSheet(id: string, name: string) {
    const trimmed = name.trim();
    if (!trimmed) return;
    setSheets((prev) => prev.map((s) => (s.id === id ? { ...s, name: trimmed } : s)));
  }

  function moveSheet(id: string, direction: 'up' | 'down') {
    setSheets((prev) => {
      const idx = prev.findIndex((s) => s.id === id);
      const swapIdx = direction === 'up' ? idx - 1 : idx + 1;
      if (idx === -1 || swapIdx < 0 || swapIdx >= prev.length) return prev;
      const next = [...prev];
      [next[idx], next[swapIdx]] = [next[swapIdx], next[idx]];
      return next;
    });
  }

  function reorderSheet(dragId: string, targetId: string, position: 'before' | 'after' = 'before') {
    if (dragId === targetId) return;
    setSheets((prev) => {
      const fromIdx = prev.findIndex((s) => s.id === dragId);
      if (fromIdx === -1) return prev;
      const next = [...prev];
      const [moved] = next.splice(fromIdx, 1);
      const toIdx = next.findIndex((s) => s.id === targetId);
      if (toIdx === -1) return prev;
      next.splice(position === 'after' ? toIdx + 1 : toIdx, 0, moved);
      return next;
    });
  }

  /**
   * 刪除分頁：至少保留 1 個分頁。
   * 若指定 reassignToSheetId，將該分頁底下的欄位安全移轉過去；
   * 否則一併刪除該分頁的欄位，並回傳被刪除的欄位 ID 供清理專案 specValues。
   */
  function deleteSheet(id: string, reassignToSheetId?: string): string[] {
    if (sheets.length <= 1) return [];
    const targetReassign =
      reassignToSheetId && reassignToSheetId !== id && validSheetIds.has(reassignToSheetId)
        ? reassignToSheetId
        : undefined;

    const deletedIds = targetReassign
      ? []
      : fields.filter((f) => f.sheetId === id).map((f) => f.id);

    setSheets((prev) => prev.filter((s) => s.id !== id));

    if (targetReassign) {
      setFields((prev) => {
        const moved = prev.filter((f) => f.sheetId === id).map((f) => ({ ...f, sheetId: targetReassign }));
        const rest = prev.filter((f) => f.sheetId !== id);
        return updateFieldsInSheet([...rest, ...moved], targetReassign, (sheetFields) =>
          flattenBuckets(splitGroupBuckets(sheetFields), targetReassign)
        );
      });
    } else {
      setFields((prev) => reindexGlobalOrder(prev.filter((f) => f.sheetId !== id)));
    }

    return deletedIds;
  }

  // --- 欄位（Field）CRUD ---

  function addField(label: string, type: SpecFieldType = '文字', group?: string, sheetId?: string) {
    const id = newId();
    const targetKey = group?.trim() ?? '';
    const resolvedSheetId = targetSheetOf(sheetId);
    setFields((prev) =>
      updateFieldsInSheet(prev, resolvedSheetId, (sheetFields) => {
        const nextField: SpecFieldDef = {
          id,
          label,
          type: normalizeSpecFieldType(type),
          order: sheetFields.length,
          group: targetKey || undefined,
          sheetId: resolvedSheetId,
        };
        const buckets = splitGroupBuckets(sheetFields);
        const targetBucket = buckets.find((b) => b.key === targetKey);
        if (targetBucket) {
          targetBucket.items.push(nextField);
        } else {
          buckets.push({ key: targetKey, items: [nextField] });
        }
        return flattenBuckets(buckets, resolvedSheetId);
      })
    );
    return id;
  }

  function addFieldsBatch(
    items: Array<{ label: string; type?: SpecFieldType }>,
    group?: string,
    sheetId?: string
  ) {
    const valid = items
      .map((item) => ({ label: item.label.trim(), type: normalizeSpecFieldType(item.type) }))
      .filter((item) => item.label.length > 0);
    if (valid.length === 0) return [];

    const createdIds = valid.map(() => newId());
    const targetKey = group?.trim() ?? '';
    const resolvedSheetId = targetSheetOf(sheetId);
    setFields((prev) =>
      updateFieldsInSheet(prev, resolvedSheetId, (sheetFields) => {
        const nextFields: SpecFieldDef[] = valid.map((item, idx) => ({
          id: createdIds[idx],
          label: item.label,
          type: item.type,
          order: sheetFields.length + idx,
          group: targetKey || undefined,
          sheetId: resolvedSheetId,
        }));
        const buckets = splitGroupBuckets(sheetFields);
        const targetBucket = buckets.find((b) => b.key === targetKey);
        if (targetBucket) {
          targetBucket.items.push(...nextFields);
        } else {
          buckets.push({ key: targetKey, items: nextFields });
        }
        return flattenBuckets(buckets, resolvedSheetId);
      })
    );
    return createdIds;
  }

  function renameField(id: string, label: string) {
    setFields((prev) => prev.map((f) => (f.id === id ? { ...f, label } : f)));
  }

  function setFieldSheet(id: string, nextSheetId: string) {
    const resolvedTarget = targetSheetOf(nextSheetId);
    setFields((prev) => {
      const target = prev.find((f) => f.id === id);
      if (!target || target.sheetId === resolvedTarget) return prev;
      const remaining = prev.filter((f) => f.id !== id);
      const moved: SpecFieldDef = { ...target, sheetId: resolvedTarget };
      return updateFieldsInSheet([...remaining, moved], resolvedTarget, (sheetFields) =>
        flattenBuckets(splitGroupBuckets(sheetFields), resolvedTarget)
      );
    });
  }

  function setFieldGroup(id: string, group: string) {
    const targetKey = group.trim();
    setFields((prev) => {
      const owner = prev.find((f) => f.id === id);
      if (!owner) return prev;
      const resolvedSheetId = targetSheetOf(owner.sheetId);
      return updateFieldsInSheet(prev, resolvedSheetId, (sheetFields) => {
        const buckets = splitGroupBuckets(sheetFields);
        let moved: SpecFieldDef | null = null;
        for (const bucket of buckets) {
          const idx = bucket.items.findIndex((f) => f.id === id);
          if (idx !== -1) {
            if (bucket.key === targetKey) return sheetFields;
            [moved] = bucket.items.splice(idx, 1);
            break;
          }
        }
        if (!moved) return sheetFields;
        const nonEmpty = buckets.filter((b) => b.items.length > 0);
        const targetBucket = nonEmpty.find((b) => b.key === targetKey);
        const updated: SpecFieldDef = { ...moved, group: targetKey || undefined, sheetId: resolvedSheetId };
        if (targetBucket) {
          targetBucket.items.push(updated);
        } else {
          nonEmpty.push({ key: targetKey, items: [updated] });
        }
        return flattenBuckets(nonEmpty, resolvedSheetId);
      });
    });
  }

  function renameGroup(oldGroup: string, newGroup: string, sheetId?: string) {
    const fromKey = oldGroup.trim();
    const toKey = newGroup.trim();
    if (fromKey === toKey) return;
    const resolvedSheetId = targetSheetOf(sheetId);
    setFields((prev) =>
      updateFieldsInSheet(prev, resolvedSheetId, (sheetFields) => {
        const buckets = splitGroupBuckets(sheetFields);
        const fromIdx = buckets.findIndex((b) => b.key === fromKey);
        if (fromIdx === -1) return sheetFields;
        const toIdx = buckets.findIndex((b) => b.key === toKey);
        if (toIdx !== -1) {
          buckets[toIdx].items.push(
            ...buckets[fromIdx].items.map((f) => ({ ...f, group: toKey || undefined }))
          );
          buckets.splice(fromIdx, 1);
        } else {
          buckets[fromIdx] = {
            key: toKey,
            items: buckets[fromIdx].items.map((f) => ({ ...f, group: toKey || undefined })),
          };
        }
        return flattenBuckets(buckets, resolvedSheetId);
      })
    );
  }

  function setGroupFieldType(groupKey: string, type: SpecFieldType, sheetId?: string) {
    const key = groupKey.trim();
    const normalized = normalizeSpecFieldType(type);
    const resolvedSheetId = targetSheetOf(sheetId);
    setFields((prev) =>
      prev.map((f) =>
        f.sheetId === resolvedSheetId && groupKeyOf(f) === key ? { ...f, type: normalized } : f
      )
    );
  }

  function duplicateGroup(sourceGroup: string, newGroupName: string, sheetId?: string) {
    const fromKey = sourceGroup.trim();
    const toKey = newGroupName.trim();
    if (!toKey) return [];
    const resolvedSheetId = targetSheetOf(sheetId);
    let createdIds: string[] = [];
    setFields((prev) =>
      updateFieldsInSheet(prev, resolvedSheetId, (sheetFields) => {
        const buckets = splitGroupBuckets(sheetFields);
        const srcIdx = buckets.findIndex((b) => b.key === fromKey);
        if (srcIdx === -1 || buckets[srcIdx].items.length === 0) return sheetFields;

        const cloned: SpecFieldDef[] = buckets[srcIdx].items.map((f, idx) => {
          const id = newId();
          return {
            ...f,
            id,
            label: replaceGroupTokenInLabel(f.label, fromKey, toKey),
            group: toKey,
            sheetId: resolvedSheetId,
            order: sheetFields.length + idx,
          };
        });
        createdIds = cloned.map((f) => f.id);

        const existingTarget = buckets.find((b) => b.key === toKey);
        if (existingTarget) {
          existingTarget.items.push(...cloned);
        } else {
          buckets.splice(srcIdx + 1, 0, { key: toKey, items: cloned });
        }
        return flattenBuckets(buckets, resolvedSheetId);
      })
    );
    return createdIds;
  }

  function moveGroup(groupKey: string, direction: 'up' | 'down', sheetId?: string) {
    const key = groupKey.trim();
    const resolvedSheetId = targetSheetOf(sheetId);
    setFields((prev) =>
      updateFieldsInSheet(prev, resolvedSheetId, (sheetFields) => {
        const buckets = splitGroupBuckets(sheetFields);
        const idx = buckets.findIndex((b) => b.key === key);
        const swapIdx = direction === 'up' ? idx - 1 : idx + 1;
        if (idx === -1 || swapIdx < 0 || swapIdx >= buckets.length) return sheetFields;
        [buckets[idx], buckets[swapIdx]] = [buckets[swapIdx], buckets[idx]];
        return flattenBuckets(buckets, resolvedSheetId);
      })
    );
  }

  function moveFieldInGroup(id: string, direction: 'up' | 'down') {
    setFields((prev) => {
      const owner = prev.find((f) => f.id === id);
      if (!owner) return prev;
      const resolvedSheetId = targetSheetOf(owner.sheetId);
      return updateFieldsInSheet(prev, resolvedSheetId, (sheetFields) => {
        const buckets = splitGroupBuckets(sheetFields);
        for (const bucket of buckets) {
          const idx = bucket.items.findIndex((f) => f.id === id);
          if (idx !== -1) {
            const swapIdx = direction === 'up' ? idx - 1 : idx + 1;
            if (swapIdx < 0 || swapIdx >= bucket.items.length) return sheetFields;
            [bucket.items[idx], bucket.items[swapIdx]] = [bucket.items[swapIdx], bucket.items[idx]];
            return flattenBuckets(buckets, resolvedSheetId);
          }
        }
        return sheetFields;
      });
    });
  }

  function reorderField(
    dragId: string,
    targetGroup: string,
    targetFieldId?: string,
    position: 'before' | 'after' = 'before'
  ) {
    if (dragId === targetFieldId) return;
    const targetKey = targetGroup.trim();
    setFields((prev) => {
      const owner = prev.find((f) => f.id === dragId);
      if (!owner) return prev;
      const resolvedSheetId = targetSheetOf(owner.sheetId);
      return updateFieldsInSheet(prev, resolvedSheetId, (sheetFields) => {
        const buckets = splitGroupBuckets(sheetFields);
        let dragged: SpecFieldDef | null = null;
        for (const bucket of buckets) {
          const idx = bucket.items.findIndex((f) => f.id === dragId);
          if (idx !== -1) {
            [dragged] = bucket.items.splice(idx, 1);
            break;
          }
        }
        if (!dragged) return sheetFields;

        const updated: SpecFieldDef = { ...dragged, group: targetKey || undefined, sheetId: resolvedSheetId };
        const nonEmpty = buckets.filter((b) => b.items.length > 0);
        let targetBucket = nonEmpty.find((b) => b.key === targetKey);
        if (!targetBucket) {
          targetBucket = { key: targetKey, items: [] };
          nonEmpty.push(targetBucket);
        }

        if (targetFieldId) {
          const targetIdx = targetBucket.items.findIndex((f) => f.id === targetFieldId);
          if (targetIdx !== -1) {
            const insertAt = position === 'after' ? targetIdx + 1 : targetIdx;
            targetBucket.items.splice(insertAt, 0, updated);
            return flattenBuckets(nonEmpty, resolvedSheetId);
          }
        }

        targetBucket.items.push(updated);
        return flattenBuckets(nonEmpty, resolvedSheetId);
      });
    });
  }

  function changeFieldType(id: string, type: SpecFieldType) {
    const normalized = normalizeSpecFieldType(type);
    setFields((prev) =>
      prev.map((f) => (f.id === id ? { ...f, type: normalized } : f))
    );
  }

  function deleteField(id: string) {
    setFields((prev) => prev.filter((f) => f.id !== id).map((f, order) => ({ ...f, order })));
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
    sheets,
    fields: [...fields].sort((a, b) => a.order - b.order),
    addSheet,
    renameSheet,
    moveSheet,
    reorderSheet,
    deleteSheet,
    addField,
    addFieldsBatch,
    renameField,
    setFieldSheet,
    setFieldGroup,
    renameGroup,
    setGroupFieldType,
    duplicateGroup,
    moveGroup,
    moveFieldInGroup,
    reorderField,
    changeFieldType,
    deleteField,
    moveField,
  };
}
