import { useEffect, useState } from 'react';
import type { Milestone, Project, ProjectStatus } from '../types';
import { loadFromStorage, newId, saveToStorage, STORAGE_KEYS } from '../services/storage';
import { isProjectFullyDone } from '../services/milestoneUtils';
import { localTodayIso } from '../services/dateUtils';

// 固定 id 的虛擬專案，讓沒有對應真實 NPI 專案的雜項待辦事項有地方掛。
// 不算「真的」專案，Project 列表頁會把它濾掉，但 Task 建立時的專案選單看得到。
export const DEFAULT_PROJECT_ID = 'default-misc-project';

function buildDefaultProject(): Project {
  return {
    id: DEFAULT_PROJECT_ID,
    name: '日常行政/雜項',
    productLine: '',
    grade: '',
    startDate: localTodayIso(),
    appliedTemplateId: '',
    status: '進行中',
    owner: '',
    notes: '',
    milestones: []
  };
}

export interface NewProjectInput {
  name: string;
  productLine: string;
  grade: string;
  notes?: string;
  startDate: string;
  appliedTemplateId: string;
  owner: string;
  milestones: Milestone[];
  programId?: string;
}

export function useProjects() {
  const [projects, setProjects] = useState<Project[]>(() => {
    const stored = loadFromStorage(STORAGE_KEYS.projects, [] as Project[]);
    return stored.some((p) => p.id === DEFAULT_PROJECT_ID) ? stored : [buildDefaultProject(), ...stored];
  });

  useEffect(() => {
    saveToStorage(STORAGE_KEYS.projects, projects);
  }, [projects]);

  function addProject(input: NewProjectInput) {
    const project: Project = {
      id: newId(),
      name: input.name,
      productLine: input.productLine,
      grade: input.grade,
      startDate: input.startDate,
      appliedTemplateId: input.appliedTemplateId,
      status: '進行中',
      owner: input.owner,
      notes: input.notes ?? '',
      milestones: input.milestones,
      programId: input.programId
    };
    setProjects((prev) => [...prev, project]);
    return project.id;
  }

  function updateProject(id: string, patch: Partial<Project>) {
    setProjects((prev) => prev.map((p) => (p.id === id ? { ...p, ...patch } : p)));
  }

  function setStatus(id: string, status: ProjectStatus) {
    updateProject(id, { status });
  }

  // 專案底下的里程碑全部完成時，自動把專案狀態同步成「已完成」；
  // 如果又有項目變回未完成，且目前狀態是「已完成」（代表是被這裡自動設的），改回「進行中」。
  // 「暫停」「取消」是使用者自己的手動判斷，不去動它。
  function updateMilestones(id: string, milestones: Milestone[]) {
    setProjects((prev) =>
      prev.map((p) => {
        if (p.id !== id) return p;
        const allDone = isProjectFullyDone(milestones);
        let status = p.status;
        if (p.status === '進行中' && allDone) status = '已完成';
        else if (p.status === '已完成' && !allDone) status = '進行中';
        return { ...p, milestones, status };
      })
    );
  }

  function deleteProject(id: string) {
    if (id === DEFAULT_PROJECT_ID) return;
    setProjects((prev) => prev.filter((p) => p.id !== id));
  }

  function clearProgramFromProjects(programId: string) {
    setProjects((prev) => prev.map((p) => (p.programId === programId ? { ...p, programId: undefined } : p)));
  }

  function reassignProgramForProjects(fromProgramId: string, toProgramId: string) {
    if (fromProgramId === toProgramId) return;
    setProjects((prev) => prev.map((p) => (p.programId === fromProgramId ? { ...p, programId: toProgramId } : p)));
  }

  // 規格欄位在「清單 ↔ 文字」間切換型別時，自動把既有專案的欄位值轉成對應型別，避免資料隱形。
  function convertSpecFieldValues(fieldId: string, toList: boolean) {
    setProjects((prev) =>
      prev.map((p) => {
        if (!p.specValues || !(fieldId in p.specValues)) return p;
        const current = p.specValues[fieldId];
        if (toList) {
          if (Array.isArray(current)) return p;
          const items = current.split(/[\n,]+/).map((s) => s.trim()).filter(Boolean);
          return { ...p, specValues: { ...p.specValues, [fieldId]: items } };
        }
        if (typeof current === 'string') return p;
        return { ...p, specValues: { ...p.specValues, [fieldId]: current.filter(Boolean).join(', ') } };
      })
    );
  }

  function removeSpecFieldFromProjects(fieldId: string) {
    setProjects((prev) =>
      prev.map((p) => {
        if (!p.specValues || !(fieldId in p.specValues)) return p;
        const nextSpec = { ...p.specValues };
        delete nextSpec[fieldId];
        return { ...p, specValues: nextSpec };
      })
    );
  }

  return {
    projects,
    addProject,
    updateProject,
    setStatus,
    updateMilestones,
    deleteProject,
    clearProgramFromProjects,
    reassignProgramForProjects,
    convertSpecFieldValues,
    removeSpecFieldFromProjects,
  };
}
