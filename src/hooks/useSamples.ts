import { useEffect, useState } from 'react';
import type { SampleAllocation, SampleLot } from '../types';
import { loadFromStorage, newId, saveToStorage, STORAGE_KEYS } from '../services/storage';
import { localTodayIso } from '../services/dateUtils';

export interface NewSampleLotInput {
  projectId?: string;
  pcbNo: string;
  bomPartNo: string;
  requisitionNo: string;
  capacity: string;
  vendor: string;
  totalQty: number;
  onAccount: boolean;
  note?: string;
}

export type NewSampleAllocationInput = Omit<SampleAllocation, 'id'>;

export function useSamples() {
  const [lots, setLots] = useState<SampleLot[]>(() =>
    loadFromStorage(STORAGE_KEYS.samples, [] as SampleLot[])
  );

  useEffect(() => {
    saveToStorage(STORAGE_KEYS.samples, lots);
  }, [lots]);

  function addLot(input: NewSampleLotInput): string {
    const now = new Date().toISOString();
    const id = newId();
    const lot: SampleLot = {
      id,
      projectId: input.projectId || undefined,
      pcbNo: input.pcbNo.trim(),
      bomPartNo: input.bomPartNo.trim(),
      requisitionNo: input.requisitionNo.trim(),
      capacity: input.capacity.trim(),
      vendor: input.vendor.trim(),
      totalQty: Math.max(0, Math.floor(Number(input.totalQty) || 0)),
      onAccount: input.onAccount,
      note: (input.note ?? '').trim(),
      allocations: [],
      createdAt: now,
      updatedAt: now,
    };
    setLots((prev) => [lot, ...prev]);
    return id;
  }

  function updateLot(id: string, patch: Partial<Omit<SampleLot, 'id' | 'createdAt'>>) {
    const now = new Date().toISOString();
    setLots((prev) =>
      prev.map((lot) => (lot.id === id ? { ...lot, ...patch, updatedAt: now } : lot))
    );
  }

  function deleteLot(id: string) {
    setLots((prev) => prev.filter((lot) => lot.id !== id));
  }

  function addAllocation(lotId: string, input: NewSampleAllocationInput): SampleAllocation {
    const alloc: SampleAllocation = {
      ...input,
      id: newId(),
      qty: Math.max(1, Math.floor(Number(input.qty) || 1)),
      recipient: input.recipient.trim(),
      date: input.date || localTodayIso(),
      dueReturnDate: input.dueReturnDate?.trim() || undefined,
      returnedAt: input.returnedAt?.trim() || undefined,
      ticketNo: input.ticketNo?.trim() || undefined,
      testItem: input.testItem?.trim() || undefined,
      specFieldId: input.specFieldId || undefined,
      note: input.note?.trim() || undefined,
    };
    const now = new Date().toISOString();
    setLots((prev) =>
      prev.map((lot) =>
        lot.id === lotId
          ? { ...lot, allocations: [...lot.allocations, alloc], updatedAt: now }
          : lot
      )
    );
    return alloc;
  }

  function updateAllocation(
    lotId: string,
    allocId: string,
    patch: Partial<Omit<SampleAllocation, 'id'>>
  ) {
    const now = new Date().toISOString();
    setLots((prev) =>
      prev.map((lot) =>
        lot.id === lotId
          ? {
              ...lot,
              allocations: lot.allocations.map((a) =>
                a.id === allocId ? { ...a, ...patch } : a
              ),
              updatedAt: now,
            }
          : lot
      )
    );
  }

  function toggleReturnAllocation(lotId: string, allocId: string) {
    const now = new Date().toISOString();
    const today = localTodayIso();
    setLots((prev) =>
      prev.map((lot) =>
        lot.id === lotId
          ? {
              ...lot,
              allocations: lot.allocations.map((a) =>
                a.id === allocId
                  ? { ...a, returnedAt: a.returnedAt ? undefined : today }
                  : a
              ),
              updatedAt: now,
            }
          : lot
      )
    );
  }

  function deleteAllocation(lotId: string, allocId: string) {
    const now = new Date().toISOString();
    setLots((prev) =>
      prev.map((lot) =>
        lot.id === lotId
          ? {
              ...lot,
              allocations: lot.allocations.filter((a) => a.id !== allocId),
              updatedAt: now,
            }
          : lot
      )
    );
  }

  function unlinkProject(projectId: string) {
    const now = new Date().toISOString();
    setLots((prev) =>
      prev.map((lot) =>
        lot.projectId === projectId
          ? { ...lot, projectId: undefined, updatedAt: now }
          : lot
      )
    );
  }

  return {
    lots,
    addLot,
    updateLot,
    deleteLot,
    addAllocation,
    updateAllocation,
    toggleReturnAllocation,
    deleteAllocation,
    unlinkProject,
  };
}
