import { Fragment, useState } from 'react';
import {
  ChevronDown,
  ChevronRight,
  ChevronUp,
  EyeOff,
  Plus,
  Search,
  SlidersHorizontal,
  Trash2,
  X,
} from 'lucide-react';
import type { useProjects } from '../hooks/useProjects';
import type { useSpecFields } from '../hooks/useSpecFields';
import type { usePrograms } from '../hooks/usePrograms';
import type { Project, ProjectStatus, SpecFieldDef, SpecFieldType } from '../types';
import type { ProjectDetailTab } from '../components/projects/ProjectDetail';
import { DEFAULT_PROJECT_ID } from '../hooks/useProjects';
import {
  buildProgramSpans,
  groupSpecFields,
  isSpecValueFilled,
  parseSpecLine,
  sortProjectsForMatrix,
  type CellStatusTone,
} from '../services/specMatrixUtils';

type MatrixTab = '進行中' | '全部' | '已完成';

const MATRIX_TABS: MatrixTab[] = ['進行中', '全部', '已完成'];
const TYPE_OPTIONS: SpecFieldType[] = ['長文字', '文字', '選項', '人員', '驗證狀態', '清單'];

const PROGRAM_TOP_ACCENTS = [
  'border-t-accent/70',
  'border-t-info/70',
  'border-t-warning/70',
  'border-t-success/70',
];

const STATUS_DOT: Record<ProjectStatus, string> = {
  進行中: 'bg-info',
  暫停: 'bg-warning',
  已完成: 'bg-success',
  取消: 'bg-ink-faint',
};

const TONE_BADGE_STYLE: Record<Exclude<CellStatusTone, null>, string> = {
  success: 'bg-success/15 text-success border-success/30',
  warning: 'bg-warning/15 text-warning border-warning/30',
  danger: 'bg-danger/15 text-danger border-danger/30',
  muted: 'bg-surface/80 text-ink-faint border-edge/70',
};

const BUILT_IN_ROWS: {
  id: string;
  label: string;
  kind: 'mono' | 'badge' | 'text';
  getValue: (p: Project) => string;
}[] = [
  { id: 'builtin-pcb', label: 'PCB板號', kind: 'mono', getValue: (p) => p.productLine },
  { id: 'builtin-grade', label: '產品等級', kind: 'badge', getValue: (p) => p.grade },
  { id: 'builtin-owner', label: '負責窗口', kind: 'text', getValue: (p) => p.owner },
];

const STICKY_LEFT_SHADOW = 'shadow-[4px_0_10px_-6px_rgba(0,0,0,0.45)]';

interface SpecMatrixProps {
  projectsApi: ReturnType<typeof useProjects>;
  specFieldsApi: ReturnType<typeof useSpecFields>;
  programsApi: ReturnType<typeof usePrograms>;
  onOpenProject: (id: string, tab?: ProjectDetailTab) => void;
}

function isClosedProject(project: Project): boolean {
  return project.status === '已完成' || project.status === '取消';
}

function renderCellDisplay(project: Project, field: SpecFieldDef) {
  const value = project.specValues?.[field.id];

  if (field.type === '清單') {
    const list = Array.isArray(value) ? value.map((s) => s.trim()).filter(Boolean) : [];
    if (list.length === 0) return <span className="text-ink-faint/60">—</span>;
    return (
      <div className="space-y-0.5 text-xs text-ink-subtle" title={list.join('\n')}>
        {list.slice(0, 3).map((item, idx) => (
          <div key={idx} className="break-words leading-snug">
            · {item}
          </div>
        ))}
        {list.length > 3 && <div className="text-[11px] text-ink-faint">＋ 其餘 {list.length - 3} 項</div>}
      </div>
    );
  }

  const str = typeof value === 'string' ? value.trim() : '';
  if (!str) return <span className="text-ink-faint/60">—</span>;

  const lines = str
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);

  return (
    <div className="space-y-1">
      {lines.map((line, idx) => {
        const parsed = parseSpecLine(line);
        if (!parsed.prefix && parsed.badge) {
          return (
            <div key={idx}>
              <span
                className={`inline-block text-[11px] font-medium px-1.5 py-0.5 rounded border whitespace-nowrap ${
                  TONE_BADGE_STYLE[parsed.badge.tone]
                }`}
              >
                {parsed.badge.text}
              </span>
            </div>
          );
        }
        return (
          <div key={idx} className="text-xs text-ink-subtle break-words leading-snug flex flex-wrap items-center gap-1">
            <span>{parsed.prefix}</span>
            {parsed.badge && (
              <span
                className={`inline-block text-[10px] font-medium px-1.5 py-0.5 rounded border whitespace-nowrap ${
                  TONE_BADGE_STYLE[parsed.badge.tone]
                }`}
              >
                {parsed.badge.text}
              </span>
            )}
          </div>
        );
      })}
    </div>
  );
}

export default function SpecMatrix({ projectsApi, specFieldsApi, programsApi, onOpenProject }: SpecMatrixProps) {
  const realProjects = projectsApi.projects.filter((p) => p.id !== DEFAULT_PROJECT_ID);
  const { fields, addField, renameField, setFieldGroup, changeFieldType, setFieldOptions, deleteField, moveField } =
    specFieldsApi;
  const programs = programsApi.programs;

  const [activeTab, setActiveTab] = useState<MatrixTab>('進行中');
  const [filterProgramId, setFilterProgramId] = useState<string>('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [hideEmptyRows, setHideEmptyRows] = useState(false);
  const [managingFields, setManagingFields] = useState(false);
  const [collapsedSections, setCollapsedSections] = useState<Set<string>>(() => new Set());

  // 內建欄位管理狀態
  const [newLabel, setNewLabel] = useState('');
  const [newGroup, setNewGroup] = useState('');
  const [newType, setNewType] = useState<SpecFieldType>('長文字');
  const [confirmDeleteFieldId, setConfirmDeleteFieldId] = useState<string | null>(null);
  const [optionDrafts, setOptionDrafts] = useState<Record<string, string>>({});

  // 儲存格編輯狀態
  const [editingCell, setEditingCell] = useState<{ projectId: string; fieldId: string } | null>(null);
  const [cellDraft, setCellDraft] = useState('');

  const programNameById = new Map(programs.map((pg) => [pg.id, pg.name]));
  const trimmedQuery = searchQuery.trim().toLowerCase();

  // 先依主控與關鍵字過濾，讓頁籤計數即時反映目前篩選條件
  const programAndQueryFiltered = realProjects.filter((p) => {
    if (filterProgramId !== 'ALL') {
      if (filterProgramId === '__ungrouped__') {
        if (p.programId && programNameById.has(p.programId)) return false;
      } else if (p.programId !== filterProgramId) {
        return false;
      }
    }
    if (!trimmedQuery) return true;
    const pgName = p.programId ? (programNameById.get(p.programId) ?? '') : '';
    return (
      p.name.toLowerCase().includes(trimmedQuery) ||
      p.productLine.toLowerCase().includes(trimmedQuery) ||
      p.notes.toLowerCase().includes(trimmedQuery) ||
      p.owner.toLowerCase().includes(trimmedQuery) ||
      pgName.toLowerCase().includes(trimmedQuery)
    );
  });

  const activeProjects = programAndQueryFiltered.filter((p) => !isClosedProject(p));
  const closedProjects = programAndQueryFiltered.filter((p) => isClosedProject(p));

  const tabCounts: Record<MatrixTab, number> = {
    進行中: activeProjects.length,
    全部: programAndQueryFiltered.length,
    已完成: closedProjects.length,
  };

  const tabScopedProjects =
    activeTab === '進行中'
      ? activeProjects
      : activeTab === '已完成'
        ? closedProjects
        : programAndQueryFiltered;

  const visibleColumns = sortProjectsForMatrix(tabScopedProjects, programs);
  const programSpans = buildProgramSpans(visibleColumns, programs);

  const visibleFields = hideEmptyRows
    ? fields.filter((f) => visibleColumns.some((p) => isSpecValueFilled(p.specValues?.[f.id])))
    : fields;
  const sections = groupSpecFields(visibleFields);

  // 供「管理欄位」分組輸入框自動建議的既有分組清單
  const existingGroupNames = Array.from(
    new Set(fields.map((f) => f.group?.trim()).filter((g): g is string => !!g))
  );

  // 僅列出目前有專案的主控選項（避免無關的空主控佔選單）
  const usedProgramIds = new Set(realProjects.map((p) => p.programId).filter((id): id is string => !!id));
  const filterablePrograms = programs.filter((pg) => usedProgramIds.has(pg.id));
  const hasUngroupedProjects = realProjects.some((p) => !p.programId || !programNameById.has(p.programId));

  function toggleSection(sectionId: string) {
    setCollapsedSections((prev) => {
      const next = new Set(prev);
      if (next.has(sectionId)) next.delete(sectionId);
      else next.add(sectionId);
      return next;
    });
  }

  function handleAddField() {
    if (!newLabel.trim()) return;
    addField(newLabel.trim(), newType, newGroup.trim() || undefined);
    setNewLabel('');
  }

  function handleFieldTypeChange(id: string, prevType: SpecFieldType, nextType: SpecFieldType) {
    changeFieldType(id, nextType);
    if ((prevType === '清單') !== (nextType === '清單')) {
      projectsApi.convertSpecFieldValues(id, nextType === '清單');
    }
  }

  function handleFieldOptionsInput(id: string, raw: string) {
    setOptionDrafts((prev) => ({ ...prev, [id]: raw }));
    const options = raw
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    setFieldOptions(id, options);
  }

  function handleConfirmDeleteField(id: string) {
    deleteField(id);
    projectsApi.removeSpecFieldFromProjects(id);
    setConfirmDeleteFieldId(null);
  }

  function startEditCell(project: Project, field: SpecFieldDef) {
    if (field.type === '清單') {
      onOpenProject(project.id, 'SPEC');
      return;
    }
    const raw = project.specValues?.[field.id];
    setEditingCell({ projectId: project.id, fieldId: field.id });
    setCellDraft(typeof raw === 'string' ? raw : '');
  }

  function commitEditCell(project: Project, fieldId: string) {
    projectsApi.updateProject(project.id, {
      specValues: { ...(project.specValues ?? {}), [fieldId]: cellDraft },
    });
    setEditingCell(null);
  }

  function cancelEditCell() {
    setEditingCell(null);
  }

  const basicCollapsed = collapsedSections.has('section:basic');

  return (
    <div>
      {/* 頂部標題與工具列（對齊待辦頁與專案頁） */}
      <div className="mb-4 flex items-center justify-between gap-3 flex-wrap">
        <h1 className="text-2xl font-semibold">專案總表</h1>
        <div className="flex items-center gap-2.5 flex-wrap">
          <div className="flex items-center gap-1.5 rounded-lg border border-edge bg-surface px-2.5 py-1.5">
            <Search size={13} className="text-ink-faint shrink-0" aria-hidden="true" />
            <input
              aria-label="篩選總表專案"
              className="w-40 bg-transparent text-xs text-ink placeholder:text-ink-faint outline-none"
              placeholder="篩選機種／板號／備註..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
            />
            {searchQuery && (
              <button
                type="button"
                aria-label="清除關鍵字"
                onClick={() => setSearchQuery('')}
                className="text-ink-faint hover:text-ink"
              >
                <X size={12} />
              </button>
            )}
          </div>

          {filterablePrograms.length > 0 && (
            <select
              aria-label="依主控篩選總表"
              value={filterProgramId}
              onChange={(e) => setFilterProgramId(e.target.value)}
              className="bg-surface border border-edge rounded-lg px-2.5 py-1.5 text-xs text-ink outline-none"
            >
              <option value="ALL">全部主控</option>
              {filterablePrograms.map((pg) => (
                <option key={pg.id} value={pg.id}>
                  {pg.name}
                </option>
              ))}
              {hasUngroupedProjects && <option value="__ungrouped__">未歸屬</option>}
            </select>
          )}

          <button
            type="button"
            onClick={() => setHideEmptyRows((v) => !v)}
            aria-pressed={hideEmptyRows}
            className={`flex items-center gap-1.5 text-xs rounded-lg px-2.5 py-1.5 border transition-colors ${
              hideEmptyRows
                ? 'bg-accent/15 border-accent/40 text-accent'
                : 'bg-surface border-edge text-ink-muted hover:text-ink'
            }`}
          >
            <EyeOff size={13} aria-hidden="true" /> 隱藏空白列
          </button>

          <button
            type="button"
            onClick={() => {
              setManagingFields((v) => !v);
              setConfirmDeleteFieldId(null);
            }}
            className={`flex items-center gap-1.5 text-sm rounded-lg px-3 py-1.5 border transition-colors ${
              managingFields
                ? 'bg-accent/15 border-accent/40 text-accent'
                : 'bg-surface border-edge text-ink-subtle hover:text-ink'
            }`}
          >
            <SlidersHorizontal size={14} aria-hidden="true" /> 管理欄位
          </button>
        </div>
      </div>

      {/* 內嵌規格欄位管理面板（取代側邊欄獨立頁與底部新增列） */}
      {managingFields && (
        <section className="mb-5 p-4 rounded-xl border border-edge bg-panel/60 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-3 flex-wrap">
              <h2 className="text-sm font-semibold text-ink-subtle">規格欄位管理</h2>
              <span className="text-xs text-ink-faint">
                可自由新增、改名、設分組或排序；未填分組但同前綴（如 AML01）也會自動成組。
              </span>
            </div>
            <button
              type="button"
              aria-label="關閉欄位管理"
              onClick={() => {
                setManagingFields(false);
                setConfirmDeleteFieldId(null);
              }}
              className="text-ink-faint hover:text-ink p-1 rounded transition-colors shrink-0"
            >
              <X size={15} />
            </button>
          </div>

          <datalist id="spec-group-suggestions">
            {existingGroupNames.map((g) => (
              <option key={g} value={g} />
            ))}
          </datalist>

          {fields.length === 0 ? (
            <p className="text-xs text-ink-faint">目前尚未定義任何規格欄位，請由下方新增。</p>
          ) : (
            <div className="max-h-72 overflow-y-auto space-y-1.5 pr-1">
              {fields.map((f, idx) => {
                const confirming = confirmDeleteFieldId === f.id;
                return (
                  <div key={f.id} className="bg-surface/60 rounded-lg px-2.5 py-2 space-y-1.5">
                    <div className="flex items-center gap-2 flex-wrap">
                      <div className="flex flex-col shrink-0">
                        <button
                          type="button"
                          aria-label={`上移欄位 ${f.label}`}
                          onClick={() => moveField(f.id, 'up')}
                          disabled={idx === 0}
                          className="text-ink-faint hover:text-ink disabled:opacity-20"
                        >
                          <ChevronUp size={13} />
                        </button>
                        <button
                          type="button"
                          aria-label={`下移欄位 ${f.label}`}
                          onClick={() => moveField(f.id, 'down')}
                          disabled={idx === fields.length - 1}
                          className="text-ink-faint hover:text-ink disabled:opacity-20"
                        >
                          <ChevronDown size={13} />
                        </button>
                      </div>

                      <input
                        aria-label={`欄位名稱 ${f.label}`}
                        className="flex-1 min-w-[9rem] bg-panel/70 border border-edge/60 rounded px-2 py-1 text-xs text-ink outline-none focus:border-accent"
                        value={f.label}
                        onChange={(e) => renameField(f.id, e.target.value)}
                      />

                      <input
                        aria-label={`欄位分組 ${f.label}`}
                        list="spec-group-suggestions"
                        className="w-28 bg-panel/70 border border-edge/60 rounded px-2 py-1 text-xs text-ink-subtle placeholder:text-ink-faint outline-none focus:border-accent"
                        placeholder="分組（選填）"
                        value={f.group ?? ''}
                        onChange={(e) => setFieldGroup(f.id, e.target.value)}
                      />

                      <select
                        aria-label={`欄位型別 ${f.label}`}
                        className="bg-panel/70 border border-edge/60 rounded px-2 py-1 text-xs text-ink-subtle outline-none shrink-0"
                        value={f.type}
                        onChange={(e) => handleFieldTypeChange(f.id, f.type, e.target.value as SpecFieldType)}
                      >
                        {TYPE_OPTIONS.map((t) => (
                          <option key={t} value={t} className="bg-panel text-ink">
                            {t}
                          </option>
                        ))}
                      </select>

                      {confirming ? (
                        <div className="flex items-center gap-2 shrink-0 text-xs">
                          <button
                            type="button"
                            onClick={() => handleConfirmDeleteField(f.id)}
                            className="text-danger font-medium hover:underline"
                          >
                            確認刪除
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteFieldId(null)}
                            className="text-ink-faint hover:text-ink-subtle"
                          >
                            取消
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          aria-label={`刪除欄位 ${f.label}`}
                          onClick={() => setConfirmDeleteFieldId(f.id)}
                          className="text-ink-faint hover:text-danger p-1 shrink-0"
                        >
                          <Trash2 size={14} />
                        </button>
                      )}
                    </div>

                    {f.type === '選項' && (
                      <div className="pl-6">
                        <input
                          className="w-full bg-panel/70 border border-edge/60 rounded px-2 py-1 text-xs text-ink outline-none focus:border-accent"
                          placeholder="建議選項，用逗號分隔（例：BGA152, BGA154, BGA178）"
                          value={optionDrafts[f.id] ?? (f.options ?? []).join(', ')}
                          onChange={(e) => handleFieldOptionsInput(f.id, e.target.value)}
                        />
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}

          {/* 新增欄位列 */}
          <div className="flex items-center gap-2 flex-wrap pt-1">
            <input
              aria-label="新規格欄位名稱"
              className="flex-1 min-w-[11rem] max-w-xs bg-surface border border-edge rounded-lg px-2.5 py-1.5 text-xs text-ink outline-none focus:border-accent"
              placeholder="新規格欄位名稱（例：PCBA approve）"
              value={newLabel}
              onChange={(e) => setNewLabel(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && handleAddField()}
            />
            <input
              aria-label="新規格欄位分組"
              list="spec-group-suggestions"
              className="w-32 bg-surface border border-edge rounded-lg px-2.5 py-1.5 text-xs text-ink outline-none focus:border-accent"
              placeholder="分組（選填）"
              value={newGroup}
              onChange={(e) => setNewGroup(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && handleAddField()}
            />
            <select
              aria-label="新規格欄位型別"
              className="bg-surface border border-edge rounded-lg px-2.5 py-1.5 text-xs text-ink outline-none"
              value={newType}
              onChange={(e) => setNewType(e.target.value as SpecFieldType)}
            >
              {TYPE_OPTIONS.map((t) => (
                <option key={t} value={t} className="bg-panel text-ink">
                  {t}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={handleAddField}
              disabled={!newLabel.trim()}
              className="flex items-center gap-1 text-xs px-3 py-1.5 rounded-lg bg-accent/20 border border-accent/40 text-accent hover:bg-accent/30 disabled:opacity-40"
            >
              <Plus size={13} /> 新增欄位
            </button>
          </div>
        </section>
      )}

      {/* 狀態篩選頁籤（與專案頁／待辦頁同款） */}
      {realProjects.length > 0 && (
        <div className="mb-4 flex items-center justify-between gap-3 flex-wrap border-b border-edge pb-3">
          <div className="flex flex-wrap gap-2" role="tablist" aria-label="總表狀態篩選">
            {MATRIX_TABS.map((tab) => {
              const active = activeTab === tab;
              return (
                <button
                  key={tab}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setActiveTab(tab)}
                  className={`rounded-md px-3 py-1.5 text-sm transition-colors ${
                    active
                      ? 'bg-accent/20 text-accent'
                      : 'text-ink-muted hover:bg-surface hover:text-ink'
                  }`}
                >
                  {tab}
                  <span className="ml-1.5 text-xs text-ink-faint">{tabCounts[tab]}</span>
                </button>
              );
            })}
          </div>
          <span className="text-xs text-ink-faint">點儲存格編輯（支援多行）· 點專案名稱直開規格分頁</span>
        </div>
      )}

      {realProjects.length === 0 ? (
        <p className="text-sm text-ink-faint">尚無專案。</p>
      ) : visibleColumns.length === 0 ? (
        <p className="text-sm text-ink-faint">目前篩選條件下沒有符合的專案。</p>
      ) : (
        <div className="max-h-[calc(100vh-13rem)] overflow-auto border border-edge rounded-xl bg-panel">
          <table className="text-sm border-separate border-spacing-0 w-max min-w-full">
            <thead className="sticky top-0 z-20">
              {/* 第一列：合併相鄰主控表頭 */}
              <tr className="bg-surface">
                <th
                  className={`sticky left-0 z-30 bg-surface border-b border-r border-edge ${STICKY_LEFT_SHADOW} px-3 py-1.5 text-left text-xs font-medium text-ink-faint whitespace-nowrap`}
                >
                  主控 / 共 {visibleColumns.length} 案
                </th>
                {programSpans.map((span, idx) => (
                  <th
                    key={span.key}
                    colSpan={span.span}
                    className={`bg-surface px-3 py-1.5 text-left text-xs font-semibold text-ink-subtle whitespace-nowrap border-b border-r border-edge last:border-r-0 border-t-2 ${
                      PROGRAM_TOP_ACCENTS[idx % PROGRAM_TOP_ACCENTS.length]
                    }`}
                  >
                    {span.label}
                    <span className="ml-1.5 font-normal text-[11px] text-ink-faint">({span.span})</span>
                  </th>
                ))}
              </tr>

              {/* 第二列：專案欄頭 */}
              <tr className="bg-panel">
                <th
                  className={`sticky left-0 z-30 bg-panel border-b border-r border-edge ${STICKY_LEFT_SHADOW} px-3 py-2.5 text-left text-xs font-medium text-ink-muted whitespace-nowrap min-w-[11rem]`}
                >
                  規格項目
                </th>
                {visibleColumns.map((p) => {
                  const closed = isClosedProject(p);
                  return (
                    <th
                      key={p.id}
                      className={`bg-panel px-3 py-2.5 text-left font-medium align-top min-w-[11.5rem] max-w-[16rem] border-b border-r border-edge/50 last:border-r-0 ${
                        closed ? 'opacity-75' : ''
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => onOpenProject(p.id, 'SPEC')}
                        className="group/col text-left block w-full"
                      >
                        <div className="flex items-start gap-1.5">
                          <span
                            title={p.status}
                            className={`mt-1.5 h-1.5 w-1.5 rounded-full shrink-0 ${STATUS_DOT[p.status] ?? 'bg-info'}`}
                          />
                          <span className="text-sm font-medium text-ink group-hover/col:text-accent transition-colors leading-snug break-words">
                            {p.name}
                          </span>
                        </div>
                        {p.notes?.trim() && (
                          <div className="pl-3 mt-0.5 text-[11px] font-normal text-ink-faint truncate">
                            {p.notes.trim()}
                          </div>
                        )}
                      </button>
                    </th>
                  );
                })}
              </tr>
            </thead>

            <tbody>
              {/* 區段 1：基本資訊（可收合；移除與表頭重複的備註列） */}
              <tr className="bg-surface/75">
                <td
                  className={`sticky left-0 z-10 bg-surface border-b border-r border-edge ${STICKY_LEFT_SHADOW} px-3 py-1.5`}
                >
                  <button
                    type="button"
                    onClick={() => toggleSection('section:basic')}
                    aria-expanded={!basicCollapsed}
                    className="flex items-center gap-1.5 text-xs font-semibold text-ink-subtle hover:text-ink w-full text-left"
                  >
                    {basicCollapsed ? <ChevronRight size={13} /> : <ChevronDown size={13} />}
                    <span>基本資訊</span>
                    <span className="text-[10px] font-normal text-ink-faint ml-auto">{BUILT_IN_ROWS.length}</span>
                  </button>
                </td>
                <td colSpan={visibleColumns.length} className="bg-surface/45 border-b border-edge" />
              </tr>

              {!basicCollapsed &&
                BUILT_IN_ROWS.map((row) => (
                  <tr key={row.id} className="bg-surface/25 hover:bg-surface/50 transition-colors">
                    <td
                      className={`sticky left-0 z-10 bg-surface border-b border-r border-edge ${STICKY_LEFT_SHADOW} px-3 py-2 text-xs font-medium text-ink-muted whitespace-nowrap`}
                    >
                      {row.label}
                    </td>
                    {visibleColumns.map((p) => {
                      const value = row.getValue(p).trim();
                      const closed = isClosedProject(p);
                      return (
                        <td
                          key={p.id}
                          className={`px-3 py-2 text-xs text-ink-subtle border-b border-r border-edge/50 last:border-r-0 ${
                            row.kind === 'mono' ? 'whitespace-nowrap font-mono' : 'whitespace-nowrap'
                          } ${closed ? 'opacity-75' : ''}`}
                        >
                          {!value ? (
                            <span className="text-ink-faint/60">—</span>
                          ) : row.kind === 'badge' ? (
                            <span className="px-1.5 py-0.5 rounded bg-surface text-ink-subtle text-[11px]">{value}</span>
                          ) : (
                            value
                          )}
                        </td>
                      );
                    })}
                  </tr>
                ))}

              {/* 區段 2+：規格項目分組區段 */}
              {visibleFields.length === 0 ? (
                <tr>
                  <td colSpan={visibleColumns.length + 1} className="px-4 py-8 text-center text-ink-faint text-xs">
                    {fields.length === 0
                      ? '尚無規格欄位，點右上角「管理欄位」即可新增。'
                      : '目前篩選的專案在此條件下沒有已填寫的規格列（可關閉「隱藏空白列」檢視全部）。'}
                  </td>
                </tr>
              ) : (
                sections.map((section) => {
                  const collapsed = collapsedSections.has(section.id);
                  return (
                    <Fragment key={section.id}>
                      <tr className="bg-surface/75">
                        <td
                          className={`sticky left-0 z-10 bg-surface border-b border-r border-edge ${STICKY_LEFT_SHADOW} px-3 py-1.5`}
                        >
                          <button
                            type="button"
                            onClick={() => toggleSection(section.id)}
                            aria-expanded={!collapsed}
                            className="flex items-center gap-1.5 text-xs font-semibold text-accent hover:text-accent/80 w-full text-left"
                          >
                            {collapsed ? <ChevronRight size={13} /> : <ChevronDown size={13} />}
                            <span>{section.title}</span>
                            <span className="text-[10px] font-normal text-ink-faint ml-auto">{section.items.length}</span>
                          </button>
                        </td>
                        <td colSpan={visibleColumns.length} className="bg-surface/45 border-b border-edge" />
                      </tr>

                      {!collapsed &&
                        section.items.map(({ field: f, displayLabel }, rowIdx) => {
                          const datalistId = f.type === '選項' ? `matrix-opt-${f.id}` : undefined;
                          const filledCount = visibleColumns.filter((p) => isSpecValueFilled(p.specValues?.[f.id])).length;
                          const zebra = rowIdx % 2 === 1 ? 'bg-surface/15' : '';
                          return (
                            <tr
                              key={f.id}
                              className={`group/row ${zebra} hover:bg-surface/45 transition-colors`}
                            >
                              <td
                                className={`sticky left-0 z-10 bg-panel group-hover/row:bg-surface border-b border-r border-edge ${STICKY_LEFT_SHADOW} px-3 py-2 align-top transition-colors`}
                              >
                                <div className="flex items-center justify-between gap-2 whitespace-nowrap">
                                  <span className="text-[13px] font-medium text-ink" title={f.label}>
                                    {displayLabel}
                                  </span>
                                  <span
                                    className="text-[10px] font-mono tabular-nums text-ink-faint/80"
                                    title={`已填寫 ${filledCount} / ${visibleColumns.length} 個專案`}
                                  >
                                    {filledCount}/{visibleColumns.length}
                                  </span>
                                </div>
                                {datalistId && (
                                  <datalist id={datalistId}>
                                    {(f.options ?? []).map((o) => (
                                      <option key={o} value={o} />
                                    ))}
                                  </datalist>
                                )}
                              </td>

                              {visibleColumns.map((p) => {
                                const isEditing = editingCell?.projectId === p.id && editingCell?.fieldId === f.id;
                                const closed = isClosedProject(p);
                                const useSingleLineInput = f.type === '選項';
                                return (
                                  <td
                                    key={p.id}
                                    className={`px-3 py-2 align-top border-b border-r border-edge/50 last:border-r-0 min-w-[11.5rem] max-w-[16rem] cursor-pointer hover:bg-surface/60 transition-colors ${
                                      closed && !isEditing ? 'opacity-75' : ''
                                    }`}
                                    onClick={() => {
                                      if (!isEditing) startEditCell(p, f);
                                    }}
                                  >
                                    {isEditing ? (
                                      useSingleLineInput ? (
                                        <input
                                          autoFocus
                                          list={datalistId}
                                          className="w-full bg-surface border border-accent rounded px-2 py-1 text-xs text-ink outline-none"
                                          value={cellDraft}
                                          onChange={(e) => setCellDraft(e.target.value)}
                                          onBlur={() => commitEditCell(p, f.id)}
                                          onKeyDown={(e) => {
                                            if (e.key === 'Enter') commitEditCell(p, f.id);
                                            if (e.key === 'Escape') cancelEditCell();
                                          }}
                                          onClick={(e) => e.stopPropagation()}
                                        />
                                      ) : (
                                        <div className="space-y-1" onClick={(e) => e.stopPropagation()}>
                                          <textarea
                                            autoFocus
                                            aria-label={`編輯 ${p.name} ${f.label}`}
                                            rows={Math.max(2, Math.min(6, cellDraft.split(/\r?\n/).length + 1))}
                                            className="w-full min-w-[10.5rem] bg-surface border border-accent rounded px-2 py-1 text-xs text-ink outline-none resize-y leading-snug"
                                            value={cellDraft}
                                            onChange={(e) => setCellDraft(e.target.value)}
                                            onBlur={() => commitEditCell(p, f.id)}
                                            onKeyDown={(e) => {
                                              if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
                                                e.preventDefault();
                                                commitEditCell(p, f.id);
                                              }
                                              if (e.key === 'Escape') {
                                                e.preventDefault();
                                                cancelEditCell();
                                              }
                                            }}
                                          />
                                          <div className="flex items-center justify-between text-[10px] text-ink-faint">
                                            <span>Ctrl+Enter 儲存 · Esc 取消</span>
                                          </div>
                                        </div>
                                      )
                                    ) : (
                                      renderCellDisplay(p, f)
                                    )}
                                  </td>
                                );
                              })}
                            </tr>
                          );
                        })}
                    </Fragment>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
