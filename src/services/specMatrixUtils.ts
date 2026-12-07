import type { Program, Project, SpecFieldDef } from '../types';

export type CellStatusTone = 'success' | 'warning' | 'danger' | 'muted' | null;

export interface ParsedLine {
  prefix: string;
  badge?: { text: string; tone: Exclude<CellStatusTone, null> };
}

export interface SpecFieldSectionItem {
  field: SpecFieldDef;
  displayLabel: string;
}

export interface SpecFieldSection {
  id: string;
  title: string;
  items: SpecFieldSectionItem[];
}

export interface ProgramColumnSpan {
  key: string;
  label: string;
  span: number;
}

const PURE_STATUS_PATTERNS: Array<{ re: RegExp; tone: Exclude<CellStatusTone, null> }> = [
  { re: /^(pass|ok|done|已完成|通過)$/i, tone: 'success' },
  { re: /^(ongoing|wip|in[\s-]?progress|進行中|驗證中|送測中)$/i, tone: 'warning' },
  { re: /^(fail|ng|failed|不通過)$/i, tone: 'danger' },
  { re: /^(na|n\/a|不需要|免測|不適用|-)$/i, tone: 'muted' },
];

const TRAILING_STATUS_RE = /^(.*?\S)\s+(pass|ok|done|ongoing|wip|fail|ng|na|n\/a|進行中|已完成|不需要)$/i;

export function detectStatusTone(token: string): CellStatusTone {
  const trimmed = token.trim();
  if (!trimmed) return null;
  for (const { re, tone } of PURE_STATUS_PATTERNS) {
    if (re.test(trimmed)) return tone;
  }
  return null;
}

/**
 * 解析規格儲存格的單行文字，辨識整行狀態字眼（如 PASS / OK / Done / Ongoing / NA）
 * 或尾端狀態標記（如 `18-Q186000023 ok`、`18-Q186000024 Ongoing`）。
 */
export function parseSpecLine(rawLine: string): ParsedLine {
  const trimmed = rawLine.trim();
  if (!trimmed) return { prefix: '' };

  const pureTone = detectStatusTone(trimmed);
  if (pureTone) {
    return { prefix: '', badge: { text: trimmed, tone: pureTone } };
  }

  const trailingMatch = trimmed.match(TRAILING_STATUS_RE);
  if (trailingMatch) {
    const [, prefix, token] = trailingMatch;
    const tone = detectStatusTone(token);
    if (tone) {
      return { prefix, badge: { text: token, tone } };
    }
  }

  return { prefix: trimmed };
}

function extractSpacePrefix(label: string): { prefix: string; rest: string } | null {
  const idx = label.indexOf(' ');
  if (idx <= 0) return null;
  const prefix = label.slice(0, idx).trim();
  const rest = label.slice(idx + 1).trim();
  if (!prefix || !rest) return null;
  return { prefix, rest };
}

/**
 * 將規格欄位歸組為可收合區段：
 * 1. 有明確 `field.group` 時優先使用該分組名稱。
 * 2. 若未設 `group`，但連續 2 個以上欄位共享同一個空白前綴（例如 `AML01 480GB`..`AML01 3840GB`），
 *    自動歸入該前綴區段並以精簡子標籤（`480GB`）顯示，免手動重填即可整潔分層。
 * 3. 其餘未分組欄位集中歸入「規格追蹤」。
 */
export function groupSpecFields(fields: SpecFieldDef[]): SpecFieldSection[] {
  const sections: SpecFieldSection[] = [];
  let i = 0;

  while (i < fields.length) {
    const current = fields[i];
    const explicitGroup = current.group?.trim();

    if (explicitGroup) {
      const items: SpecFieldSectionItem[] = [{ field: current, displayLabel: current.label }];
      let j = i + 1;
      while (j < fields.length && fields[j].group?.trim() === explicitGroup) {
        items.push({ field: fields[j], displayLabel: fields[j].label });
        j++;
      }
      sections.push({ id: `group:${explicitGroup}:${i}`, title: explicitGroup, items });
      i = j;
      continue;
    }

    // 偵測連續 2 個以上同前綴（例如 AML01 480GB / AML01 960GB ...）
    const pref = extractSpacePrefix(current.label);
    if (pref) {
      let j = i + 1;
      while (j < fields.length && !fields[j].group?.trim()) {
        const nextPref = extractSpacePrefix(fields[j].label);
        if (!nextPref || nextPref.prefix !== pref.prefix) break;
        j++;
      }
      if (j - i >= 2) {
        const items: SpecFieldSectionItem[] = [];
        for (let k = i; k < j; k++) {
          const p = extractSpacePrefix(fields[k].label)!;
          items.push({ field: fields[k], displayLabel: p.rest });
        }
        sections.push({ id: `prefix:${pref.prefix}:${i}`, title: pref.prefix, items });
        i = j;
        continue;
      }
    }

    // 歸入「規格追蹤」（若上一段也是未命名「規格追蹤」，直接合併）
    const prev = sections[sections.length - 1];
    if (prev && prev.id === 'default:specs') {
      prev.items.push({ field: current, displayLabel: current.label });
    } else {
      sections.push({
        id: sections.some((s) => s.id === 'default:specs') ? `default:specs:${i}` : 'default:specs',
        title: '規格追蹤',
        items: [{ field: current, displayLabel: current.label }],
      });
    }
    i++;
  }

  return sections;
}

/**
 * 依主控順序排列專案欄位（同主控內「進行中」優先於「已完成」），
 * 確保主控表頭可以乾淨合併相鄰 `colSpan`，且活躍專案永遠排在前面。
 */
export function sortProjectsForMatrix(projects: Project[], programs: Program[]): Project[] {
  const programOrder = new Map<string, number>();
  programs.forEach((pg, idx) => programOrder.set(pg.id, idx));

  const isClosed = (p: Project) => p.status === '已完成' || p.status === '取消';

  return [...projects].sort((a, b) => {
    const progA = a.programId && programOrder.has(a.programId) ? programOrder.get(a.programId)! : Number.MAX_SAFE_INTEGER;
    const progB = b.programId && programOrder.has(b.programId) ? programOrder.get(b.programId)! : Number.MAX_SAFE_INTEGER;
    if (progA !== progB) return progA - progB;

    const closedDiff = Number(isClosed(a)) - Number(isClosed(b));
    if (closedDiff !== 0) return closedDiff;
    return 0;
  });
}

/**
 * 合併相鄰同主控的欄頭 `colSpan`。
 */
export function buildProgramSpans(columns: Project[], programs: Program[]): ProgramColumnSpan[] {
  const nameById = new Map(programs.map((pg) => [pg.id, pg.name]));
  const spans: ProgramColumnSpan[] = [];

  for (const col of columns) {
    const label = (col.programId ? nameById.get(col.programId) : '')?.trim() || '未歸屬';
    const last = spans[spans.length - 1];
    if (last && last.label === label) {
      last.span += 1;
    } else {
      spans.push({ key: `${label}-${spans.length}`, label, span: 1 });
    }
  }
  return spans;
}

export function isSpecValueFilled(value: string | string[] | undefined): boolean {
  if (Array.isArray(value)) return value.some((item) => item.trim().length > 0);
  return typeof value === 'string' && value.trim().length > 0;
}
