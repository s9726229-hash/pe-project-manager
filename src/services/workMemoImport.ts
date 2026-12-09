import type { Program, Project, Task, TaskHorizon, TaskWaitingOn } from '../types';
import type { NewTaskInput, SyncMemoBatch, SyncMemoUpdateOp } from '../hooks/useTasks';
import { DEFAULT_PROJECT_ID } from '../hooks/useProjects';
import { toProgramTaskProjectId } from './projectUtils';
import { getEffectiveStatus } from './taskUtils';

export type WorkMemoMode = 'full' | 'delta';

export interface ParsedMemoItem {
  externalRef: string;
  displayRef: string; // e.g. "#100" or "#L2"
  memoNumber?: string;
  horizon: TaskHorizon;
  waitingOn: TaskWaitingOn;
  title: string;
  notes?: string;
  source?: string;
  recordedDate?: string;
  dueDate?: string;
  suggestClose?: boolean;
  statusOnly?: boolean;
}

export interface ParsedRemovedMemoItem {
  externalRef: string;
  displayRef: string;
  memoNumber?: string;
  horizon: TaskHorizon;
  title: string;
  reason?: string;
}

export interface ParsedWorkMemoResult {
  mode: WorkMemoMode;
  items: ParsedMemoItem[];
  removedItems: ParsedRemovedMemoItem[];
  lastUpdated?: string;
  sectionCount: number;
}

export interface MemoProjectSuggestion {
  projectId: string;
  reason?: string;
}

export interface MemoCreateDraft {
  key: string;
  item: ParsedMemoItem;
  projectId: string;
  matchReason?: string;
  selected: boolean;
}

export interface MemoUpdateDraft {
  key: string;
  taskId: string;
  existingTask: Task;
  item: ParsedMemoItem;
  projectId: string;
  patch: Partial<Task>;
  changes: string[];
  selected: boolean;
  wasCompleted?: boolean;
}

export interface MemoMissingDraft {
  taskId: string;
  task: Task;
  selected: boolean;
  reason?: string;
  displayRef?: string;
}

export interface MemoImportPlan {
  mode: WorkMemoMode;
  createItems: MemoCreateDraft[];
  updateItems: MemoUpdateDraft[];
  missingTasks: MemoMissingDraft[];
  unchangedCount: number;
}

function stripMarkdownInline(raw: string): string {
  return raw.replace(/^\s*(?:\*\*|__|`)([\s\S]*?)(?:\*\*|__|`)\s*$/, '$1').trim();
}

function cleanCell(raw: string | undefined): string | undefined {
  if (!raw) return undefined;
  const trimmed = raw.replace(/\\\|/g, '|').trim();
  const unwrapped = stripMarkdownInline(trimmed);
  if (
    !unwrapped ||
    unwrapped === '—' ||
    unwrapped === '-' ||
    unwrapped === '–' ||
    unwrapped === '無' ||
    unwrapped === '（無）' ||
    unwrapped === '(無)' ||
    unwrapped === '無異動' ||
    unwrapped === '本日無異動' ||
    unwrapped.toUpperCase() === 'N/A'
  ) {
    return undefined;
  }
  return unwrapped;
}

function parseMemoNumberCell(raw: string | undefined): { num?: string; impliedHorizon?: TaskHorizon } {
  const cleaned = cleanCell(raw);
  if (!cleaned) return {};
  const noHash = cleaned.replace(/^#\s*/, '').trim();
  const longMatch = noHash.match(/^L(\d+)$/i);
  if (longMatch) {
    return { num: longMatch[1], impliedHorizon: 'long' };
  }
  return { num: noHash };
}

function parseIsoDateCell(raw: string | undefined): string | undefined {
  const cleaned = cleanCell(raw);
  if (!cleaned) return undefined;
  const match = cleaned.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})(?:[\sT].*)?$/);
  if (!match) return undefined;
  const [, y, m, d] = match;
  return `${y}-${m.padStart(2, '0')}-${d.padStart(2, '0')}`;
}

function splitMarkdownRow(line: string): string[] {
  const trimmed = line.trim();
  const stripped = trimmed.replace(/^\|/, '').replace(/\|$/, '');
  const cells: string[] = [];
  let current = '';
  for (let i = 0; i < stripped.length; i += 1) {
    if (stripped[i] === '\\' && stripped[i + 1] === '|') {
      current += '\\|';
      i += 1;
      continue;
    }
    if (stripped[i] === '|') {
      cells.push(current.trim());
      current = '';
      continue;
    }
    current += stripped[i];
  }
  cells.push(current.trim());
  return cells;
}

function isSeparatorRow(line: string): boolean {
  const cells = splitMarkdownRow(line);
  return cells.length >= 2 && cells.every((cell) => /^:?-{1,}:?$/.test(cell.replace(/\s+/g, '')));
}

function detectHorizon(text: string): TaskHorizon | null {
  if (text.includes('短期')) return 'short';
  if (text.includes('長期')) return 'long';
  return null;
}

function detectWaitingOn(text: string): TaskWaitingOn | null {
  if (text.includes('等對方') || text.includes('等待對方')) return 'other';
  if (text.includes('待我') || text.includes('待本人')) return 'me';
  return null;
}

function detectSection(headingText: string): { horizon: TaskHorizon; waitingOn: TaskWaitingOn } | null {
  // 先剝除括號內補充（例如「短期・待我處理（自「等對方回覆」移入）」），避免被舊分類文字干擾。
  const core = headingText.replace(/[（(][^）)]*[）)]/g, '').trim();
  const horizon = detectHorizon(core) ?? detectHorizon(headingText);
  if (!horizon) return null;

  const waitingOn = detectWaitingOn(core) ?? detectWaitingOn(headingText);
  if (!waitingOn) return null;

  return { horizon, waitingOn };
}

type DeltaSectionKind = 'add' | 'update' | 'remove';

function detectDeltaSection(headingText: string): DeltaSectionKind | null {
  if (/已移除|移除|已結案|結案|刪除/.test(headingText)) return 'remove';
  if (/進展|狀態更新|項目更新|狀態異動|異動|變更|更新/.test(headingText)) return 'update';
  if (/新增|新項目|新建立/.test(headingText)) return 'add';
  return null;
}

type ColumnRole = 'num' | 'title' | 'description' | 'source' | 'recordedDate' | 'dueDate' | 'status' | 'category' | 'closeReason';

function mapHeaderColumns(headers: string[]): Map<ColumnRole, number> {
  const map = new Map<ColumnRole, number>();
  headers.forEach((raw, index) => {
    const h = stripMarkdownInline(raw).toLowerCase();
    if (h === '#' || h === '編號' || h === 'id' || h === '項次' || h === '序號' || h === 'no' || h === 'no.' || h.includes('編號')) {
      map.set('num', index);
    } else if (h.includes('項目') || h.includes('標題') || h.includes('事項') || h.includes('待辦') || h.includes('任務')) {
      map.set('title', index);
    } else if (h.includes('說明') || h.includes('備註') || h.includes('內容') || h.includes('細節')) {
      map.set('description', index);
    } else if (h.includes('來源') || h.includes('管道') || h.includes('窗口')) {
      map.set('source', index);
    } else if (h.includes('期限') || h.includes('到期') || h.includes('截止') || h.includes('due')) {
      map.set('dueDate', index);
    } else if (h.includes('記錄日期') || h.includes('建立日期') || h.includes('新增日期') || h === '日期') {
      map.set('recordedDate', index);
    } else if (h.includes('分類') || h.includes('象限') || h.includes('類別') || h.includes('歸類') || h.includes('球權')) {
      map.set('category', index);
    } else if (h.includes('結案') || h.includes('依據') || h.includes('原因') || h.includes('理由')) {
      map.set('closeReason', index);
    } else if (h.includes('狀態') || h.includes('進度') || h.includes('進展')) {
      map.set('status', index);
    }
  });
  return map;
}

function buildMemoNotes(description?: string, statusText?: string): string | undefined {
  const meaningfulStatus = statusText && statusText !== '待處理' ? statusText : undefined;
  if (description && meaningfulStatus) {
    return `${description}\n進展：${meaningfulStatus}`;
  }
  return description ?? meaningfulStatus;
}

export function parseWorkMemoMarkdown(markdown: string): ParsedWorkMemoResult {
  const lines = markdown.split(/\r?\n/);
  const items: ParsedMemoItem[] = [];
  const removedItems: ParsedRemovedMemoItem[] = [];
  const seenRefs = new Set<string>();
  const seenRemovedRefs = new Set<string>();
  let lastUpdated: string | undefined;
  let fullSectionCount = 0;
  let deltaSectionCount = 0;

  type ActiveSection =
    | { kind: 'full'; horizon: TaskHorizon; waitingOn: TaskWaitingOn }
    | { kind: 'delta'; deltaKind: DeltaSectionKind };

  let currentSection: ActiveSection | null = null;
  let activeColumns: Map<ColumnRole, number> | null = null;

  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i].trim();

    if (!lastUpdated) {
      const updatedMatch = line.match(/(?:最後更新|產出時間)[＊*：:\s]+(\d{4}[-/]\d{1,2}[-/]\d{1,2})/);
      if (updatedMatch) {
        lastUpdated = parseIsoDateCell(updatedMatch[1]);
      }
    }

    const headingMatch = line.match(/^#{2,4}\s+(.+)$/);
    if (headingMatch) {
      const heading = headingMatch[1];
      const fullSec = detectSection(heading);
      if (fullSec) {
        currentSection = { kind: 'full', ...fullSec };
        fullSectionCount += 1;
      } else {
        const deltaKind = detectDeltaSection(heading);
        if (deltaKind) {
          currentSection = { kind: 'delta', deltaKind };
          deltaSectionCount += 1;
        } else {
          currentSection = null;
        }
      }
      activeColumns = null;
      continue;
    }

    if (!currentSection) continue;

    if (!line.startsWith('|')) {
      activeColumns = null;
      continue;
    }

    if (!activeColumns) {
      const nextLine = lines[i + 1]?.trim() ?? '';
      if (nextLine.startsWith('|') && isSeparatorRow(nextLine)) {
        const headers = splitMarkdownRow(line);
        const mapped = mapHeaderColumns(headers);
        if (mapped.has('title')) {
          activeColumns = mapped;
          i += 1; // skip separator row
        }
      }
      continue;
    }

    const cells = splitMarkdownRow(line);
    const getCol = (role: ColumnRole) => {
      const idx = activeColumns?.get(role);
      return idx !== undefined ? cells[idx] : undefined;
    };

    const title = cleanCell(getCol('title'));
    if (!title) continue;

    const { num: memoNumber, impliedHorizon } = parseMemoNumberCell(getCol('num'));

    if (currentSection.kind === 'delta' && currentSection.deltaKind === 'remove') {
      const categoryRaw = cleanCell(getCol('category')) ?? '';
      const categoryCore = categoryRaw.replace(/[（(][^）)]*[）)]/g, '').trim();
      const horizon: TaskHorizon =
        detectHorizon(categoryCore) ?? detectHorizon(categoryRaw) ?? impliedHorizon ?? 'short';
      const baseRef = memoNumber
        ? `${horizon}:${memoNumber}`
        : `${horizon}:title:${title.slice(0, 40)}`;
      let externalRef = baseRef;
      let suffix = 2;
      while (seenRemovedRefs.has(externalRef)) {
        externalRef = `${baseRef}#${suffix}`;
        suffix += 1;
      }
      seenRemovedRefs.add(externalRef);

      const displayRef = memoNumber
        ? horizon === 'long'
          ? `#L${memoNumber}`
          : `#${memoNumber}`
        : horizon === 'long'
          ? '長期'
          : '短期';

      removedItems.push({
        externalRef,
        displayRef,
        memoNumber,
        horizon,
        title,
        reason: cleanCell(getCol('closeReason')) ?? cleanCell(getCol('status')),
      });
      continue;
    }

    let horizon: TaskHorizon;
    let waitingOn: TaskWaitingOn;
    if (currentSection.kind === 'full') {
      horizon = currentSection.horizon;
      waitingOn = currentSection.waitingOn;
    } else {
      const categoryRaw = cleanCell(getCol('category')) ?? '';
      const parsedCategory = detectSection(categoryRaw);
      const categoryCore = categoryRaw.replace(/[（(][^）)]*[）)]/g, '').trim();
      horizon =
        parsedCategory?.horizon ?? detectHorizon(categoryCore) ?? detectHorizon(categoryRaw) ?? impliedHorizon ?? 'short';
      waitingOn = parsedCategory?.waitingOn ?? detectWaitingOn(categoryCore) ?? detectWaitingOn(categoryRaw) ?? 'me';
    }

    const description = cleanCell(getCol('description'));
    const source = cleanCell(getCol('source'));
    const recordedDate = parseIsoDateCell(getCol('recordedDate'));
    const dueDate = parseIsoDateCell(getCol('dueDate'));
    const statusText = cleanCell(getCol('status'));
    const notes = buildMemoNotes(description, statusText);
    const suggestClose = statusText ? /建議結案/.test(statusText) : false;
    const statusOnly = currentSection.kind === 'delta' && currentSection.deltaKind === 'update' && !activeColumns.has('description');

    const baseRef = memoNumber
      ? `${horizon}:${memoNumber}`
      : `${horizon}:title:${title.slice(0, 40)}`;
    let externalRef = baseRef;
    let suffix = 2;
    while (seenRefs.has(externalRef)) {
      externalRef = `${baseRef}#${suffix}`;
      suffix += 1;
    }
    seenRefs.add(externalRef);

    const displayRef = memoNumber
      ? horizon === 'long'
        ? `#L${memoNumber}`
        : `#${memoNumber}`
      : horizon === 'long'
        ? '長期'
        : '短期';

    items.push({
      externalRef,
      displayRef,
      memoNumber,
      horizon,
      waitingOn,
      title,
      notes,
      source,
      recordedDate,
      dueDate,
      suggestClose,
      statusOnly,
    });
  }

  const mode: WorkMemoMode = deltaSectionCount > 0 && fullSectionCount === 0 ? 'delta' : 'full';
  return { mode, items, removedItems, lastUpdated, sectionCount: fullSectionCount + deltaSectionCount };
}

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function matchesToken(haystack: string, token: string): boolean {
  const trimmed = token.trim();
  if (!trimmed) return false;
  if (/^[A-Za-z0-9._-]+$/.test(trimmed)) {
    const pattern = new RegExp(`(?<![A-Za-z0-9])${escapeRegExp(trimmed)}(?![0-9])`, 'i');
    return pattern.test(haystack);
  }
  return haystack.toLowerCase().includes(trimmed.toLowerCase());
}

function pickBestProgramByKeyword(
  programs: Program[],
  projects: Project[],
  predicate: (pg: Program) => boolean
): Program | undefined {
  const candidates = programs.filter(predicate);
  if (candidates.length === 0) return undefined;
  return candidates.sort((a, b) => {
    const countA = projects.filter((p) => p.programId === a.id).length;
    const countB = projects.filter((p) => p.programId === b.id).length;
    if (countB !== countA) return countB - countA;
    return b.name.length - a.name.length;
  })[0];
}

export function suggestProjectIdForMemo(
  item: Pick<ParsedMemoItem, 'title' | 'notes' | 'source'>,
  projects: Project[],
  programs: Program[]
): MemoProjectSuggestion {
  const haystack = `${item.title} ${item.notes ?? ''}`;
  const lowerHaystack = haystack.toLowerCase();
  const realProjects = projects.filter((p) => p.id !== DEFAULT_PROJECT_ID);

  // 1) 完整 PCB 板號（project.productLine）精準比對
  const projectsByBoardLen = [...realProjects]
    .filter((p) => (p.productLine?.trim().length ?? 0) >= 6)
    .sort((a, b) => b.productLine.trim().length - a.productLine.trim().length);

  for (const project of projectsByBoardLen) {
    const board = project.productLine.trim();
    if (lowerHaystack.includes(board.toLowerCase())) {
      return { projectId: project.id, reason: `板號比對：${board}` };
    }
  }

  // 2) PCB 料號前綴（例如 18-Q262000002 -> Q262 對應 productLine Q2620284...，僅在唯一命中時套用）
  const boardPrefixMatches = haystack.match(/(?:18-|\b)([A-Z]\d{3})(?=\d{4,})/gi) ?? [];
  for (const rawMatch of boardPrefixMatches) {
    const code = rawMatch.replace(/^18-/i, '').toUpperCase();
    const matchedProjects = realProjects.filter((p) =>
      p.productLine?.trim().toUpperCase().startsWith(code)
    );
    if (matchedProjects.length === 1) {
      return {
        projectId: matchedProjects[0].id,
        reason: `料號前綴：${code}`,
      };
    }
  }

  // 3) 主控／大專案名稱比對（重複名稱時優先選底下有專案的那個）
  const sortedPrograms = [...programs].sort((a, b) => {
    if (b.name.trim().length !== a.name.trim().length) {
      return b.name.trim().length - a.name.trim().length;
    }
    const countA = realProjects.filter((p) => p.programId === a.id).length;
    const countB = realProjects.filter((p) => p.programId === b.id).length;
    return countB - countA;
  });

  for (const program of sortedPrograms) {
    const name = program.name.trim();
    if (name.length < 2) continue;
    if (matchesToken(haystack, name)) {
      const best = pickBestProgramByKeyword(programs, realProjects, (pg) => pg.name.trim() === name) ?? program;
      return { projectId: toProgramTaskProjectId(best.id), reason: `主控比對：${best.name}` };
    }
  }

  // 4) 常見 PE 關鍵字對應系統／呆滯類大專案
  if (/auto\s*bom|all\s*bom|dcn|tiptop|cbmq007|系統交接|系統防呆|系統合併/i.test(haystack)) {
    const sysProgram = pickBestProgramByKeyword(programs, realProjects, (pg) => pg.name.includes('系統'));
    if (sysProgram) {
      return { projectId: toProgramTaskProjectId(sysProgram.id), reason: `關鍵字：${sysProgram.name}` };
    }
  }

  if (/呆滯|拆解/.test(haystack)) {
    const staleProgram = pickBestProgramByKeyword(programs, realProjects, (pg) => pg.name.includes('呆滯'));
    if (staleProgram) {
      return { projectId: toProgramTaskProjectId(staleProgram.id), reason: `關鍵字：${staleProgram.name}` };
    }
  }

  return { projectId: DEFAULT_PROJECT_ID };
}

function normalizeTitle(title: string): string {
  return title.trim().replace(/\s+/g, ' ').toLowerCase();
}

export function buildMemoImportPlan(
  parsedItems: ParsedMemoItem[],
  existingTasks: Task[],
  projects: Project[],
  programs: Program[],
  options?: { mode?: WorkMemoMode; removedItems?: ParsedRemovedMemoItem[] }
): MemoImportPlan {
  const mode: WorkMemoMode = options?.mode ?? 'full';
  const removedItems = options?.removedItems ?? [];
  const byExternalRef = new Map<string, Task>();
  const byOpenTitle = new Map<string, Task>();
  const byAnyTitle = new Map<string, Task>();

  for (const task of existingTasks) {
    const normTitle = normalizeTitle(task.title);
    if (task.externalRef) {
      byExternalRef.set(task.externalRef, task);
    }
    if (getEffectiveStatus(task) !== '已完成') {
      if (!byOpenTitle.has(normTitle)) byOpenTitle.set(normTitle, task);
    }
    if (!byAnyTitle.has(normTitle)) byAnyTitle.set(normTitle, task);
  }

  const createItems: MemoCreateDraft[] = [];
  const updateItems: MemoUpdateDraft[] = [];
  const matchedRefs = new Set<string>();
  let unchangedCount = 0;

  for (const item of parsedItems) {
    matchedRefs.add(item.externalRef);
    const normTitle = normalizeTitle(item.title);
    const existing =
      byExternalRef.get(item.externalRef) ??
      byOpenTitle.get(normTitle) ??
      (!item.memoNumber ? byAnyTitle.get(normTitle) : undefined);

    if (!existing) {
      const suggestion = suggestProjectIdForMemo(item, projects, programs);
      createItems.push({
        key: item.externalRef,
        item,
        projectId: suggestion.projectId,
        matchReason: suggestion.reason,
        selected: true,
      });
      continue;
    }

    if (existing.externalRef) {
      matchedRefs.add(existing.externalRef);
    }

    const patch: Partial<Task> = {};
    const changes: string[] = [];
    const wasCompleted = getEffectiveStatus(existing) === '已完成';

    if (!existing.externalRef) {
      patch.externalRef = item.externalRef;
    }
    if (existing.title !== item.title) {
      patch.title = item.title;
      changes.push('標題');
    }
    if ((existing.waitingOn ?? 'me') !== item.waitingOn) {
      patch.waitingOn = item.waitingOn;
      changes.push(item.waitingOn === 'other' ? '球權→等對方' : '球權→待我處理');
    }
    if ((existing.horizon ?? 'short') !== item.horizon) {
      patch.horizon = item.horizon;
      changes.push(item.horizon === 'long' ? '層級→長期' : '層級→短期');
    }
    const prevNote = existing.notes?.trim() || undefined;
    let nextNote = item.notes?.trim() || undefined;
    // 每日異動「項目進展（狀態更新）」僅含最新狀態、沒有原本的「說明」欄，
    // 若既有備註採「說明\n進展：...」格式，保留前段說明只更新進展段。
    if (item.statusOnly && nextNote && prevNote) {
      const progressMarker = '\n進展：';
      const markerIdx = prevNote.indexOf(progressMarker);
      if (markerIdx !== -1) {
        const prevDesc = prevNote.slice(0, markerIdx).trim();
        if (prevDesc) {
          nextNote = `${prevDesc}${progressMarker}${nextNote}`;
        }
      }
    }
    if (nextNote && nextNote !== prevNote) {
      patch.notes = nextNote;
      changes.push('進展備註');
    }
    if (item.dueDate && existing.dueDate !== item.dueDate) {
      patch.dueDate = item.dueDate;
      changes.push(`期限→${item.dueDate}`);
    }
    if (item.source && existing.source !== item.source) {
      patch.source = item.source;
      changes.push('來源');
    }
    if (item.recordedDate && existing.recordedDate !== item.recordedDate) {
      patch.recordedDate = item.recordedDate;
    }

    if (wasCompleted) {
      patch.status = '待辦';
      patch.completedAt = undefined;
      changes.unshift('本地已完成（勾選重新開啟）');
    }

    if (changes.length > 0 || Object.keys(patch).length > 0) {
      updateItems.push({
        key: item.externalRef,
        taskId: existing.id,
        existingTask: existing,
        item,
        projectId: existing.projectId,
        patch,
        changes: changes.length > 0 ? changes : ['綁定備忘編號'],
        selected: !wasCompleted,
        wasCompleted,
      });
    } else {
      unchangedCount += 1;
    }
  }

  let missingTasks: MemoMissingDraft[] = [];
  if (mode === 'delta') {
    const seenTaskIds = new Set<string>();
    for (const removed of removedItems) {
      const normTitle = normalizeTitle(removed.title);
      const existing =
        byExternalRef.get(removed.externalRef) ??
        byOpenTitle.get(normTitle) ??
        (!removed.memoNumber ? byAnyTitle.get(normTitle) : undefined);
      if (!existing || seenTaskIds.has(existing.id)) continue;
      seenTaskIds.add(existing.id);
      if (getEffectiveStatus(existing) === '已完成') {
        unchangedCount += 1;
        continue;
      }
      missingTasks.push({
        taskId: existing.id,
        task: existing,
        selected: true,
        reason: removed.reason,
        displayRef: removed.displayRef,
      });
    }
  } else {
    missingTasks = existingTasks
      .filter(
        (task) =>
          !!task.externalRef &&
          getEffectiveStatus(task) !== '已完成' &&
          !matchedRefs.has(task.externalRef)
      )
      .map((task) => ({
        taskId: task.id,
        task,
        selected: false,
      }));
  }

  return { mode, createItems, updateItems, missingTasks, unchangedCount };
}

export function buildSyncMemoBatch(plan: MemoImportPlan): SyncMemoBatch {
  const toCreate: NewTaskInput[] = plan.createItems
    .filter((draft) => draft.selected)
    .map((draft) => ({
      projectId: draft.projectId,
      title: draft.item.title,
      dueDate: draft.item.dueDate,
      notes: draft.item.notes,
      horizon: draft.item.horizon,
      waitingOn: draft.item.waitingOn,
      source: draft.item.source,
      recordedDate: draft.item.recordedDate,
      externalRef: draft.item.externalRef,
      status: '待辦',
    }));

  const toUpdate: SyncMemoUpdateOp[] = plan.updateItems
    .filter((draft) => draft.selected)
    .map((draft) => {
      const patch: Partial<Task> = { ...draft.patch };
      if (draft.projectId !== draft.existingTask.projectId) {
        patch.projectId = draft.projectId;
      }
      return { id: draft.taskId, patch };
    });

  const toCompleteIds = plan.missingTasks
    .filter((draft) => draft.selected)
    .map((draft) => draft.taskId);

  return { toCreate, toUpdate, toCompleteIds };
}

export function formatExternalRefBadge(externalRef?: string): string | undefined {
  if (!externalRef) return undefined;
  const match = externalRef.match(/^(short|long):(\d+)(?:#\d+)?$/);
  if (!match) return undefined;
  return match[1] === 'long' ? `#L${match[2]}` : `#${match[2]}`;
}
