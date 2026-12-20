import type { Program, Project, SpecFieldDef, SpecFieldType } from '../types';

export type CellStatusTone = 'success' | 'warning' | 'danger' | 'info' | 'muted' | null;

export const VERIFICATION_STATUS_OPTIONS = ['待測', 'Ongoing', 'PASS', 'FAIL', 'N/A'] as const;
export type VerificationStatus = (typeof VERIFICATION_STATUS_OPTIONS)[number];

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

const PURE_STATUS_PATTERNS: Array<{ re: RegExp; tone: Exclude<CellStatusTone, null>; canonical: VerificationStatus }> = [
  { re: /^(pass|ok|done|已完成|通過)$/i, tone: 'success', canonical: 'PASS' },
  { re: /^(ongoing|wip|in[\s-]?progress|進行中|驗證中|送測中)$/i, tone: 'warning', canonical: 'Ongoing' },
  { re: /^(fail|ng|failed|不通過)$/i, tone: 'danger', canonical: 'FAIL' },
  { re: /^(待測|pending|待驗)$/i, tone: 'info', canonical: '待測' },
  { re: /^(na|n\/a|不需要|免測|不適用|-)$/i, tone: 'muted', canonical: 'N/A' },
];

const TRAILING_STATUS_RE = /^(.*?\S)\s+(pass|ok|done|ongoing|wip|fail|ng|na|n\/a|待測|pending|進行中|已完成|不需要)$/i;

export function normalizeSpecFieldType(raw: unknown): SpecFieldType {
  return raw === '驗證狀態' ? '驗證狀態' : '文字';
}

export function stringifySpecValue(value: string | string[] | undefined): string {
  if (Array.isArray(value)) {
    return value
      .map((item) => item.trim())
      .filter(Boolean)
      .join('\n');
  }
  return typeof value === 'string' ? value : '';
}

export function detectStatusTone(token: string): CellStatusTone {
  const trimmed = token.trim();
  if (!trimmed) return null;
  for (const { re, tone } of PURE_STATUS_PATTERNS) {
    if (re.test(trimmed)) return tone;
  }
  return null;
}

export function matchCanonicalStatus(token: string): VerificationStatus | '' {
  const trimmed = token.trim();
  if (!trimmed) return '';
  for (const { re, canonical } of PURE_STATUS_PATTERNS) {
    if (re.test(trimmed)) return canonical;
  }
  return '';
}

/**
 * 解析「驗證狀態」欄位的儲存值為「狀態下拉值 ＋ 選填單號/備註」：
 * - 若第一行本身是狀態字眼（如 PASS / OK / Ongoing / 待測 / N/A），拆出為 status，其餘行為 note。
 * - 若僅有一行且尾端帶狀態字眼（如舊格式 `REL2612006 Ongoing`、`T1603 PASS`），自動拆出 status 與乾淨的 note，避免編輯時重複帶入狀態字眼。
 * - 其餘情況保留原文於 note、status 維持未選。
 */
export function parseVerificationCell(raw: string | string[] | undefined): {
  status: VerificationStatus | '';
  note: string;
} {
  const text = stringifySpecValue(raw).trim();
  if (!text) return { status: '', note: '' };
  const lines = text.split(/\r?\n/);
  const firstLine = lines[0].trim();
  const status = matchCanonicalStatus(firstLine);
  if (status) {
    const rest = lines.slice(1).join('\n').trim();
    return { status, note: rest };
  }
  if (lines.length === 1) {
    const parsed = parseSpecLine(firstLine);
    if (parsed.prefix && parsed.badge) {
      const trailingStatus = matchCanonicalStatus(parsed.badge.text);
      if (trailingStatus) {
        return { status: trailingStatus, note: parsed.prefix };
      }
    }
  }
  return { status: '', note: text };
}

export function formatVerificationCell(status: VerificationStatus | '', note: string): string {
  const trimmedNote = note.trim();
  if (status && trimmedNote) return `${status}\n${trimmedNote}`;
  if (status) return status;
  return trimmedNote;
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
 * 若欄位名稱以所屬分組名稱＋空白開頭（例如分組 `AML01` 底下的 `AML01 PCBA Approve 480GB`），
 * 顯示時自動省去重複的分組前綴以節省左欄空間；若去掉後為空則維持原名。
 */
export function stripGroupPrefix(label: string, group: string): string {
  const trimmedLabel = label.trim();
  const trimmedGroup = group.trim();
  if (!trimmedLabel || !trimmedGroup) return label;
  if (trimmedLabel.toLowerCase().startsWith(trimmedGroup.toLowerCase())) {
    const remainder = trimmedLabel.slice(trimmedGroup.length);
    if (/^\s+/.test(remainder)) {
      const rest = remainder.trim();
      if (rest) return rest;
    }
  }
  return label;
}

/**
 * 將規格欄位依所屬 `group`（忽略前後空白）整併為相鄰區塊並重編連續 `order = 0..n-1`，
 * 維持各分組首次出現順序與分組內的相對順序。
 */
export function consolidateFieldsByGroup(fields: SpecFieldDef[]): SpecFieldDef[] {
  const sorted = [...fields].sort((a, b) => a.order - b.order);
  const buckets = new Map<string, SpecFieldDef[]>();
  for (const f of sorted) {
    const key = f.group?.trim() ?? '';
    const normalized: SpecFieldDef = { ...f, group: key || undefined };
    const list = buckets.get(key);
    if (list) list.push(normalized);
    else buckets.set(key, [normalized]);
  }
  const result: SpecFieldDef[] = [];
  for (const list of buckets.values()) {
    result.push(...list);
  }
  return result.map((f, order) => ({ ...f, order }));
}

/**
 * 將規格欄位歸組為可收合區段：
 * 1. 有明確 `field.group` 時，同名分組（忽略前後空白）一律歸併到同一區段，不再因 `order` 穿插而碎裂，
 *    並自動精簡重複的分組前綴。
 * 2. 未設 `group` 但連續 2 個以上欄位共享同一個空白前綴（例如 `AML01 480GB`..`AML01 3840GB`），
 *    自動歸入該前綴區段並以精簡子標籤（`480GB`）顯示。
 * 3. 其餘未分組欄位一律歸併至單一「規格追蹤」區段。
 */
export function groupSpecFields(fields: SpecFieldDef[]): SpecFieldSection[] {
  const sections: SpecFieldSection[] = [];
  const sectionByKey = new Map<string, SpecFieldSection>();

  function getOrCreateSection(key: string, id: string, title: string): SpecFieldSection {
    const existing = sectionByKey.get(key);
    if (existing) return existing;
    const created: SpecFieldSection = { id, title, items: [] };
    sections.push(created);
    sectionByKey.set(key, created);
    return created;
  }

  let i = 0;
  while (i < fields.length) {
    const current = fields[i];
    const explicitGroup = current.group?.trim();

    if (explicitGroup) {
      const section = getOrCreateSection(`group:${explicitGroup}`, `group:${explicitGroup}`, explicitGroup);
      section.items.push({
        field: current,
        displayLabel: stripGroupPrefix(current.label, explicitGroup),
      });
      i++;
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
        const section = getOrCreateSection(`group:${pref.prefix}`, `prefix:${pref.prefix}`, pref.prefix);
        for (let k = i; k < j; k++) {
          const p = extractSpacePrefix(fields[k].label)!;
          section.items.push({ field: fields[k], displayLabel: p.rest });
        }
        i = j;
        continue;
      }
    }

    const defaultSection = getOrCreateSection('default:specs', 'default:specs', '規格追蹤');
    defaultSection.items.push({ field: current, displayLabel: current.label });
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

/**
 * 判斷儲存格是否有實質資料（排除全空白以及僅含 N/A / 不適用 / 不需要 的儲存格），
 * 供「隱藏空白列」過濾掉全空或僅標記 N/A 的無實際內容列。
 */
export function isMeaningfulSpecValue(value: string | string[] | undefined): boolean {
  const str = stringifySpecValue(value).trim();
  if (!str) return false;
  const lines = str
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
  if (lines.length === 0) return false;
  return lines.some((line) => matchCanonicalStatus(line) !== 'N/A');
}

/**
 * 判斷儲存格是否包含需要關注的未結案驗證狀態（Ongoing / FAIL / 待測）。
 * 同時相容「驗證狀態」與舊有「文字」欄位內的狀態關鍵字。
 */
export function isAttentionSpecValue(value: string | string[] | undefined): boolean {
  const str = stringifySpecValue(value).trim();
  if (!str) return false;
  const lines = str
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
  return lines.some((line) => {
    const parsed = parseSpecLine(line);
    const tone = parsed.badge?.tone;
    return tone === 'warning' || tone === 'danger' || tone === 'info';
  });
}

function escapeCsvCell(raw: string): string {
  if (/[",\r\n]/.test(raw)) {
    return `"${raw.replace(/"/g, '""')}"`;
  }
  return raw;
}

/**
 * 依目前畫面顯示的專案欄與分組列產生 UTF-8 BOM CSV（Excel 直接開啟不亂碼）。
 */
export function buildSpecMatrixCsv(
  columns: Project[],
  sections: SpecFieldSection[],
  programs: Program[],
): string {
  const programNameById = new Map(programs.map((pg) => [pg.id, pg.name]));
  const rows: string[][] = [
    ['主控', ...columns.map((p) => (p.programId ? (programNameById.get(p.programId) ?? '未歸屬') : '未歸屬'))],
    ['專案機種', ...columns.map((p) => (p.notes?.trim() ? `${p.name} (${p.notes.trim()})` : p.name))],
    ['PCB板號', ...columns.map((p) => p.productLine?.trim() ?? '')],
    ['產品等級', ...columns.map((p) => p.grade?.trim() ?? '')],
    ['負責窗口', ...columns.map((p) => p.owner?.trim() ?? '')],
  ];

  for (const section of sections) {
    for (const { field, displayLabel } of section.items) {
      const rowLabel =
        section.title === '規格追蹤' ? displayLabel : `${section.title} - ${displayLabel}`;
      rows.push([
        rowLabel,
        ...columns.map((p) => stringifySpecValue(p.specValues?.[field.id]).trim()),
      ]);
    }
  }

  return '\uFEFF' + rows.map((row) => row.map(escapeCsvCell).join(',')).join('\r\n');
}
