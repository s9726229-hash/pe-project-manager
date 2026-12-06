import { useEffect, useState } from 'react';
import type { Task } from '../types';
import { loadFromStorage, newId, saveToStorage, STORAGE_KEYS } from '../services/storage';
import { removeTaskById, updateTaskById } from '../services/taskUtils';
import { localTodayIso } from '../services/dateUtils';

export interface NewTaskInput {
  projectId: string;
  title: string;
  dueDate?: string;
  urgent?: boolean;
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
      status: '待辦',
      urgent: input.urgent ?? false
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

  return { tasks, addTask, updateTask, setStatus, postponeTask, addSubTask, deleteTask, reassignTasksByProject };
}
