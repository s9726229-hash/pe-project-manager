import type { Program, Project } from '../types';
import { DEFAULT_PROJECT_ID } from '../hooks/useProjects';

export const PROGRAM_TASK_PREFIX = 'program:';

export function toProgramTaskProjectId(programId: string): string {
  return `${PROGRAM_TASK_PREFIX}${programId}`;
}

export function extractProgramIdFromTaskProjectId(projectId: string): string | null {
  if (!projectId.startsWith(PROGRAM_TASK_PREFIX)) return null;
  const id = projectId.slice(PROGRAM_TASK_PREFIX.length);
  return id || null;
}

/**
 * 專案簡稱：當備註有簡短識別資訊（如客戶名 HP / DELL / META / 中性）時附在括號裡，
 * 避免多個同機種專案（如兩筆 M.2 2280-D5-M-H1）在清單、選單與總表中難以區分。
 */
export function formatProjectShortLabel(project: Pick<Project, 'name' | 'notes'>): string {
  const note = project.notes?.trim() ?? '';
  if (note && note.length <= 20 && !project.name.includes(note)) {
    return `${project.name} (${note})`;
  }
  return project.name;
}

/**
 * 專案完整識別名：含主控/Other 前綴與簡短備註（例：E28 · M.2 2280-D5-M-H1 (HP)）。
 * 若沒有主控也沒有備註，原樣回傳 project.name。
 */
export function formatProjectFullLabel(
  project: Pick<Project, 'name' | 'notes' | 'programId'>,
  programs: Program[] = []
): string {
  const short = formatProjectShortLabel(project);
  const program = project.programId ? programs.find((pg) => pg.id === project.programId) : undefined;
  return program ? `${program.name} · ${short}` : short;
}

/**
 * 解析任務所屬標籤（支援單一專案、主控平台層級 `program:<id>`、日常行政/雜項）。
 */
export function resolveTaskScopeLabel(
  projectId: string,
  projects: Project[],
  programs: Program[] = []
): string {
  if (projectId === DEFAULT_PROJECT_ID) return '日常行政/雜項';
  const programId = extractProgramIdFromTaskProjectId(projectId);
  if (programId) {
    const program = programs.find((pg) => pg.id === programId);
    return program ? `主控：${program.name}` : '未歸屬主控';
  }
  const project = projects.find((p) => p.id === projectId);
  if (!project) return '未歸屬專案';
  if (project.id === DEFAULT_PROJECT_ID) return project.name;
  return formatProjectFullLabel(project, programs);
}
