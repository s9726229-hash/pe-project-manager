import type { KnowledgeCategory, KnowledgeNote, Milestone, Note, Program, Project, SampleLot, Task } from '../types';
import { DEFAULT_PROJECT_ID } from '../hooks/useProjects';
import { formatProjectShortLabel, resolveTaskScopeLabel } from './projectUtils';
import { stripHtml } from './richText';
import { formatExternalRefBadge } from './workMemoImport';

export type SearchResultKind = 'project' | 'task' | 'note' | 'knowledge' | 'sample';

export interface SearchResult {
  kind: SearchResultKind;
  id: string;
  title: string;
  subtitle: string;
  projectId?: string;
}

function hit(query: string, ...fields: (string | undefined | null)[]): boolean {
  const q = query.toLowerCase();
  return fields.some((f) => f?.toLowerCase().includes(q));
}

function flattenTasks(tasks: Task[]): Task[] {
  const out: Task[] = [];
  function walk(t: Task) { out.push(t); t.subTasks?.forEach(walk); }
  tasks.forEach(walk);
  return out;
}

function collectMilestoneTexts(milestones: Milestone[]): string[] {
  const out: string[] = [];
  for (const m of milestones) {
    out.push(m.name);
    if (m.owner) out.push(m.owner);
    if (m.subMilestones?.length) out.push(...collectMilestoneTexts(m.subMilestones));
  }
  return out;
}

function collectSpecTexts(specValues: Project['specValues']): string[] {
  if (!specValues) return [];
  const out: string[] = [];
  for (const val of Object.values(specValues)) {
    if (typeof val === 'string') out.push(val);
    else if (Array.isArray(val)) out.push(...val);
  }
  return out;
}

export function globalSearch(
  query: string,
  data: {
    projects: Project[];
    programs: Program[];
    tasks: Task[];
    notes: Note[];
    knowledgeNotes: KnowledgeNote[];
    knowledgeCategories: KnowledgeCategory[];
    samples?: SampleLot[];
  }
): SearchResult[] {
  const q = query.trim();
  if (!q) return [];
  const results: SearchResult[] = [];

  // 專案（排除系統虛擬的「日常行政/雜項」專案；同時比對主控名稱、規格值與里程碑）
  for (const p of data.projects) {
    if (p.id === DEFAULT_PROJECT_ID) continue;
    const program = data.programs.find((pg) => pg.id === p.programId);
    if (
      hit(
        q,
        p.name,
        p.productLine,
        p.grade,
        p.owner,
        p.notes,
        program?.name,
        ...collectSpecTexts(p.specValues),
        ...collectMilestoneTexts(p.milestones),
      )
    ) {
      results.push({
        kind: 'project',
        id: p.id,
        title: formatProjectShortLabel(p),
        subtitle: program ? `主控/Other：${program.name}` : (p.productLine || '獨立專案'),
      });
    }
  }

  // 待辦（含子任務、備註、受阻原因、來源與備忘編號）
  for (const t of flattenTasks(data.tasks)) {
    const refBadge = formatExternalRefBadge(t.externalRef);
    if (hit(q, t.title, t.notes, t.blocker, t.source, t.externalRef, refBadge)) {
      const scope = resolveTaskScopeLabel(t.projectId, data.projects, data.programs);
      const parts = [refBadge, t.waitingOn === 'other' ? '等對方' : undefined, scope, t.source].filter(Boolean);
      results.push({
        kind: 'task',
        id: t.id,
        title: t.title,
        subtitle: parts.join(' · '),
      });
    }
  }

  // 備忘事項
  for (const n of data.notes) {
    const text = stripHtml(n.content);
    if (hit(q, text)) {
      const project = data.projects.find((p) => p.id === n.projectId);
      results.push({
        kind: 'note',
        id: n.id,
        title: text.slice(0, 60) + (text.length > 60 ? '…' : ''),
        subtitle: `備忘事項 · ${project?.name ?? ''}`,
        projectId: n.projectId,
      });
    }
  }

  // 知識庫
  for (const kn of data.knowledgeNotes) {
    const text = stripHtml(kn.content);
    if (hit(q, kn.title, text)) {
      const cat = data.knowledgeCategories.find((c) => c.id === kn.categoryId);
      results.push({
        kind: 'knowledge',
        id: kn.id,
        title: kn.title || text.slice(0, 60),
        subtitle: `知識庫 · ${cat?.name ?? ''}`,
      });
    }
  }

  // 樣品（搜尋 BOM 料號、領料單號、PCB 板號、容量、板廠、送測單號與對象）
  for (const lot of data.samples ?? []) {
    const project = lot.projectId ? data.projects.find((p) => p.id === lot.projectId) : undefined;
    const allocTexts = lot.allocations.flatMap((a) => [a.recipient, a.ticketNo, a.testItem, a.note]);
    if (
      hit(
        q,
        lot.pcbNo,
        lot.bomPartNo,
        lot.requisitionNo,
        lot.capacity,
        lot.vendor,
        lot.note,
        project?.name,
        ...allocTexts,
      )
    ) {
      const titleParts = [project?.name || lot.pcbNo || '未命名樣品', lot.capacity, lot.vendor].filter(Boolean);
      const subParts = [
        lot.bomPartNo ? `BOM：${lot.bomPartNo}` : undefined,
        lot.requisitionNo ? `領料：${lot.requisitionNo}` : undefined,
        lot.onAccount ? '有掛帳' : undefined,
      ].filter(Boolean);
      results.push({
        kind: 'sample',
        id: lot.id,
        title: titleParts.join(' · '),
        subtitle: subParts.join(' · ') || '樣品批次',
        projectId: lot.projectId,
      });
    }
  }

  return results;
}
