import { useEffect, useState } from 'react';
import type { Task, TaskHorizon, TaskStatus, TaskWaitingOn } from '../types';
import { loadFromStorage, newId, saveToStorage, STORAGE_KEYS } from '../services/storage';
import { removeTaskById, updateTaskById } from '../services/taskUtils';
import { localTodayIso } from '../services/dateUtils';

export interface NewTaskInput {
  projectId: string;
  title: string;
  dueDate?: string;
  urgent?: boolean;
  notes?: string;
  horizon?: TaskHorizon;
  waitingOn?: TaskWaitingOn;
  source?: string;
  recordedDate?: string;
  externalRef?: string;
  status?: TaskStatus;
}

export interface SyncMemoUpdateOp {
  id: string;
  patch: Partial<Task>;
}

export interface SyncMemoBatch {
  toCreate: NewTaskInput[];
  toUpdate: SyncMemoUpdateOp[];
  toCompleteIds: string[];
}

function reassignTaskTree(task: Task, fromProjectId: string, toProjectId: string): Task {
  const nextProjectId = task.projectId === fromProjectId ? toProjectId : task.projectId;
  const nextSubTasks = task.subTasks?.map((sub) => reassignTaskTree(sub, fromProjectId, toProjectId));
  if (nextProjectId === task.projectId && !nextSubTasks) return task;
  return { ...task, projectId: nextProjectId, ...(nextSubTasks ? { subTasks: nextSubTasks } : {}) };
}

function applyProjectIdTree(task: Task, projectId: string): Task {
  return {
    ...task,
    projectId,
    ...(task.subTasks ? { subTasks: task.subTasks.map((sub) => applyProjectIdTree(sub, projectId)) } : {}),
  };
}

export function useTasks() {
  const [tasks, setTasks] = useState<Task[]>(() => loadFromStorage(STORAGE_KEYS.tasks, [] as Task[]));

  useEffect(() => {
    saveToStorage(STORAGE_KEYS.tasks, tasks);
  }, [tasks]);

  function addTask(input: NewTaskInput) {
    const task: Task = {
      id: newId(),
      projectId: input.projectId,
      title: input.title,
      dueDate: input.dueDate,
      status: input.status ?? '待辦',
      urgent: input.urgent ?? false,
      ...(input.notes ? { notes: input.notes } : {}),
      ...(input.horizon ? { horizon: input.horizon } : {}),
      ...(input.waitingOn ? { waitingOn: input.waitingOn } : {}),
      ...(input.source ? { source: input.source } : {}),
      ...(input.recordedDate ? { recordedDate: input.recordedDate } : {}),
      ...(input.externalRef ? { externalRef: input.externalRef } : {}),
    };
    setTasks((prev) => [...prev, task]);
    return task.id;
  }

  function updateTask(id: string, patch: Partial<Task>) {
    setTasks((prev) =>
      updateTaskById(prev, id, (t) => {
        const merged: Task = { ...t, ...patch };
        if ('status' in patch && patch.status !== undefined) {
          merged.completedAt = patch.status === '已完成' ? (patch.completedAt ?? t.completedAt ?? localTodayIso()) : undefined;
        }
        if (patch.projectId && patch.projectId !== t.projectId && merged.subTasks?.length) {
          return applyProjectIdTree(merged, patch.projectId);
        }
        return merged;
      })
    );
  }

  function setStatus(id: string, status: Task['status']) {
    updateTask(id, { status, completedAt: status === '已完成' ? localTodayIso() : undefined });
  }

  // 調整到期日：清空時存成 undefined；只有真正往後順延時才記錄順延歷史。
  function postponeTask(id: string, newDate: string, reason?: string) {
    const normalizedDate = newDate.trim() || undefined;
    setTasks((prev) =>
      updateTaskById(prev, id, (t) => {
        if (!normalizedDate || !t.dueDate || normalizedDate <= t.dueDate) {
          return { ...t, dueDate: normalizedDate };
        }
        const entry = { oldDate: t.dueDate, newDate: normalizedDate, reason };
        return { ...t, dueDate: normalizedDate, postponeHistory: [...(t.postponeHistory ?? []), entry] };
      })
    );
  }

  function addSubTask(parentId: string, title: string, dueDate?: string) {
    setTasks((prev) =>
      updateTaskById(prev, parentId, (t) => ({
        ...t,
        subTasks: [
          ...(t.subTasks ?? []),
          { id: newId(), projectId: t.projectId, title, status: '待辦', dueDate }
        ],
        // 一旦有子任務，父項目自己的狀態/到期日就不算數，改由子任務推算——跟 Milestone 群組規則一樣。
        dueDate: undefined,
        status: undefined,
        urgent: undefined,
        postponeHistory: undefined,
        completedAt: undefined
      }))
    );
  }

  function deleteTask(id: string) {
    setTasks((prev) => removeTaskById(prev, id));
  }

  function reassignTasksByProject(fromProjectId: string, toProjectId: string) {
    if (fromProjectId === toProjectId) return;
    setTasks((prev) => prev.map((t) => reassignTaskTree(t, fromProjectId, toProjectId)));
  }

  function syncMemoTasks(batch: SyncMemoBatch) {
    const today = localTodayIso();
    setTasks((prev) => {
      let next = prev;
      for (const { id, patch } of batch.toUpdate) {
        next = updateTaskById(next, id, (t) => {
          const merged: Task = { ...t, ...patch };
          if (patch.projectId && patch.projectId !== t.projectId && merged.subTasks?.length) {
            return applyProjectIdTree(merged, patch.projectId);
          }
          return merged;
        });
      }
      for (const id of batch.toCompleteIds) {
        next = updateTaskById(next, id, (t) => ({
          ...t,
          status: '已完成',
          completedAt: t.completedAt ?? today,
        }));
      }
      const created: Task[] = batch.toCreate.map((input) => ({
        id: newId(),
        projectId: input.projectId,
        title: input.title,
        dueDate: input.dueDate,
        status: input.status ?? '待辦',
        urgent: input.urgent ?? false,
        ...(input.notes ? { notes: input.notes } : {}),
        ...(input.horizon ? { horizon: input.horizon } : {}),
        ...(input.waitingOn ? { waitingOn: input.waitingOn } : {}),
        ...(input.source ? { source: input.source } : {}),
        ...(input.recordedDate ? { recordedDate: input.recordedDate } : {}),
        ...(input.externalRef ? { externalRef: input.externalRef } : {}),
      }));
      return [...next, ...created];
    });
  }

  return {
    tasks,
    addTask,
    updateTask,
    setStatus,
    postponeTask,
    addSubTask,
    deleteTask,
    reassignTasksByProject,
    syncMemoTasks,
  };
}
