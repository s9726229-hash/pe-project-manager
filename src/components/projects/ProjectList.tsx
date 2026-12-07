import { ChevronDown, ChevronRight, FolderCog, Plus, Search, Trash2, X } from 'lucide-react';
import { useState } from 'react';
import type { Program, Project, Task } from '../../types';
import {
  computeProgressPercent,
  flattenLeaves,
  getEffectiveStageSummary,
  getTargetMpDate,
  isMilestoneDone,
  isProjectAtRisk,
} from '../../services/milestoneUtils';
import { toProgramTaskProjectId } from '../../services/projectUtils';
import { addCalendarDaysIso, localTodayIso, startOfWeekIso } from '../../services/dateUtils';
import { DEFAULT_PROJECT_ID } from '../../hooks/useProjects';

interface ProjectListProps {
  projects: Project[];
  programs: Program[];
  tasks?: Task[];
  onOpen: (id: string) => void;
  onNewProject: () => void;
  onDelete?: (id: string) => void;
  onAddProgram?: (name: string) => string;
  onRenameProgram?: (id: string, name: string) => void;
  onDeleteProgram?: (id: string) => void;
}

type ProjectTab = '全部' | '進行中' | '有風險' | '已完成';

const TABS: ProjectTab[] = ['全部', '進行中', '有風險', '已完成'];
const DEFAULT_COL_WIDTHS = ['21%', '18%', '8%', '11%', '8%', '20%', '14%'];
const COL_WIDTHS_STORAGE_KEY = 'pe-pm:projectListColWidths:v3';
const STATUS_COLOR: Record<string, string> = {
  '進行中': 'text-info bg-info/10 border-info/25',
  '暫停': 'text-warning bg-warning/10 border-warning/25',
  '取消': 'text-ink-faint bg-surface/60 border-edge',
  '已完成': 'text-success bg-success/10 border-success/25',
};

function loadColWidths(): string[] {
  try {
    const saved = localStorage.getItem(COL_WIDTHS_STORAGE_KEY);
    if (saved) {
      const widths = JSON.parse(saved);
      if (Array.isArray(widths) && widths.length === DEFAULT_COL_WIDTHS.length && widths.every((width) => typeof width === 'string')) return widths;
    }
  } catch { /* local storage is optional */ }
  return DEFAULT_COL_WIDTHS;
}

function isClosedProject(project: Project): boolean {
  return project.status === '已完成' || project.status === '取消';
}

function countOverdueMilestones(project: Project, today: string): number {
  if (isClosedProject(project)) return 0;
  return flattenLeaves(project.milestones).filter(
    (m) => !isMilestoneDone(m) && !!m.plannedDate && m.plannedDate < today
  ).length;
}

function currentStageInfo(project: Project): { stage: string; next?: string; earlierOpenCount: number } {
  const { stage, next, earlierOpenCount } = getEffectiveStageSummary(project.milestones);
  if (!stage) return { stage: '—', earlierOpenCount: 0 };
  return { stage: stage.name, next, earlierOpenCount };
}

function getGroupSummary(projects: Project[], weekEnd: string) {
  const active = projects.filter((p) => !isClosedProject(p));
  const basis = active.length > 0 ? active : projects;
  const progress = basis.length > 0
    ? Math.round(basis.reduce((total, project) => total + computeProgressPercent(project.milestones), 0) / basis.length)
    : 0;
  const atRisk = projects.filter((project) => isProjectAtRisk(project, weekEnd)).length;
  return { progress, atRisk };
}

function projectMatchesQuery(project: Project, query: string, programName: string): boolean {
  const q = query.toLowerCase();
  return (
    project.name.toLowerCase().includes(q) ||
    project.productLine.toLowerCase().includes(q) ||
    project.grade.toLowerCase().includes(q) ||
    project.notes.toLowerCase().includes(q) ||
    project.owner.toLowerCase().includes(q) ||
    programName.toLowerCase().includes(q)
  );
}

interface ProjectTableProps {
  projects: Project[];
  colWidths: string[];
  today: string;
  weekEnd: string;
  muted?: boolean;
  onResizeCol: (index: number, px: number) => void;
  onOpen: (id: string) => void;
}

function ProjectTable({ projects, colWidths, today, weekEnd, muted = false, onResizeCol, onOpen }: ProjectTableProps) {
  const headers = ['機種', 'PCB板號', '產品等級', '備註', '狀態', '目前階段', '進度%'];

  function startResize(event: React.MouseEvent, index: number) {
    event.preventDefault();
    event.stopPropagation();
    const header = (event.currentTarget as HTMLElement).closest('th');
    if (!header) return;
    const startX = event.clientX;
    const startWidth = header.offsetWidth;
    function onMove(moveEvent: MouseEvent) {
      onResizeCol(index, Math.max(60, startWidth + moveEvent.clientX - startX));
    }
    function onUp() {
      document.removeEventListener('mousemove', onMove);
      document.removeEventListener('mouseup', onUp);
      document.body.style.cursor = '';
    }
    document.addEventListener('mousemove', onMove);
    document.addEventListener('mouseup', onUp);
    document.body.style.cursor = 'col-resize';
  }

  return (
    <table className="w-full text-sm table-fixed">
      <colgroup>{colWidths.map((width, index) => <col key={index} style={{ width }} />)}</colgroup>
      <thead className="bg-panel text-ink-muted text-xs">
        <tr>
          {headers.map((header, index) => (
            <th key={header} className={`relative px-4 py-2 whitespace-nowrap ${index === 6 ? 'text-right' : 'text-left'}`}>
              {header}
              <span onMouseDown={(event) => startResize(event, index)} className="absolute right-0 top-0 h-full w-1.5 cursor-col-resize hover:bg-accent/50 select-none" />
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {projects.map((project) => {
          const progress = computeProgressPercent(project.milestones);
          const stage = currentStageInfo(project);
          const targetMp = getTargetMpDate(project.milestones);
          const closed = isClosedProject(project);
          const overdueCount = countOverdueMilestones(project, today);
          const atRisk = !closed && isProjectAtRisk(project, weekEnd);
          const mpOverdue = !closed && !!targetMp && targetMp < today;
          const barColor = closed || progress === 100 ? 'bg-success' : 'bg-info';

          return (
            <tr
              key={project.id}
              className={`border-t border-edge hover:bg-panel/60 cursor-pointer transition-opacity ${muted || closed ? 'opacity-75 hover:opacity-100' : ''}`}
              onClick={() => onOpen(project.id)}
            >
              <td className="px-4 py-3 font-medium break-words">{project.name}</td>
              <td className="px-4 py-3 text-ink-muted text-xs font-mono whitespace-normal break-all">{project.productLine || '—'}</td>
              <td className="px-4 py-3 text-ink-muted whitespace-nowrap">
                {project.grade ? (
                  <span className="text-xs px-1.5 py-0.5 rounded bg-surface text-ink-subtle">{project.grade}</span>
                ) : '—'}
              </td>
              <td className="px-4 py-3 text-ink-muted break-words">{project.notes || '—'}</td>
              <td className="px-4 py-3 whitespace-nowrap">
                <span className={`text-xs px-2 py-0.5 rounded border ${STATUS_COLOR[project.status] ?? 'text-ink-subtle bg-surface/60 border-edge'}`}>
                  {project.status || '進行中'}
                </span>
              </td>
              <td className="px-4 py-3 text-ink-muted" title={stage.next ? `${stage.stage} — ${stage.next}` : stage.stage}>
                <div className="leading-5 break-words flex items-center gap-1.5 flex-wrap">
                  <span>{stage.stage}</span>
                  {overdueCount > 0 ? (
                    <span className="text-[10px] px-1.5 py-0.5 rounded border border-danger/30 bg-danger/10 text-danger whitespace-nowrap font-medium">
                      逾期 {overdueCount}
                    </span>
                  ) : atRisk ? (
                    <span className="text-[10px] px-1.5 py-0.5 rounded border border-warning/30 bg-warning/10 text-warning whitespace-nowrap font-medium">
                      本週到期
                    </span>
                  ) : null}
                  {stage.earlierOpenCount > 0 && (
                    <span className="text-[10px] px-1.5 py-0.5 rounded bg-warning/15 text-warning whitespace-nowrap">
                      前期尚餘 {stage.earlierOpenCount} 項
                    </span>
                  )}
                </div>
                {stage.next && <div className="text-xs text-ink-faint leading-4 break-words">Next: {stage.next}</div>}
              </td>
              <td className="px-4 py-3">
                <div className="flex flex-col items-end gap-0.5 whitespace-nowrap">
                  <div className="flex items-center justify-end gap-2">
                    <div className="w-14 h-1.5 bg-surface rounded-full overflow-hidden shrink-0">
                      <div className={`h-full ${barColor} rounded-full`} style={{ width: `${progress}%` }} />
                    </div>
                    <span className="text-xs text-ink-muted tabular-nums w-8 text-right">{progress}%</span>
                  </div>
                  {targetMp && (
                    <span className={`text-[10px] font-mono ${mpOverdue ? 'text-danger' : 'text-ink-faint'}`}>
                      MP {targetMp}
                    </span>
                  )}
                </div>
              </td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

interface ProjectGroupListProps {
  projects: Project[];
  programs: Program[];
  colWidths: string[];
  collapsedProgramIds: Set<string>;
  keyPrefix: string;
  today: string;
  weekEnd: string;
  muted?: boolean;
  onToggleProgram: (key: string) => void;
  onResizeCol: (index: number, px: number) => void;
  onOpen: (id: string) => void;
}

function ProjectGroupList({
  projects,
  programs,
  colWidths,
  collapsedProgramIds,
  keyPrefix,
  today,
  weekEnd,
  muted = false,
  onToggleProgram,
  onResizeCol,
  onOpen,
}: ProjectGroupListProps) {
  const programIds = new Set(programs.map((program) => program.id));
  const grouped = programs
    .map((program) => ({ program, projects: projects.filter((project) => project.programId === program.id) }))
    .filter((group) => group.projects.length > 0);
  const ungrouped = projects.filter((project) => !project.programId || !programIds.has(project.programId));

  return (
    <div className="space-y-4">
      {grouped.map(({ program, projects: groupProjects }) => {
        const collapseKey = `${keyPrefix}:${program.id}`;
        const collapsed = collapsedProgramIds.has(collapseKey);
        const summary = getGroupSummary(groupProjects, weekEnd);
        const contentId = `program-${keyPrefix}-${program.id}`;
        const summaryLabel = `${program.name} 群組，${groupProjects.length} 個機種，進度 ${summary.progress}%，${summary.atRisk} 個風險中`;
        const groupAccent = muted
          ? 'border-l-success/60'
          : summary.atRisk > 0
            ? 'border-l-warning/75'
            : 'border-l-accent/70';

        return (
          <section key={collapseKey} className={`border border-edge border-l-[3px] ${groupAccent} rounded-xl overflow-hidden`}>
            <button
              type="button"
              aria-expanded={!collapsed}
              aria-controls={contentId}
              aria-label={summaryLabel}
              onClick={() => onToggleProgram(collapseKey)}
              className="w-full flex items-center gap-3 px-4 py-2.5 text-left bg-panel/60 hover:bg-panel transition-colors"
            >
              {collapsed ? <ChevronRight size={15} aria-hidden="true" /> : <ChevronDown size={15} aria-hidden="true" />}
              <span className="font-semibold text-sm text-ink">{program.name}</span>
              <span className="text-xs text-ink-faint">{groupProjects.length} 個機種</span>
              <span className="ml-auto text-xs text-ink-muted tabular-nums">{summary.progress}%</span>
              {!muted && (
                <span className={`text-xs ${summary.atRisk > 0 ? 'text-warning' : 'text-success'}`}>
                  {summary.atRisk} 個風險中
                </span>
              )}
            </button>
            {!collapsed && (
              <div id={contentId} className="overflow-x-auto">
                <ProjectTable
                  projects={groupProjects}
                  colWidths={colWidths}
                  today={today}
                  weekEnd={weekEnd}
                  muted={muted}
                  onResizeCol={onResizeCol}
                  onOpen={onOpen}
                />
              </div>
            )}
          </section>
        );
      })}
      {ungrouped.length > 0 && (
        <div>
          {grouped.length > 0 && <h2 className="text-xs font-semibold text-ink-faint mb-2">未歸屬主控/Other</h2>}
          <div className="border border-edge rounded-xl overflow-x-auto">
            <ProjectTable
              projects={ungrouped}
              colWidths={colWidths}
              today={today}
              weekEnd={weekEnd}
              muted={muted}
              onResizeCol={onResizeCol}
              onOpen={onOpen}
            />
          </div>
        </div>
      )}
    </div>
  );
}

export default function ProjectList({
  projects,
  programs,
  tasks = [],
  onOpen,
  onNewProject,
  onAddProgram,
  onRenameProgram,
  onDeleteProgram,
}: ProjectListProps) {
  const realProjects = projects.filter((project) => project.id !== DEFAULT_PROJECT_ID);
  const today = localTodayIso();
  const weekEnd = addCalendarDaysIso(startOfWeekIso(today), 6) ?? today;

  const [activeTab, setActiveTab] = useState<ProjectTab>('全部');
  const [searchQuery, setSearchQuery] = useState('');
  const [doneExpandedInAll, setDoneExpandedInAll] = useState(false);
  const [colWidths, setColWidths] = useState<string[]>(loadColWidths);
  const [collapsedProgramIds, setCollapsedProgramIds] = useState<Set<string>>(() => new Set());
  const [managingPrograms, setManagingPrograms] = useState(false);
  const [newProgramName, setNewProgramName] = useState('');
  const [confirmDeleteProgramId, setConfirmDeleteProgramId] = useState<string | null>(null);

  const customized = colWidths.some((width, index) => width !== DEFAULT_COL_WIDTHS[index]);
  const canManagePrograms = !!(onAddProgram || onRenameProgram || onDeleteProgram);

  const programNameById = new Map(programs.map((pg) => [pg.id, pg.name]));
  const trimmedQuery = searchQuery.trim();
  const searchFiltered = trimmedQuery
    ? realProjects.filter((project) =>
        projectMatchesQuery(project, trimmedQuery, project.programId ? (programNameById.get(project.programId) ?? '') : '')
      )
    : realProjects;

  const activeProjects = searchFiltered.filter((p) => !isClosedProject(p));
  const riskProjects = searchFiltered.filter((p) => isProjectAtRisk(p, weekEnd));
  const closedProjects = searchFiltered.filter((p) => isClosedProject(p));

  const tabCounts: Record<ProjectTab, number> = {
    '全部': searchFiltered.length,
    '進行中': activeProjects.length,
    '有風險': riskProjects.length,
    '已完成': closedProjects.length,
  };

  // 重複名稱偵測（用來提醒管理面板裡已存在的同名主控，例如兩個「呆滯顆粒」）
  const normalizedNameCounts = new Map<string, number>();
  for (const pg of programs) {
    const key = pg.name.trim().toLowerCase();
    normalizedNameCounts.set(key, (normalizedNameCounts.get(key) ?? 0) + 1);
  }
  const duplicateNewProgram = !!newProgramName.trim() && normalizedNameCounts.has(newProgramName.trim().toLowerCase());

  function handleAddProgramSubmit() {
    if (!onAddProgram || !newProgramName.trim() || duplicateNewProgram) return;
    onAddProgram(newProgramName.trim());
    setNewProgramName('');
  }

  function resizeCol(index: number, px: number) {
    setColWidths((previous) => {
      const next = [...previous];
      next[index] = `${px}px`;
      try { localStorage.setItem(COL_WIDTHS_STORAGE_KEY, JSON.stringify(next)); } catch { /* local storage is optional */ }
      return next;
    });
  }

  function toggleProgram(key: string) {
    setCollapsedProgramIds((previous) => {
      const next = new Set(previous);
      if (next.has(key)) next.delete(key); else next.add(key);
      return next;
    });
  }

  const isClosedCollapsedInAll = activeTab === '全部' && !trimmedQuery && !doneExpandedInAll;

  return (
    <div>
      {/* 頂部標題與控制列（對齊待辦頁） */}
      <div className="mb-4 flex items-center justify-between gap-3 flex-wrap">
        <h1 className="text-2xl font-semibold">專案</h1>
        <div className="flex items-center gap-2.5 flex-wrap">
          <div className="flex items-center gap-1.5 rounded-lg border border-edge bg-surface px-2.5 py-1.5">
            <Search size={13} className="text-ink-faint shrink-0" aria-hidden="true" />
            <input
              aria-label="篩選專案關鍵字"
              className="w-44 bg-transparent text-xs text-ink placeholder:text-ink-faint outline-none"
              placeholder="篩選機種／板號／備註..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
            />
            {searchQuery && (
              <button type="button" aria-label="清除關鍵字" onClick={() => setSearchQuery('')} className="text-ink-faint hover:text-ink">
                <X size={12} />
              </button>
            )}
          </div>
          {customized && (
            <button
              type="button"
              onClick={() => { try { localStorage.removeItem(COL_WIDTHS_STORAGE_KEY); } catch { /* ignore */ } setColWidths(DEFAULT_COL_WIDTHS); }}
              className="text-xs text-ink-faint hover:text-ink-subtle transition-colors"
            >
              重設欄寬
            </button>
          )}
          {canManagePrograms && (
            <button
              type="button"
              onClick={() => { setManagingPrograms((open) => !open); setConfirmDeleteProgramId(null); }}
              className={`flex items-center gap-1.5 text-sm rounded-lg px-3 py-1.5 border transition-colors ${
                managingPrograms
                  ? 'bg-accent/15 border-accent/40 text-accent'
                  : 'bg-surface border-edge text-ink-subtle hover:text-ink'
              }`}
            >
              <FolderCog size={15} /> 管理主控/Other
            </button>
          )}
          <button
            type="button"
            onClick={onNewProject}
            className="flex items-center gap-1 text-sm bg-accent text-canvas hover:bg-accent/80 rounded-lg px-3 py-1.5"
          >
            <Plus size={16} /> 新增專案
          </button>
        </div>
      </div>

      {/* 主控/Other 管理面板 */}
      {managingPrograms && canManagePrograms && (
        <section className="mb-5 p-4 rounded-xl border border-edge bg-panel/60 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-3 flex-wrap">
              <h2 className="text-sm font-semibold text-ink-subtle">主控/Other 清單管理</h2>
              <span className="text-xs text-ink-faint">刪除群組不會刪除專案，底下機種改為未歸屬、平台任務移至日常行政/雜項。</span>
            </div>
            <button
              type="button"
              aria-label="關閉主控管理"
              onClick={() => { setManagingPrograms(false); setConfirmDeleteProgramId(null); }}
              className="text-ink-faint hover:text-ink p-1 rounded transition-colors shrink-0"
            >
              <X size={15} />
            </button>
          </div>
          {programs.length === 0 ? (
            <p className="text-xs text-ink-faint">目前尚未建立任何主控/Other 群組。</p>
          ) : (
            <div className="space-y-2">
              {programs.map((program) => {
                const count = realProjects.filter((p) => p.programId === program.id).length;
                const platformTaskCount = tasks.filter((t) => t.projectId === toProgramTaskProjectId(program.id)).length;
                const isDuplicate = (normalizedNameCounts.get(program.name.trim().toLowerCase()) ?? 0) > 1;
                const confirming = confirmDeleteProgramId === program.id;
                return (
                  <div key={program.id} className="flex items-center gap-3 bg-surface/60 rounded-lg px-3 py-2">
                    <input
                      aria-label={`主控名稱 ${program.name}`}
                      className="flex-1 min-w-0 bg-transparent text-sm text-ink outline-none border-b border-transparent focus:border-accent"
                      value={program.name}
                      onChange={(e) => onRenameProgram?.(program.id, e.target.value)}
                      disabled={!onRenameProgram}
                    />
                    {isDuplicate && (
                      <span className="text-[11px] px-1.5 py-0.5 rounded bg-warning/15 text-warning shrink-0">重複名稱</span>
                    )}
                    <span className="text-xs text-ink-faint shrink-0">
                      {count} 個機種{platformTaskCount > 0 ? ` · ${platformTaskCount} 筆平台任務` : ''}
                    </span>
                    {onDeleteProgram && (
                      confirming ? (
                        <div className="flex items-center gap-2 shrink-0 text-xs">
                          <button
                            type="button"
                            onClick={() => { onDeleteProgram(program.id); setConfirmDeleteProgramId(null); }}
                            className="text-danger hover:underline"
                          >
                            確認刪除
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteProgramId(null)}
                            className="text-ink-faint hover:text-ink-subtle"
                          >
                            取消
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          aria-label={`刪除主控 ${program.name}`}
                          onClick={() => setConfirmDeleteProgramId(program.id)}
                          className="text-ink-faint hover:text-danger p-1 shrink-0"
                        >
                          <Trash2 size={14} />
                        </button>
                      )
                    )}
                  </div>
                );
              })}
            </div>
          )}
          {onAddProgram && (
            <div className="space-y-1 pt-1">
              <div className="flex items-center gap-2">
                <input
                  className="flex-1 max-w-xs bg-surface border border-edge rounded-lg px-2.5 py-1.5 text-xs outline-none focus:border-accent"
                  placeholder="新增主控/Other 名稱..."
                  value={newProgramName}
                  onChange={(e) => setNewProgramName(e.target.value)}
                  onKeyDown={(e) => e.key === 'Enter' && handleAddProgramSubmit()}
                />
                <button
                  type="button"
                  onClick={handleAddProgramSubmit}
                  disabled={!newProgramName.trim() || duplicateNewProgram}
                  className="text-xs px-3 py-1.5 rounded-lg bg-accent/20 border border-accent/40 text-accent hover:bg-accent/30 disabled:opacity-40"
                >
                  新增
                </button>
              </div>
              {duplicateNewProgram && (
                <p className="text-[11px] text-warning">此主控名稱已存在，請直接選用或輸入不同名稱。</p>
              )}
            </div>
          )}
        </section>
      )}

      {/* 狀態頁籤（與待辦頁同款） */}
      {realProjects.length > 0 && (
        <div className="mb-4 flex flex-wrap gap-2 border-b border-edge pb-3" role="tablist" aria-label="專案篩選">
          {TABS.map((tab) => {
            const active = activeTab === tab;
            return (
              <button
                key={tab}
                type="button"
                role="tab"
                id={`project-tab-${tab}`}
                aria-controls="project-tab-panel"
                aria-selected={active}
                onClick={() => setActiveTab(tab)}
                className={`rounded-md px-3 py-1.5 text-sm transition-colors ${
                  active
                    ? 'bg-accent/20 text-accent'
                    : 'text-ink-muted hover:bg-surface hover:text-ink'
                } focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-canvas`}
              >
                {tab}
                <span className="ml-1.5 text-xs text-ink-faint">{tabCounts[tab]}</span>
              </button>
            );
          })}
        </div>
      )}

      {realProjects.length === 0 ? (
        <p className="text-ink-faint text-sm">尚無專案，請新增專案。</p>
      ) : (
        <div id="project-tab-panel" role="tabpanel" aria-labelledby={`project-tab-${activeTab}`} className="space-y-6">
          {activeTab === '全部' && (
            <>
              {activeProjects.length > 0 ? (
                <ProjectGroupList
                  projects={activeProjects}
                  programs={programs}
                  colWidths={colWidths}
                  collapsedProgramIds={collapsedProgramIds}
                  keyPrefix="active"
                  today={today}
                  weekEnd={weekEnd}
                  onToggleProgram={toggleProgram}
                  onResizeCol={resizeCol}
                  onOpen={onOpen}
                />
              ) : closedProjects.length === 0 ? (
                <p className="text-sm text-ink-faint">目前沒有符合此篩選條件的專案。</p>
              ) : (
                <p className="text-sm text-ink-faint">目前沒有進行中的專案。</p>
              )}

              {closedProjects.length > 0 && (
                <section>
                  {!trimmedQuery ? (
                    <button
                      type="button"
                      onClick={() => setDoneExpandedInAll((v) => !v)}
                      className="mb-3 flex w-full items-center gap-2 text-left group"
                    >
                      {isClosedCollapsedInAll ? (
                        <ChevronRight size={14} className="text-ink-muted group-hover:text-ink" />
                      ) : (
                        <ChevronDown size={14} className="text-ink-muted group-hover:text-ink" />
                      )}
                      <span className="text-xs font-semibold text-success">已完成</span>
                      <span className="text-xs text-ink-faint">{closedProjects.length} 個專案</span>
                      <span className="text-[11px] text-ink-faint group-hover:text-ink-muted">
                        {isClosedCollapsedInAll ? '（點擊展開）' : '（點擊收合）'}
                      </span>
                      <div className="h-px flex-1 bg-surface" />
                    </button>
                  ) : (
                    <div className="mb-3 flex items-center gap-3">
                      <span className="text-xs font-semibold text-success">已完成</span>
                      <span className="text-xs text-ink-faint">{closedProjects.length} 個專案</span>
                      <div className="h-px flex-1 bg-surface" />
                    </div>
                  )}
                  {!isClosedCollapsedInAll && (
                    <ProjectGroupList
                      projects={closedProjects}
                      programs={programs}
                      colWidths={colWidths}
                      collapsedProgramIds={collapsedProgramIds}
                      keyPrefix="closed"
                      today={today}
                      weekEnd={weekEnd}
                      muted
                      onToggleProgram={toggleProgram}
                      onResizeCol={resizeCol}
                      onOpen={onOpen}
                    />
                  )}
                </section>
              )}
            </>
          )}

          {activeTab === '進行中' && (
            activeProjects.length === 0 ? (
              <p className="text-sm text-ink-faint">目前沒有進行中的專案。</p>
            ) : (
              <ProjectGroupList
                projects={activeProjects}
                programs={programs}
                colWidths={colWidths}
                collapsedProgramIds={collapsedProgramIds}
                keyPrefix="active"
                today={today}
                weekEnd={weekEnd}
                onToggleProgram={toggleProgram}
                onResizeCol={resizeCol}
                onOpen={onOpen}
              />
            )
          )}

          {activeTab === '有風險' && (
            riskProjects.length === 0 ? (
              <p className="text-sm text-ink-faint">目前沒有有風險的專案。</p>
            ) : (
              <ProjectGroupList
                projects={riskProjects}
                programs={programs}
                colWidths={colWidths}
                collapsedProgramIds={collapsedProgramIds}
                keyPrefix="risk"
                today={today}
                weekEnd={weekEnd}
                onToggleProgram={toggleProgram}
                onResizeCol={resizeCol}
                onOpen={onOpen}
              />
            )
          )}

          {activeTab === '已完成' && (
            closedProjects.length === 0 ? (
              <p className="text-sm text-ink-faint">目前沒有已完成的專案。</p>
            ) : (
              <ProjectGroupList
                projects={closedProjects}
                programs={programs}
                colWidths={colWidths}
                collapsedProgramIds={collapsedProgramIds}
                keyPrefix="closed"
                today={today}
                weekEnd={weekEnd}
                muted
                onToggleProgram={toggleProgram}
                onResizeCol={resizeCol}
                onOpen={onOpen}
              />
            )
          )}
        </div>
      )}
    </div>
  );
}
