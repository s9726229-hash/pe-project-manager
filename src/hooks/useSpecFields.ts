import { useEffect, useState } from 'react';
import type { SpecFieldDef, SpecFieldType } from '../types';
import { hasStorageKey, loadFromStorage, newId, saveToStorage, STORAGE_KEYS } from '../services/storage';
import { buildSeedSpecFields } from '../services/seedSpecFields';
import { consolidateFieldsByGroup, normalizeSpecFieldType } from '../services/specMatrixUtils';

function normalizeStoredField(field: SpecFieldDef): SpecFieldDef {
  return {
    id: field.id,
    label: field.label,
    type: normalizeSpecFieldType(field.type),
    order: field.order,
    group: field.group?.trim() || undefined,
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

function flattenBuckets(buckets: Array<{ key: string; items: SpecFieldDef[] }>): SpecFieldDef[] {
  const result: SpecFieldDef[] = [];
  for (const bucket of buckets) {
    for (const item of bucket.items) {
      result.push({ ...item, group: bucket.key || undefined });
    }
  }
  return result.map((f, order) => ({ ...f, order }));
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
  const [fields, setFields] = useState<SpecFieldDef[]>(() =>
    hasStorageKey(STORAGE_KEYS.specFields)
      ? loadFromStorage(STORAGE_KEYS.specFields, [] as SpecFieldDef[]).map(normalizeStoredField)
      : buildSeedSpecFields()
  );

  useEffect(() => {
    saveToStorage(STORAGE_KEYS.specFields, fields);
  }, [fields]);

  function addField(label: string, type: SpecFieldType = '文字', group?: string) {
    const id = newId();
    const targetKey = group?.trim() ?? '';
    setFields((prev) => {
      const nextField: SpecFieldDef = {
        id,
        label,
        type: normalizeSpecFieldType(type),
        order: prev.length,
        group: targetKey || undefined,
      };
      const buckets = splitGroupBuckets(prev);
      const targetBucket = buckets.find((b) => b.key === targetKey);
      if (targetBucket) {
        targetBucket.items.push(nextField);
      } else {
        buckets.push({ key: targetKey, items: [nextField] });
      }
      return flattenBuckets(buckets);
    });
    return id;
  }

  function addFieldsBatch(items: Array<{ label: string; type?: SpecFieldType }>, group?: string) {
    const valid = items
      .map((item) => ({ label: item.label.trim(), type: normalizeSpecFieldType(item.type) }))
      .filter((item) => item.label.length > 0);
    if (valid.length === 0) return [];

    const createdIds = valid.map(() => newId());
    const targetKey = group?.trim() ?? '';
    setFields((prev) => {
      const nextFields: SpecFieldDef[] = valid.map((item, idx) => ({
        id: createdIds[idx],
        label: item.label,
        type: item.type,
        order: prev.length + idx,
        group: targetKey || undefined,
      }));
      const buckets = splitGroupBuckets(prev);
      const targetBucket = buckets.find((b) => b.key === targetKey);
      if (targetBucket) {
        targetBucket.items.push(...nextFields);
      } else {
        buckets.push({ key: targetKey, items: nextFields });
      }
      return flattenBuckets(buckets);
    });
    return createdIds;
  }

  function renameField(id: string, label: string) {
    setFields((prev) => prev.map((f) => (f.id === id ? { ...f, label } : f)));
  }

  function setFieldGroup(id: string, group: string) {
    const targetKey = group.trim();
    setFields((prev) => {
      const buckets = splitGroupBuckets(prev);
      let moved: SpecFieldDef | null = null;
      for (const bucket of buckets) {
        const idx = bucket.items.findIndex((f) => f.id === id);
        if (idx !== -1) {
          if (bucket.key === targetKey) return prev;
          [moved] = bucket.items.splice(idx, 1);
          break;
        }
      }
      if (!moved) return prev;
      const nonEmpty = buckets.filter((b) => b.items.length > 0);
      const targetBucket = nonEmpty.find((b) => b.key === targetKey);
      const updated: SpecFieldDef = { ...moved, group: targetKey || undefined };
      if (targetBucket) {
        targetBucket.items.push(updated);
      } else {
        nonEmpty.push({ key: targetKey, items: [updated] });
      }
      return flattenBuckets(nonEmpty);
    });
  }

  function renameGroup(oldGroup: string, newGroup: string) {
    const fromKey = oldGroup.trim();
    const toKey = newGroup.trim();
    if (fromKey === toKey) return;
    setFields((prev) => {
      const buckets = splitGroupBuckets(prev);
      const fromIdx = buckets.findIndex((b) => b.key === fromKey);
      if (fromIdx === -1) return prev;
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
      return flattenBuckets(buckets);
    });
  }

  function duplicateGroup(sourceGroup: string, newGroupName: string) {
    const fromKey = sourceGroup.trim();
    const toKey = newGroupName.trim();
    if (!toKey) return [];
    let createdIds: string[] = [];
    setFields((prev) => {
      const buckets = splitGroupBuckets(prev);
      const srcIdx = buckets.findIndex((b) => b.key === fromKey);
      if (srcIdx === -1 || buckets[srcIdx].items.length === 0) return prev;

      const cloned: SpecFieldDef[] = buckets[srcIdx].items.map((f, idx) => {
        const id = newId();
        return {
          ...f,
          id,
          label: replaceGroupTokenInLabel(f.label, fromKey, toKey),
          group: toKey,
          order: prev.length + idx,
        };
      });
      createdIds = cloned.map((f) => f.id);

      const existingTarget = buckets.find((b) => b.key === toKey);
      if (existingTarget) {
        existingTarget.items.push(...cloned);
      } else {
        buckets.splice(srcIdx + 1, 0, { key: toKey, items: cloned });
      }
      return flattenBuckets(buckets);
    });
    return createdIds;
  }

  function moveGroup(groupKey: string, direction: 'up' | 'down') {
    const key = groupKey.trim();
    setFields((prev) => {
      const buckets = splitGroupBuckets(prev);
      const idx = buckets.findIndex((b) => b.key === key);
      const swapIdx = direction === 'up' ? idx - 1 : idx + 1;
      if (idx === -1 || swapIdx < 0 || swapIdx >= buckets.length) return prev;
      [buckets[idx], buckets[swapIdx]] = [buckets[swapIdx], buckets[idx]];
      return flattenBuckets(buckets);
    });
  }

  function moveFieldInGroup(id: string, direction: 'up' | 'down') {
    setFields((prev) => {
      const buckets = splitGroupBuckets(prev);
      for (const bucket of buckets) {
        const idx = bucket.items.findIndex((f) => f.id === id);
        if (idx !== -1) {
          const swapIdx = direction === 'up' ? idx - 1 : idx + 1;
          if (swapIdx < 0 || swapIdx >= bucket.items.length) return prev;
          [bucket.items[idx], bucket.items[swapIdx]] = [bucket.items[swapIdx], bucket.items[idx]];
          return flattenBuckets(buckets);
        }
      }
      return prev;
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
      const buckets = splitGroupBuckets(prev);
      let dragged: SpecFieldDef | null = null;
      for (const bucket of buckets) {
        const idx = bucket.items.findIndex((f) => f.id === dragId);
        if (idx !== -1) {
          [dragged] = bucket.items.splice(idx, 1);
          break;
        }
      }
      if (!dragged) return prev;

      const updated: SpecFieldDef = { ...dragged, group: targetKey || undefined };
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
          return flattenBuckets(nonEmpty);
        }
      }

      targetBucket.items.push(updated);
      return flattenBuckets(nonEmpty);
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
    fields: [...fields].sort((a, b) => a.order - b.order),
    addField,
    addFieldsBatch,
    renameField,
    setFieldGroup,
    renameGroup,
    duplicateGroup,
    moveGroup,
    moveFieldInGroup,
    reorderField,
    changeFieldType,
    deleteField,
    moveField
  };
}
