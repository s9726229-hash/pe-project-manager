import { Fragment, useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  Ban,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  CircleDot,
  Clock,
  Download,
  EyeOff,
  FolderCog,
  Plus,
  Search,
  SlidersHorizontal,
  X,
  XCircle,
} from 'lucide-react';
import type { useProjects } from '../hooks/useProjects';
import type { useSpecFields } from '../hooks/useSpecFields';
import type { usePrograms } from '../hooks/usePrograms';
import type { Project, ProjectStatus, SpecFieldDef } from '../types';
import type { ProjectDetailTab } from '../components/projects/ProjectDetail';
import ListManagerDrawer from '../components/common/ListManagerDrawer';
import SpecFieldManagerDrawer from '../components/spec/SpecFieldManagerDrawer';
import { DEFAULT_PROJECT_ID } from '../hooks/useProjects';
import { localTodayIso } from '../services/dateUtils';
import {
  buildProgramSpans,
  buildSpecMatrixCsv,
  detectStatusTone,
  formatVerificationCell,
  groupSpecFields,
  isAttentionSpecValue,
  isMeaningfulSpecValue,
  isSpecValueFilled,
  matchCanonicalStatus,
  parseSpecLine,
  parseVerificationCell,
  sortProjectsForMatrix,
  stringifySpecValue,
  VERIFICATION_STATUS_OPTIONS,
  type CellStatusTone,
  type VerificationStatus,
} from '../services/specMatrixUtils';

type MatrixTab = '進行中' | '全部' | '已完成';

const MATRIX_TABS: MatrixTab[] = ['進行中', '全部', '已完成'];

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
  success: 'bg-success/15 text-success border-success/35',
  warning: 'bg-warning/15 text-warning border-warning/35',
  danger: 'bg-danger/15 text-danger border-danger/35',
  info: 'bg-info/15 text-info border-info/35',
  muted: 'bg-surface/80 text-ink-faint border-edge/70',
};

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

function renderStatusIcon(tone: Exclude<CellStatusTone, null>, size = 11) {
  switch (tone) {
    case 'success':
      return <CheckCircle2 size={size} className="shrink-0" aria-hidden="true" />;
    case 'warning':
      return <Clock size={size} className="shrink-0" aria-hidden="true" />;
    case 'danger':
      return <XCircle size={size} className="shrink-0" aria-hidden="true" />;
    case 'info':
      return <CircleDot size={size} className="shrink-0" aria-hidden="true" />;
    case 'muted':
      return <Ban size={size} className="shrink-0" aria-hidden="true" />;
  }
}

function renderCellDisplay(project: Project, field: SpecFieldDef) {
  const str = stringifySpecValue(project.specValues?.[field.id]).trim();
  if (!str) return <span className="text-ink-faint/60">—</span>;

  // 不論「文字」或「驗證狀態」欄位，只要填寫 NA / N/A / 不適用 / 不需要，一律自動轉為 N/A 圖示徽章
  if (matchCanonicalStatus(str) === 'N/A') {
    return (
      <span
        title="不適用 (N/A)"
        className={`inline-flex items-center gap-1 text-[11px] font-medium px-1.5 py-0.5 rounded border whitespace-nowrap ${TONE_BADGE_STYLE.muted}`}
      >
        <Ban size={11} className="shrink-0" aria-hidden="true" />
        N/A
      </span>
    );
  }

  // 純文字欄位：維持乾淨純文字多行顯示
  if (field.type !== '驗證狀態') {
    return <div className="text-xs text-ink-subtle whitespace-pre-wrap break-words leading-snug">{str}</div>;
  }

  // 驗證狀態欄位：統一為「狀態燈膠囊在左 ＋ 單號在右」的緊湊排版（單筆單號同行、多筆單號換行）
  const verification = parseVerificationCell(str);
  if (verification.status) {
    const tone = detectStatusTone(verification.status) ?? 'muted';
    const noteLines = verification.note
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter(Boolean);
    const badgeEl = (
      <span
        className={`inline-flex items-center gap-1 text-[11px] font-medium px-1.5 py-0.5 rounded border whitespace-nowrap shrink-0 ${
          TONE_BADGE_STYLE[tone]
        }`}
      >
        {renderStatusIcon(tone, 11)}
        {verification.status}
      </span>
    );

    if (noteLines.length === 0) {
      return <div>{badgeEl}</div>;
    }
    if (noteLines.length === 1) {
      return (
        <div className="flex flex-wrap items-center gap-1.5 text-xs text-ink-subtle leading-snug">
          {badgeEl}
          <span className="font-mono text-[11px] break-all">{noteLines[0]}</span>
        </div>
      );
    }
    return (
      <div className="space-y-1">
        <div>{badgeEl}</div>
        <div className="space-y-0.5 text-[11px] font-mono text-ink-subtle leading-snug">
          {noteLines.map((line, idx) => (
            <div key={idx} className="break-all">
              {line}
            </div>
          ))}
        </div>
      </div>
    );
  }

  // 多行混合狀態文字：統一狀態燈在左、說明文字在右
  const lines = str
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);

  return (
    <div className="space-y-1">
      {lines.map((line, idx) => {
        const parsed = parseSpecLine(line);
        const badgeText = parsed.badge
          ? matchCanonicalStatus(parsed.badge.text) || parsed.badge.text
          : '';
        if (!parsed.prefix && parsed.badge) {
          return (
            <div key={idx}>
              <span
                className={`inline-flex items-center gap-1 text-[11px] font-medium px-1.5 py-0.5 rounded border whitespace-nowrap ${
                  TONE_BADGE_STYLE[parsed.badge.tone]
                }`}
              >
                {renderStatusIcon(parsed.badge.tone, 11)}
                {badgeText}
              </span>
            </div>
          );
        }
        return (
          <div key={idx} className="text-xs text-ink-subtle break-words leading-snug flex flex-wrap items-center gap-1.5">
            {parsed.badge && (
              <span
                className={`inline-flex items-center gap-1 text-[10px] font-medium px-1.5 py-0.5 rounded border whitespace-nowrap shrink-0 ${
                  TONE_BADGE_STYLE[parsed.badge.tone]
                }`}
              >
                {renderStatusIcon(parsed.badge.tone, 10)}
                {badgeText}
              </span>
            )}
            <span>{parsed.prefix}</span>
          </div>
        );
      })}
    </div>
  );
}

export default function SpecMatrix({ projectsApi, specFieldsApi, programsApi, onOpenProject }: SpecMatrixProps) {
  const realProjects = projectsApi.projects.filter((p) => p.id !== DEFAULT_PROJECT_ID);
  const {
    sheets,
    fields: allFields,
    addSheet,
    renameSheet,
    moveSheet,
    reorderSheet,
    deleteSheet,
  } = specFieldsApi;
  const programs = programsApi.programs;

  const fallbackSheetId = sheets[0]?.id ?? 'sheet-verification';
  const [selectedSheetId, setSelectedSheetId] = useState<string>(fallbackSheetId);
  const activeSheetId = sheets.some((s) => s.id === selectedSheetId) ? selectedSheetId : fallbackSheetId;
  const activeSheet = sheets.find((s) => s.id === activeSheetId) ?? sheets[0];

  const [activeTab, setActiveTab] = useState<MatrixTab>('進行中');
  const [filterProgramId, setFilterProgramId] = useState<string>('ALL');
  const [projectQuery, setProjectQuery] = useState('');
  const [fieldQuery, setFieldQuery] = useState('');
  const [onlyAttentionRows, setOnlyAttentionRows] = useState(false);
  const [hideEmptyRows, setHideEmptyRows] = useState(false);

  const [managingFields, setManagingFields] = useState(false);
  const [managingSheets, setManagingSheets] = useState(false);
  const [addingSheet, setAddingSheet] = useState(false);
  const [newSheetName, setNewSheetName] = useState('');
  const [collapsedSections, setCollapsedSections] = useState<Set<string>>(() => new Set());

  // 十字高亮追蹤
  const [hoveredCell, setHoveredCell] = useState<{ projectId: string; fieldId: string } | null>(null);

  // 儲存格編輯狀態
  const [editingCell, setEditingCell] = useState<{ projectId: string; fieldId: string } | null>(null);
  const [cellDraft, setCellDraft] = useState('');
  const [statusDraft, setStatusDraft] = useState<VerificationStatus | ''>('');
  const editingCellRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!editingCell) return;
    editingCellRef.current?.scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
  }, [editingCell]);

  // 量測 thead 高度，讓分組標題列 Sticky 緊貼於凍結表頭正下方
  const theadRef = useRef<HTMLTableSectionElement>(null);
  const [theadHeight, setTheadHeight] = useState(96);

  useEffect(() => {
    const el = theadRef.current;
    if (!el) return;
    const updateHeight = () => {
      const h = Math.round(el.getBoundingClientRect().height);
      if (h > 0) setTheadHeight(h);
    };
    updateHeight();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(updateHeight);
    observer.observe(el);
    return () => observer.disconnect();
  }, [activeTab, filterProgramId, projectQuery, activeSheetId, realProjects.length]);

  const programNameById = new Map(programs.map((pg) => [pg.id, pg.name]));
  const trimmedProjectQuery = projectQuery.trim().toLowerCase();
  const trimmedFieldQuery = fieldQuery.trim().toLowerCase();

  // 依專案關鍵字過濾後，計算主控快切膠囊與狀態頁籤計數
  const queryFilteredProjects = realProjects.filter((p) => {
    if (!trimmedProjectQuery) return true;
    const pgName = p.programId ? (programNameById.get(p.programId) ?? '') : '';
    return (
      p.name.toLowerCase().includes(trimmedProjectQuery) ||
      p.productLine.toLowerCase().includes(trimmedProjectQuery) ||
      p.notes.toLowerCase().includes(trimmedProjectQuery) ||
      p.owner.toLowerCase().includes(trimmedProjectQuery) ||
      pgName.toLowerCase().includes(trimmedProjectQuery)
    );
  });

  const programAndQueryFiltered = queryFilteredProjects.filter((p) => {
    if (filterProgramId === 'ALL') return true;
    if (filterProgramId === '__ungrouped__') {
      return !p.programId || !programNameById.has(p.programId);
    }
    return p.programId === filterProgramId;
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

  // 依目前狀態頁籤計算各主控專案數（給主控快切膠囊用）
  const statusScopedAllPrograms =
    activeTab === '進行中'
      ? queryFilteredProjects.filter((p) => !isClosedProject(p))
      : activeTab === '已完成'
        ? queryFilteredProjects.filter((p) => isClosedProject(p))
        : queryFilteredProjects;

  const programPillCounts = new Map<string, number>();
  let ungroupedPillCount = 0;
  for (const p of statusScopedAllPrograms) {
    if (p.programId && programNameById.has(p.programId)) {
      programPillCounts.set(p.programId, (programPillCounts.get(p.programId) ?? 0) + 1);
    } else {
      ungroupedPillCount += 1;
    }
  }
  const usedProgramIds = new Set(realProjects.map((p) => p.programId).filter((id): id is string => !!id));
  const filterablePrograms = programs.filter((pg) => usedProgramIds.has(pg.id));
  const hasUngroupedProjects = realProjects.some((p) => !p.programId || !programNameById.has(p.programId));

  // 目前分頁的欄位
  const sheetFields = allFields.filter((f) => (f.sheetId ?? fallbackSheetId) === activeSheetId);

  const visibleFields = sheetFields.filter((f) => {
    if (trimmedFieldQuery) {
      const labelHit = f.label.toLowerCase().includes(trimmedFieldQuery);
      const groupHit = (f.group ?? '').toLowerCase().includes(trimmedFieldQuery);
      if (!labelHit && !groupHit) return false;
    }
    if (hideEmptyRows && !visibleColumns.some((p) => isMeaningfulSpecValue(p.specValues?.[f.id]))) {
      return false;
    }
    if (onlyAttentionRows && !visibleColumns.some((p) => isAttentionSpecValue(p.specValues?.[f.id]))) {
      return false;
    }
    return true;
  });

  const sections = groupSpecFields(visibleFields);

  function handleQuickAddSheet() {
    const trimmed = newSheetName.trim();
    if (!trimmed) return;
    const id = addSheet(trimmed);
    setSelectedSheetId(id);
    setNewSheetName('');
    setAddingSheet(false);
    setEditingCell(null);
  }

  function handleDeleteSheet(id: string, reassignToId?: string) {
    const deletedFieldIds = deleteSheet(id, reassignToId);
    for (const fieldId of deletedFieldIds) {
      projectsApi.removeSpecFieldFromProjects(fieldId);
    }
    if (activeSheetId === id) {
      const fallback =
        reassignToId && sheets.some((s) => s.id === reassignToId)
          ? reassignToId
          : sheets.find((s) => s.id !== id)?.id;
      if (fallback) setSelectedSheetId(fallback);
    }
  }

  function handleExportCsv() {
    const csv = buildSpecMatrixCsv(visibleColumns, sections, programs);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    const safeSheet = (activeSheet?.name ?? '專案總表').replace(/[\\/:*?"<>|]/g, '_');
    a.href = url;
    a.download = `專案總表-${safeSheet}-${localTodayIso()}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  function startEditCell(project: Project, field: SpecFieldDef) {
    const raw = project.specValues?.[field.id];
    setEditingCell({ projectId: project.id, fieldId: field.id });
    if (field.type === '驗證狀態') {
      const parsed = parseVerificationCell(raw);
      setStatusDraft(parsed.status);
      setCellDraft(parsed.note);
    } else {
      setStatusDraft('');
      setCellDraft(stringifySpecValue(raw));
    }
  }

  function commitEditCell(project: Project, field: SpecFieldDef, nextStatus = statusDraft, nextNote = cellDraft) {
    const nextValue =
      field.type === '驗證狀態' ? formatVerificationCell(nextStatus, nextNote) : nextNote;
    projectsApi.updateProject(project.id, {
      specValues: { ...(project.specValues ?? {}), [field.id]: nextValue },
    });
    setEditingCell(null);
  }

  function cancelEditCell() {
    setEditingCell(null);
  }

  function toggleSection(sectionKey: string) {
    setCollapsedSections((prev) => {
      const next = new Set(prev);
      if (next.has(sectionKey)) next.delete(sectionKey);
      else next.add(sectionKey);
      return next;
    });
  }

  const showSectionHeaders = sections.length > 1 || (sections.length === 1 && sections[0].title !== '規格追蹤');

  return (
    <div className="flex flex-col h-[calc(100vh-3.5rem)] lg:h-[calc(100vh-4rem)] min-h-[480px]">
      {/* 頂部標題與工具列 */}
      <div className="shrink-0 mb-3 flex items-center justify-between gap-2.5 flex-wrap">
        <div className="flex items-baseline gap-2.5">
          <h1 className="text-2xl font-semibold">專案總表</h1>
          <span className="text-xs text-ink-faint tabular-nums">
            {visibleColumns.length} 案 · {visibleFields.length}/{sheetFields.length} 欄
          </span>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          {/* 篩選專案（欄） */}
          <div className="flex items-center gap-1.5 rounded-lg border border-edge bg-surface px-2.5 py-1.5">
            <Search size={13} className="text-ink-faint shrink-0" aria-hidden="true" />
            <input
              aria-label="篩選總表專案"
              className="w-36 bg-transparent text-xs text-ink placeholder:text-ink-faint outline-none"
              placeholder="篩選機種／板號..."
              value={projectQuery}
              onChange={(e) => setProjectQuery(e.target.value)}
            />
            {projectQuery && (
              <button
                type="button"
                aria-label="清除專案關鍵字"
                onClick={() => setProjectQuery('')}
                className="text-ink-faint hover:text-ink"
              >
                <X size={12} />
              </button>
            )}
          </div>

          {/* 篩選測項／規格（列） */}
          <div className="flex items-center gap-1.5 rounded-lg border border-edge bg-surface px-2.5 py-1.5">
            <Search size={13} className="text-ink-faint shrink-0" aria-hidden="true" />
            <input
              aria-label="篩選規格測項"
              className="w-32 bg-transparent text-xs text-ink placeholder:text-ink-faint outline-none"
              placeholder="篩選測項／分組..."
              value={fieldQuery}
              onChange={(e) => setFieldQuery(e.target.value)}
            />
            {fieldQuery && (
              <button
                type="button"
                aria-label="清除測項關鍵字"
                onClick={() => setFieldQuery('')}
                className="text-ink-faint hover:text-ink"
              >
                <X size={12} />
              </button>
            )}
          </div>

          <button
            type="button"
            onClick={() => setOnlyAttentionRows((v) => !v)}
            aria-pressed={onlyAttentionRows}
            title="僅顯示含 Ongoing、FAIL 或 待測 狀態的列"
            className={`flex items-center gap-1.5 text-xs rounded-lg px-2.5 py-1.5 border transition-colors ${
              onlyAttentionRows
                ? 'bg-warning/15 border-warning/40 text-warning'
                : 'bg-surface border-edge text-ink-muted hover:text-ink'
            }`}
          >
            <AlertCircle size={13} aria-hidden="true" /> 僅看進行中/異常
          </button>

          <button
            type="button"
            onClick={() => setHideEmptyRows((v) => !v)}
            aria-pressed={hideEmptyRows}
            title="隱藏全空白或僅含 N/A 的列"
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
            disabled={visibleColumns.length === 0}
            onClick={handleExportCsv}
            title="依目前分頁與篩選匯出 CSV（Excel 可直接開啟）"
            className="flex items-center gap-1.5 text-xs rounded-lg px-2.5 py-1.5 border border-edge bg-surface text-ink-subtle hover:text-ink disabled:opacity-40 transition-colors"
          >
            <Download size={13} aria-hidden="true" /> 匯出 CSV
          </button>

          <button
            type="button"
            onClick={() => {
              setManagingSheets(false);
              setManagingFields((v) => !v);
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

      {/* 右側抽屜式規格欄位管理（針對目前作用中的分頁） */}
      <SpecFieldManagerDrawer
        open={managingFields}
        onClose={() => setManagingFields(false)}
        specFieldsApi={specFieldsApi}
        projects={realProjects}
        onRemoveFieldValues={(fieldId) => projectsApi.removeSpecFieldFromProjects(fieldId)}
        activeSheetId={activeSheetId}
      />

      {/* 右側抽屜式分頁管理 */}
      <ListManagerDrawer
        open={managingSheets}
        onClose={() => setManagingSheets(false)}
        title="總表分頁管理"
        countSummary={`${sheets.length} 分頁`}
        hint="拖曳可調整工作表分頁順序 · 每個分頁獨立管理各自的規格欄位（至少保留 1 個分頁）"
        itemNoun="分頁"
        closeAriaLabel="關閉分頁管理"
        emptyMessage="尚未建立分頁。"
        addPlaceholder="新分頁名稱（例：樣品追蹤）..."
        duplicateAddMessage="此分頁名稱已存在，請輸入不同名稱。"
        items={sheets.map((s) => {
          const fieldCount = allFields.filter((f) => (f.sheetId ?? fallbackSheetId) === s.id).length;
          return {
            id: s.id,
            name: s.name,
            count: fieldCount,
            countLabel: `${fieldCount} 欄`,
            isEmpty: fieldCount === 0,
          };
        })}
        onAdd={(name) => {
          const id = addSheet(name);
          setSelectedSheetId(id);
        }}
        onRename={renameSheet}
        onMove={moveSheet}
        onReorder={reorderSheet}
        onDelete={sheets.length > 1 ? handleDeleteSheet : undefined}
        reassignMode="optional-unassign"
        reassignLabel={(item) => `將 ${item.count} 個欄位移至`}
        unassignOptionLabel="一併刪除此分頁的欄位"
        emptyDeleteConfirm="確認刪除此空分頁？"
      />

      {/* 狀態頁籤 ＋ 主控快切膠囊 */}
      {realProjects.length > 0 && (
        <div className="shrink-0 mb-3 flex items-center justify-between gap-3 flex-wrap border-b border-edge pb-2.5">
          <div className="flex items-center gap-1.5 flex-wrap" role="tablist" aria-label="總表狀態篩選">
            {MATRIX_TABS.map((tab) => {
              const active = activeTab === tab;
              return (
                <button
                  key={tab}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setActiveTab(tab)}
                  className={`rounded-md px-3 py-1 text-sm transition-colors ${
                    active
                      ? 'bg-accent/20 text-accent font-medium'
                      : 'text-ink-muted hover:bg-surface hover:text-ink'
                  }`}
                >
                  {tab}
                  <span className="ml-1.5 text-xs text-ink-faint">{tabCounts[tab]}</span>
                </button>
              );
            })}
          </div>

          {/* 主控快速切換膠囊 */}
          {filterablePrograms.length > 0 && (
            <div className="flex items-center gap-1.5 flex-wrap" role="group" aria-label="依主控快速切換">
              <button
                type="button"
                aria-pressed={filterProgramId === 'ALL'}
                onClick={() => setFilterProgramId('ALL')}
                className={`rounded-full border px-2.5 py-0.5 text-xs transition-colors ${
                  filterProgramId === 'ALL'
                    ? 'border-accent/50 bg-accent/15 text-accent font-medium'
                    : 'border-edge bg-surface/60 text-ink-muted hover:text-ink'
                }`}
              >
                全部主控
                <span className="ml-1 font-mono text-[10px] opacity-75">{statusScopedAllPrograms.length}</span>
              </button>
              {filterablePrograms.map((pg) => {
                const cnt = programPillCounts.get(pg.id) ?? 0;
                const active = filterProgramId === pg.id;
                return (
                  <button
                    key={pg.id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => setFilterProgramId(active ? 'ALL' : pg.id)}
                    className={`rounded-full border px-2.5 py-0.5 text-xs transition-colors ${
                      active
                        ? 'border-accent/50 bg-accent/15 text-accent font-medium'
                        : 'border-edge bg-surface/60 text-ink-muted hover:text-ink'
                    }`}
                  >
                    {pg.name}
                    <span className="ml-1 font-mono text-[10px] opacity-75">{cnt}</span>
                  </button>
                );
              })}
              {hasUngroupedProjects && (
                <button
                  type="button"
                  aria-pressed={filterProgramId === '__ungrouped__'}
                  onClick={() => setFilterProgramId(filterProgramId === '__ungrouped__' ? 'ALL' : '__ungrouped__')}
                  className={`rounded-full border px-2.5 py-0.5 text-xs transition-colors ${
                    filterProgramId === '__ungrouped__'
                      ? 'border-accent/50 bg-accent/15 text-accent font-medium'
                      : 'border-edge bg-surface/60 text-ink-muted hover:text-ink'
                  }`}
                >
                  未歸屬
                  <span className="ml-1 font-mono text-[10px] opacity-75">{ungroupedPillCount}</span>
                </button>
              )}
            </div>
          )}
        </div>
      )}

      {realProjects.length === 0 ? (
        <p className="text-sm text-ink-faint">尚無專案。</p>
      ) : (
        <div className="flex flex-col flex-1 min-h-0">
          {/* 工作表式自訂分頁列（緊貼表格上緣） */}
          <div className="shrink-0 flex items-end justify-between gap-2 rounded-t-xl border border-b-0 border-edge bg-surface/55 px-2 pt-1.5">
            <div className="flex items-end gap-1 overflow-x-auto min-w-0" role="tablist" aria-label="總表工作表分頁">
              {sheets.map((sheet) => {
                const count = allFields.filter((f) => (f.sheetId ?? fallbackSheetId) === sheet.id).length;
                const active = sheet.id === activeSheetId;
                return (
                  <button
                    key={sheet.id}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => {
                      setSelectedSheetId(sheet.id);
                      setEditingCell(null);
                      setHoveredCell(null);
                    }}
                    className={`flex items-center gap-1.5 whitespace-nowrap rounded-t-lg px-3.5 py-1.5 text-xs transition-colors ${
                      active
                        ? 'border border-b-0 border-edge bg-panel font-semibold text-accent shadow-sm'
                        : 'text-ink-muted hover:bg-surface hover:text-ink'
                    }`}
                  >
                    <span>{sheet.name}</span>
                    <span
                      className={`rounded-full px-1.5 py-0.2 font-mono text-[10px] tabular-nums ${
                        active ? 'bg-accent/15 text-accent' : 'bg-panel/70 text-ink-faint'
                      }`}
                    >
                      {count}
                    </span>
                  </button>
                );
              })}

              {addingSheet ? (
                <div className="flex items-center gap-1 pb-1 pl-1 shrink-0">
                  <input
                    autoFocus
                    aria-label="新總表分頁名稱"
                    className="w-36 rounded-md border border-accent bg-panel px-2 py-1 text-xs text-ink placeholder:text-ink-faint outline-none"
                    placeholder="分頁名稱（例：樣品紀錄）"
                    value={newSheetName}
                    onChange={(e) => setNewSheetName(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') handleQuickAddSheet();
                      if (e.key === 'Escape') {
                        setAddingSheet(false);
                        setNewSheetName('');
                      }
                    }}
                  />
                  <button
                    type="button"
                    aria-label="確認新增分頁"
                    disabled={!newSheetName.trim()}
                    onClick={handleQuickAddSheet}
                    className="rounded-md bg-accent/20 border border-accent/40 p-1 text-accent hover:bg-accent/30 disabled:opacity-40"
                  >
                    <Check size={12} />
                  </button>
                  <button
                    type="button"
                    aria-label="取消新增分頁"
                    onClick={() => {
                      setAddingSheet(false);
                      setNewSheetName('');
                    }}
                    className="rounded-md p-1 text-ink-faint hover:text-ink"
                  >
                    <X size={12} />
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setAddingSheet(true)}
                  className="mb-1 ml-0.5 flex items-center gap-1 whitespace-nowrap rounded-md px-2 py-1 text-xs text-ink-muted hover:bg-surface hover:text-accent transition-colors shrink-0"
                >
                  <Plus size={13} aria-hidden="true" /> 新增分頁
                </button>
              )}
            </div>

            <div className="flex items-center gap-2 pb-1 shrink-0">
              <span className="hidden xl:inline text-[11px] text-ink-faint">
                點儲存格編輯 · 點專案名稱直開規格分頁
              </span>
              <button
                type="button"
                onClick={() => {
                  setManagingFields(false);
                  setManagingSheets((v) => !v);
                }}
                className={`flex items-center gap-1 rounded-md border px-2 py-1 text-xs transition-colors ${
                  managingSheets
                    ? 'border-accent/40 bg-accent/15 text-accent'
                    : 'border-edge/70 bg-panel/70 text-ink-muted hover:text-ink'
                }`}
              >
                <FolderCog size={12} aria-hidden="true" /> 管理分頁
              </button>
            </div>
          </div>

          {/* 滿版滾動表格區（頂層＋左側雙向固定凍結，不壓縮收斂欄寬） */}
          {visibleColumns.length === 0 ? (
            <div className="flex-1 flex items-center justify-center rounded-b-xl border border-edge bg-panel text-sm text-ink-faint">
              目前篩選條件下沒有符合的專案。
            </div>
          ) : (
            <div className="flex-1 min-h-0 overflow-auto rounded-b-xl border border-edge bg-panel">
              <table className="text-sm border-separate border-spacing-0 w-max min-w-full">
                <thead ref={theadRef} className="sticky top-0 z-20">
                  {/* 第一列：合併相鄰主控表頭（橫滑時主控名稱自動貼左） */}
                  <tr className="bg-surface">
                    <th
                      className={`sticky left-0 z-30 bg-surface border-b border-r border-edge ${STICKY_LEFT_SHADOW} px-3 py-1.5 text-left text-xs font-medium text-ink-faint whitespace-nowrap min-w-[13rem] w-[13rem]`}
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
                        <span className="sticky left-[13.5rem] inline-flex items-center gap-1.5">
                          <span>{span.label}</span>
                          <span className="font-normal text-[11px] text-ink-faint">({span.span})</span>
                        </span>
                      </th>
                    ))}
                  </tr>

                  {/* 第二列：專案欄頭（永遠凍結顯示：機種名 ＋ PCB板號 ＋ 產品等級 ＋ 備註） */}
                  <tr className="bg-panel">
                    <th
                      className={`sticky left-0 z-30 bg-panel border-b border-r border-edge ${STICKY_LEFT_SHADOW} px-3 py-2 text-left text-xs font-medium text-ink-muted whitespace-nowrap min-w-[13rem] w-[13rem]`}
                    >
                      <span className="truncate block">{activeSheet?.name ?? '規格項目'}</span>
                    </th>
                    {visibleColumns.map((p) => {
                      const closed = isClosedProject(p);
                      const isColHovered = hoveredCell?.projectId === p.id;
                      const ownerText = p.owner?.trim();
                      const notesText = p.notes?.trim();
                      const metaParts = [notesText, ownerText ? `窗口：${ownerText}` : ''].filter(Boolean).join(' · ');

                      return (
                        <th
                          key={p.id}
                          className={`px-3 py-2 text-left font-medium align-top min-w-[12.5rem] max-w-[16.5rem] border-b border-r border-edge/60 last:border-r-0 transition-colors ${
                            isColHovered ? 'bg-surface' : 'bg-panel'
                          } ${closed ? 'opacity-75' : ''}`}
                        >
                          <button
                            type="button"
                            onClick={() => onOpenProject(p.id, 'SPEC')}
                            title={metaParts || p.name}
                            className="group/col text-left block w-full"
                          >
                            <div className="flex items-start gap-1.5">
                              <span
                                title={p.status}
                                className={`mt-1.5 h-1.5 w-1.5 rounded-full shrink-0 ${STATUS_DOT[p.status] ?? 'bg-info'}`}
                              />
                              <span
                                className={`text-sm font-semibold leading-snug line-clamp-2 break-words flex-1 min-w-0 transition-colors ${
                                  isColHovered ? 'text-accent' : 'text-ink group-hover/col:text-accent'
                                }`}
                              >
                                {p.name}
                              </span>
                              {p.grade?.trim() && (
                                <span className="shrink-0 rounded bg-surface border border-edge/70 px-1.5 py-0.5 text-[10px] font-medium text-ink-subtle leading-none mt-0.5">
                                  {p.grade.trim()}
                                </span>
                              )}
                            </div>

                            {p.productLine?.trim() && (
                              <div className="pl-3 mt-1 font-mono text-[11px] font-normal text-ink-muted whitespace-nowrap">
                                {p.productLine.trim()}
                              </div>
                            )}

                            {metaParts && (
                              <div className="pl-3 mt-0.5 text-[11px] font-normal text-ink-faint truncate">
                                {metaParts}
                              </div>
                            )}
                          </button>
                        </th>
                      );
                    })}
                  </tr>
                </thead>

                <tbody onMouseLeave={() => setHoveredCell(null)}>
                  {visibleFields.length === 0 ? (
                    <tr>
                      <td colSpan={visibleColumns.length + 1} className="px-4 py-12 text-center text-xs text-ink-faint">
                        {sheetFields.length === 0 ? (
                          <div className="space-y-2.5">
                            <p>「{activeSheet?.name}」分頁尚未建立任何欄位。</p>
                            <button
                              type="button"
                              onClick={() => setManagingFields(true)}
                              className="inline-flex items-center gap-1.5 rounded-lg border border-accent/40 bg-accent/15 px-3 py-1.5 text-xs font-medium text-accent hover:bg-accent/25 transition-colors"
                            >
                              <Plus size={13} /> 新增此分頁欄位
                            </button>
                          </div>
                        ) : (
                          '目前篩選條件下沒有符合的規格列（可清除測項關鍵字，或關閉「僅看進行中/異常」「隱藏空白列」）。'
                        )}
                      </td>
                    </tr>
                  ) : (
                    sections.map((section) => {
                      const sectionKey = `${activeSheetId}:${section.id}`;
                      const collapsed = collapsedSections.has(sectionKey);
                      return (
                      <Fragment key={section.id}>
                        {showSectionHeaders && (
                          <tr>
                            <td
                              style={{ top: Math.max(0, theadHeight - 1) }}
                              className={`sticky left-0 z-[18] bg-surface border-b border-r border-edge shadow-[4px_2px_10px_-4px_rgba(0,0,0,0.45)] px-3 py-1.5`}
                            >
                              <button
                                type="button"
                                onClick={() => toggleSection(sectionKey)}
                                aria-expanded={!collapsed}
                                className="flex w-full items-center gap-1.5 text-left text-xs font-semibold text-accent hover:text-accent/80 transition-colors"
                              >
                                {collapsed ? (
                                  <ChevronRight size={13} className="shrink-0" aria-hidden="true" />
                                ) : (
                                  <ChevronDown size={13} className="shrink-0" aria-hidden="true" />
                                )}
                                <span className="truncate">{section.title}</span>
                                <span className="ml-auto text-[10px] font-mono font-normal text-ink-faint tabular-nums shrink-0">
                                  {section.items.length}
                                </span>
                              </button>
                            </td>
                            <td
                              colSpan={visibleColumns.length}
                              style={{ top: Math.max(0, theadHeight - 1) }}
                              className="sticky z-[14] bg-surface border-b border-edge shadow-[0_2px_6px_-3px_rgba(0,0,0,0.45)]"
                            />
                          </tr>
                        )}

                        {!collapsed && section.items.map(({ field: f, displayLabel }, rowIdx) => {
                          const filledCount = visibleColumns.filter((p) => isSpecValueFilled(p.specValues?.[f.id])).length;
                          const isRowHovered = hoveredCell?.fieldId === f.id;
                          const zebra = rowIdx % 2 === 1 ? 'bg-surface/15' : '';

                          return (
                            <tr key={f.id} className={`${zebra} transition-colors`}>
                              <td
                                className={`sticky left-0 z-10 border-b border-r border-edge ${STICKY_LEFT_SHADOW} px-3 py-2 align-middle transition-colors ${
                                  isRowHovered ? 'bg-surface' : 'bg-panel'
                                }`}
                              >
                                <div className="flex items-center justify-between gap-2 whitespace-nowrap">
                                  <span
                                    className={`text-[13px] font-medium transition-colors ${
                                      isRowHovered ? 'text-accent' : 'text-ink'
                                    }`}
                                    title={f.label}
                                  >
                                    {displayLabel}
                                  </span>
                                  <span
                                    className="text-[10px] font-mono tabular-nums text-ink-faint/80"
                                    title={`已填寫 ${filledCount} / ${visibleColumns.length} 個專案`}
                                  >
                                    {filledCount}/{visibleColumns.length}
                                  </span>
                                </div>
                              </td>

                              {visibleColumns.map((p) => {
                                const isEditing = editingCell?.projectId === p.id && editingCell?.fieldId === f.id;
                                const closed = isClosedProject(p);
                                const isColHovered = hoveredCell?.projectId === p.id;
                                const isExactCell = isRowHovered && isColHovered;

                                const crosshairClass = isExactCell
                                  ? 'bg-accent/10 ring-1 ring-inset ring-accent/35'
                                  : isRowHovered || isColHovered
                                    ? 'bg-accent/[0.05]'
                                    : '';

                                return (
                                  <td
                                    key={p.id}
                                    onMouseEnter={() => setHoveredCell({ projectId: p.id, fieldId: f.id })}
                                    className={`px-3 py-2 align-top border-b border-r border-edge/50 last:border-r-0 min-w-[12.5rem] max-w-[16.5rem] cursor-pointer transition-colors ${crosshairClass} ${
                                      closed && !isEditing ? 'opacity-75' : ''
                                    }`}
                                    onClick={() => {
                                      if (!isEditing) startEditCell(p, f);
                                    }}
                                  >
                                    {isEditing ? (
                                      f.type === '驗證狀態' ? (
                                        <div
                                          ref={editingCellRef}
                                          className="space-y-1.5"
                                          onClick={(e) => e.stopPropagation()}
                                          onBlur={(e) => {
                                            if (!e.currentTarget.contains(e.relatedTarget as Node)) {
                                              commitEditCell(p, f);
                                            }
                                          }}
                                        >
                                          {/* 5 顆彩色狀態快選按鈕 */}
                                          <div className="flex flex-wrap gap-1" role="group" aria-label={`選擇 ${p.name} ${f.label} 狀態`}>
                                            {VERIFICATION_STATUS_OPTIONS.map((opt) => {
                                              const selected = statusDraft === opt;
                                              const tone = detectStatusTone(opt) ?? 'muted';
                                              return (
                                                <button
                                                  key={opt}
                                                  type="button"
                                                  aria-pressed={selected}
                                                  onMouseDown={(e) => e.preventDefault()}
                                                  onClick={() => setStatusDraft(selected ? '' : opt)}
                                                  className={`inline-flex items-center gap-1 rounded border px-1.5 py-0.5 text-[11px] transition-all ${
                                                    selected
                                                      ? `${TONE_BADGE_STYLE[tone]} ring-1 ring-current font-semibold`
                                                      : 'border-edge bg-surface/60 text-ink-muted opacity-70 hover:opacity-100 hover:text-ink'
                                                  }`}
                                                >
                                                  {renderStatusIcon(tone, 10)}
                                                  {opt}
                                                </button>
                                              );
                                            })}
                                          </div>
                                          <textarea
                                            autoFocus
                                            aria-label={`編輯 ${p.name} ${f.label} 備註`}
                                            placeholder="單號／備註（選填）"
                                            rows={Math.max(1, Math.min(4, cellDraft.split(/\r?\n/).length))}
                                            className="w-full min-w-[10.5rem] bg-surface border border-edge rounded px-2 py-1 text-xs text-ink placeholder:text-ink-faint outline-none focus:border-accent resize-y leading-snug"
                                            value={cellDraft}
                                            onChange={(e) => setCellDraft(e.target.value)}
                                            onKeyDown={(e) => {
                                              if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
                                                e.preventDefault();
                                                commitEditCell(p, f);
                                              }
                                              if (e.key === 'Escape') {
                                                e.preventDefault();
                                                cancelEditCell();
                                              }
                                            }}
                                          />
                                          <div className="flex items-center justify-between gap-2 text-[10px] text-ink-faint">
                                            <span>Ctrl+Enter 儲存 · Esc 取消</span>
                                            <div className="flex items-center gap-2 shrink-0">
                                              {(statusDraft || cellDraft) && (
                                                <button
                                                  type="button"
                                                  onMouseDown={(e) => e.preventDefault()}
                                                  onClick={() => commitEditCell(p, f, '', '')}
                                                  className="text-ink-faint hover:text-danger"
                                                >
                                                  清除
                                                </button>
                                              )}
                                              <button
                                                type="button"
                                                onMouseDown={(e) => e.preventDefault()}
                                                onClick={cancelEditCell}
                                                className="text-ink-faint hover:text-ink"
                                              >
                                                取消
                                              </button>
                                              <button
                                                type="button"
                                                onMouseDown={(e) => e.preventDefault()}
                                                onClick={() => commitEditCell(p, f)}
                                                className="text-accent hover:underline font-medium"
                                              >
                                                完成
                                              </button>
                                            </div>
                                          </div>
                                        </div>
                                      ) : (
                                        <div
                                          ref={editingCellRef}
                                          className="space-y-1.5"
                                          onClick={(e) => e.stopPropagation()}
                                        >
                                          <textarea
                                            autoFocus
                                            aria-label={`編輯 ${p.name} ${f.label}`}
                                            rows={Math.max(2, Math.min(6, cellDraft.split(/\r?\n/).length + 1))}
                                            className="w-full min-w-[10.5rem] bg-surface border border-accent rounded px-2 py-1 text-xs text-ink outline-none resize-y leading-snug"
                                            value={cellDraft}
                                            onChange={(e) => setCellDraft(e.target.value)}
                                            onBlur={() => commitEditCell(p, f)}
                                            onKeyDown={(e) => {
                                              if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
                                                e.preventDefault();
                                                commitEditCell(p, f);
                                              }
                                              if (e.key === 'Escape') {
                                                e.preventDefault();
                                                cancelEditCell();
                                              }
                                            }}
                                          />
                                          <div className="flex items-center justify-between gap-2 text-[10px] text-ink-faint">
                                            <button
                                              type="button"
                                              aria-label={`標記 ${p.name} ${f.label} 為 N/A`}
                                              onMouseDown={(e) => e.preventDefault()}
                                              onClick={() => commitEditCell(p, f, '', 'N/A')}
                                              className="inline-flex items-center gap-1 rounded border border-edge bg-surface/80 px-1.5 py-0.5 text-[10px] font-medium text-ink-muted hover:border-ink-muted hover:text-ink transition-colors"
                                            >
                                              <Ban size={10} aria-hidden="true" />
                                              設為 N/A
                                            </button>
                                            <div className="flex items-center gap-2 shrink-0">
                                              {cellDraft.trim() && (
                                                <button
                                                  type="button"
                                                  onMouseDown={(e) => e.preventDefault()}
                                                  onClick={() => commitEditCell(p, f, '', '')}
                                                  className="text-ink-faint hover:text-danger"
                                                >
                                                  清除
                                                </button>
                                              )}
                                              <button
                                                type="button"
                                                onMouseDown={(e) => e.preventDefault()}
                                                onClick={cancelEditCell}
                                                className="text-ink-faint hover:text-ink"
                                              >
                                                取消
                                              </button>
                                              <button
                                                type="button"
                                                onMouseDown={(e) => e.preventDefault()}
                                                onClick={() => commitEditCell(p, f)}
                                                className="text-accent hover:underline font-medium"
                                              >
                                                完成
                                              </button>
                                            </div>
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
      )}
    </div>
  );
}
