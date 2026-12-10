import {
  AlertTriangle,
  CalendarClock,
  CheckSquare,
  ChevronDown,
  ChevronRight,
  ChevronsDownUp,
  ChevronsUpDown,
  FolderCog,
  FolderKanban,
  PanelRightOpen,
  Plus,
  Search,
  X,
} from 'lucide-react';
import { useState } from 'react';
import type { Program, Project, Task } from '../../types';
import type { ProjectDetailTab } from './ProjectDetail';
import ListManagerDrawer from '../common/ListManagerDrawer';
import ProjectQuickDrawer from './ProjectQuickDrawer';
import {
  computeProgressPercent,
  flattenLeaves,
  getEffectiveStageSummary,
  getTargetMpDate,
  isMilestoneDone,
  isProjectAtRisk,
} from '../../services/milestoneUtils';
import { getEffectiveStatus } from '../../services/taskUtils';
import { toProgramTaskProjectId } from '../../services/projectUtils';
import { addCalendarDaysIso, localTodayIso, startOfWeekIso } from '../../services/dateUtils';
import { DEFAULT_PROJECT_ID } from '../../hooks/useProjects';

interface ProjectListProps {
  projects: Project[];
  programs: Program[];
  tasks?: Task[];
  onOpen: (id: string, initialTab?: ProjectDetailTab) => void;
  onNewProject: () => void;
  onUpdateProject?: (id: string, patch: Partial<Project>) => void;
  onDelete?: (id: string) => void;
  onAddProgram?: (name: string) => string;
  onRenameProgram?: (id: string, name: string) => void;
  onMoveProgram?: (id: string, direction: 'up' | 'down') => void;
  onReorderProgram?: (dragId: string, targetId: string, position: 'before' | 'after') => void;
  onDeleteProgram?: (id: string, reassignToProgramId?: string) => void;
}

type ProjectTab = '全部' | '進行中' | '有風險' | '已完成';

const TABS: ProjectTab[] = ['全部', '進行中', '有風險', '已完成'];

// 5 欄固定網格（對齊新版待辦清單風格）：專案識別 | 目前階段與風險 | 待辦 | 預計MP | 進度與快覽
const PROJECT_GRID =
  'grid grid-cols-[minmax(15rem,2.1fr)_minmax(11rem,1.45fr)_5rem_6.5rem_9.25rem] items-center gap-3';

const STATUS_DOT: Record<string, string> = {
  進行中: 'bg-info',
  暫停: 'bg-warning',
  取消: 'bg-ink-faint',
  已完成: 'bg-success',
};

const STATUS_BADGE: Record<string, string> = {
  進行中: 'text-info bg-info/10 border-info/25',
  暫停: 'text-warning bg-warning/10 border-warning/25',
  取消: 'text-ink-faint bg-surface/60 border-edge',
  已完成: 'text-success bg-success/10 border-success/25',
};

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
  const progress =
    basis.length > 0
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

interface ProjectGridTableProps {
  projects: Project[];
  openTaskCountByProject: Map<string, number>;
  today: string;
  weekEnd: string;
  muted?: boolean;
  quickPeekId: string | null;
  onOpen: (id: string, initialTab?: ProjectDetailTab) => void;
  onQuickPeek: (id: string) => void;
}

function ProjectGridTable({
  projects,
  openTaskCountByProject,
  today,
  weekEnd,
  muted = false,
  quickPeekId,
  onOpen,
  onQuickPeek,
}: ProjectGridTableProps) {
  return (
    <div className="min-w-[46rem]">
      {/* 表頭 */}
      <div
        className={`${PROJECT_GRID} bg-surface/60 border-b border-edge px-4 py-1.5 text-[11px] font-medium text-ink-faint select-none`}
      >
        <span>機種 / PCB板號</span>
        <span>目前階段</span>
        <span className="text-center">待辦</span>
        <span className="text-right">預計 MP</span>
        <span className="text-right">進度</span>
      </div>

      {/* 資料列 */}
      <div className="divide-y divide-edge/60 bg-panel/40">
        {projects.map((project) => {
          const progress = computeProgressPercent(project.milestones);
          const stage = currentStageInfo(project);
          const targetMp = getTargetMpDate(project.milestones);
          const closed = isClosedProject(project);
          const overdueCount = countOverdueMilestones(project, today);
          const atRisk = !closed && isProjectAtRisk(project, weekEnd);
          const mpOverdue = !closed && !!targetMp && targetMp < today;
          const barColor = closed || progress === 100 ? 'bg-success' : overdueCount > 0 ? 'bg-warning' : 'bg-info';
          const openTasks = openTaskCountByProject.get(project.id) ?? 0;
          const statusLabel = project.status || '進行中';
          const isPeeking = quickPeekId === project.id;

          return (
            <div
              key={project.id}
              role="button"
              tabIndex={0}
              onClick={() => onOpen(project.id, 'SCHEDULE')}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  onOpen(project.id, 'SCHEDULE');
                }
              }}
              className={`${PROJECT_GRID} px-4 py-2.5 cursor-pointer transition-colors ${
                isPeeking
                  ? 'bg-accent/15'
                  : muted || closed
                    ? 'opacity-75 hover:opacity-100 hover:bg-surface/55'
                    : 'hover:bg-surface/55'
              }`}
            >
              {/* Col 1: 專案識別（狀態燈＋機種名＋等級＋PCB板號＋備註） */}
              <div className="min-w-0">
                <div className="flex items-center gap-1.5 min-w-0 flex-wrap">
                  <span
                    title={statusLabel}
                    className={`h-2 w-2 rounded-full shrink-0 ${STATUS_DOT[statusLabel] ?? 'bg-info'}`}
                  />
                  <span className="text-sm font-semibold text-ink break-words leading-snug">
                    {project.name}
                  </span>
                  {project.grade?.trim() && (
                    <span className="rounded bg-surface border border-edge/70 px-1.5 py-0.5 text-[10px] font-medium text-ink-subtle leading-none shrink-0">
                      {project.grade.trim()}
                    </span>
                  )}
                  {statusLabel !== '進行中' && (
                    <span
                      className={`rounded border px-1.5 py-0.5 text-[10px] leading-none shrink-0 ${
                        STATUS_BADGE[statusLabel] ?? 'text-ink-subtle bg-surface/60 border-edge'
                      }`}
                    >
                      {statusLabel}
                    </span>
                  )}
                </div>
                {(project.productLine?.trim() || project.notes?.trim() || project.owner?.trim()) && (
                  <div className="mt-0.5 pl-3.5 flex items-center gap-2 flex-wrap text-xs text-ink-muted">
                    {project.productLine?.trim() && (
                      <span className="font-mono text-[11px] whitespace-normal text-ink-muted">
                        {project.productLine.trim()}
                      </span>
                    )}
                    {project.notes?.trim() && (
                      <span className="text-[11px] text-ink-faint truncate max-w-[14rem]" title={project.notes.trim()}>
                        {project.notes.trim()}
                      </span>
                    )}
                    {project.owner?.trim() && (
                      <span className="text-[10px] text-ink-faint shrink-0">@{project.owner.trim()}</span>
                    )}
                  </div>
                )}
              </div>

              {/* Col 2: 目前階段 ＆ 風險警示 */}
              <div className="min-w-0" title={stage.next ? `${stage.stage} — ${stage.next}` : stage.stage}>
                <div className="flex items-center gap-1.5 flex-wrap leading-5">
                  <span className="text-xs font-medium text-ink-subtle">{stage.stage}</span>
                  {overdueCount > 0 ? (
                    <span className="text-[10px] px-1.5 py-0.5 rounded border border-danger/35 bg-danger/10 text-danger whitespace-nowrap font-medium">
                      逾期 {overdueCount}
                    </span>
                  ) : atRisk ? (
                    <span className="text-[10px] px-1.5 py-0.5 rounded border border-warning/35 bg-warning/10 text-warning whitespace-nowrap font-medium">
                      本週到期
                    </span>
                  ) : null}
                  {stage.earlierOpenCount > 0 && (
                    <span className="text-[10px] px-1.5 py-0.5 rounded bg-warning/15 text-warning whitespace-nowrap">
                      前期尚餘 {stage.earlierOpenCount} 項
                    </span>
                  )}
                </div>
                {stage.next && (
                  <div className="text-[11px] text-ink-faint leading-4 truncate">Next: {stage.next}</div>
                )}
              </div>

              {/* Col 3: 關聯未完成待辦 */}
              <div className="flex justify-center" onClick={(e) => e.stopPropagation()}>
                {openTasks > 0 ? (
                  <button
                    type="button"
                    title={`查看 ${project.name} 的 ${openTasks} 項未完成待辦`}
                    onClick={() => onOpen(project.id, 'TASKS')}
                    className="inline-flex items-center gap-1 rounded-md border border-accent/30 bg-accent/10 px-2 py-0.5 text-[11px] font-medium text-accent hover:bg-accent/20 transition-colors tabular-nums whitespace-nowrap"
                  >
                    {openTasks} 待辦
                  </button>
                ) : (
                  <span className="text-xs text-ink-faint/60">—</span>
                )}
              </div>

              {/* Col 4: 預計 MP 日 */}
              <div
                className={`text-right font-mono text-xs tabular-nums whitespace-nowrap ${
                  mpOverdue ? 'text-danger font-medium' : 'text-ink-muted'
                }`}
              >
                {targetMp ?? '—'}
              </div>

              {/* Col 5: 進度條 ＋ 快覽抽屜鈕 */}
              <div className="flex items-center justify-end gap-2">
                <div className="w-12 h-1.5 bg-surface rounded-full overflow-hidden shrink-0">
                  <div className={`h-full ${barColor} rounded-full`} style={{ width: `${progress}%` }} />
                </div>
                <span className="text-xs text-ink-muted tabular-nums w-8 text-right">{progress}%</span>
                <button
                  type="button"
                  aria-label={`快覽 ${project.name}`}
                  title="右側抽屜快覽與快改"
                  onClick={(e) => {
                    e.stopPropagation();
                    onQuickPeek(project.id);
                  }}
                  className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-md border transition-colors ${
                    isPeeking
                      ? 'border-accent/50 bg-accent/20 text-accent'
                      : 'border-edge/70 bg-surface/60 text-ink-muted hover:border-accent/40 hover:text-accent'
                  }`}
                >
                  <PanelRightOpen size={13} aria-hidden="true" />
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

interface ProjectGroupListProps {
  projects: Project[];
  programs: Program[];
  openTaskCountByProject: Map<string, number>;
  collapsedProgramIds: Set<string>;
  keyPrefix: string;
  today: string;
  weekEnd: string;
  muted?: boolean;
  quickPeekId: string | null;
  onToggleProgram: (key: string) => void;
  onOpen: (id: string, initialTab?: ProjectDetailTab) => void;
  onQuickPeek: (id: string) => void;
}

function ProjectGroupList({
  projects,
  programs,
  openTaskCountByProject,
  collapsedProgramIds,
  keyPrefix,
  today,
  weekEnd,
  muted = false,
  quickPeekId,
  onToggleProgram,
  onOpen,
  onQuickPeek,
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
            ? 'border-l-warning/80'
            : 'border-l-accent/80';

        return (
          <section key={collapseKey} className={`border border-edge border-l-[3px] ${groupAccent} rounded-xl overflow-hidden bg-panel/50`}>
            <button
              type="button"
              aria-expanded={!collapsed}
              aria-controls={contentId}
              aria-label={summaryLabel}
              onClick={() => onToggleProgram(collapseKey)}
              className="w-full flex items-center gap-3 px-4 py-2.5 text-left bg-surface/55 hover:bg-surface/85 transition-colors"
            >
              {collapsed ? <ChevronRight size={15} className="text-ink-muted shrink-0" aria-hidden="true" /> : <ChevronDown size={15} className="text-ink-muted shrink-0" aria-hidden="true" />}
              <span className="font-semibold text-sm text-ink">{program.name}</span>
              <span className="rounded-full bg-panel/80 border border-edge/60 px-2 py-0.5 text-[11px] text-ink-muted tabular-nums">
                {groupProjects.length} 個機種
              </span>

              <div className="ml-auto flex items-center gap-3 shrink-0">
                <div className="hidden sm:flex items-center gap-1.5">
                  <div className="w-16 h-1.5 bg-panel rounded-full overflow-hidden">
                    <div
                      className={`h-full rounded-full ${muted || summary.progress === 100 ? 'bg-success' : summary.atRisk > 0 ? 'bg-warning' : 'bg-accent'}`}
                      style={{ width: `${summary.progress}%` }}
                    />
                  </div>
                  <span className="text-xs font-mono text-ink-muted tabular-nums w-8 text-right">{summary.progress}%</span>
                </div>
                {!muted && (
                  <span
                    className={`rounded-full border px-2 py-0.5 text-[11px] font-medium ${
                      summary.atRisk > 0
                        ? 'border-warning/35 bg-warning/10 text-warning'
                        : 'border-success/30 bg-success/10 text-success'
                    }`}
                  >
                    {summary.atRisk} 個風險中
                  </span>
                )}
              </div>
            </button>

            {!collapsed && (
              <div id={contentId} className="overflow-x-auto border-t border-edge/60">
                <ProjectGridTable
                  projects={groupProjects}
                  openTaskCountByProject={openTaskCountByProject}
                  today={today}
                  weekEnd={weekEnd}
                  muted={muted}
                  quickPeekId={quickPeekId}
                  onOpen={onOpen}
                  onQuickPeek={onQuickPeek}
                />
              </div>
            )}
          </section>
        );
      })}

      {ungrouped.length > 0 && (
        <section className="border border-edge rounded-xl overflow-hidden bg-panel/50">
          {grouped.length > 0 && (
            <div className="px-4 py-2 bg-surface/55 border-b border-edge/60 text-xs font-semibold text-ink-muted">
              未歸屬主控/Other（{ungrouped.length}）
            </div>
          )}
          <div className="overflow-x-auto">
            <ProjectGridTable
              projects={ungrouped}
              openTaskCountByProject={openTaskCountByProject}
              today={today}
              weekEnd={weekEnd}
              muted={muted}
              quickPeekId={quickPeekId}
              onOpen={onOpen}
              onQuickPeek={onQuickPeek}
            />
          </div>
        </section>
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
  onUpdateProject,
  onAddProgram,
  onRenameProgram,
  onMoveProgram,
  onReorderProgram,
  onDeleteProgram,
}: ProjectListProps) {
  const realProjects = projects.filter((project) => project.id !== DEFAULT_PROJECT_ID);
  const today = localTodayIso();
  const weekEnd = addCalendarDaysIso(startOfWeekIso(today), 6) ?? today;
  const next30Days = addCalendarDaysIso(today, 30) ?? today;

  const [activeTab, setActiveTab] = useState<ProjectTab>('全部');
  const [upcomingMpOnly, setUpcomingMpOnly] = useState(false);
  const [filterProgramId, setFilterProgramId] = useState<string>('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [doneExpandedInAll, setDoneExpandedInAll] = useState(false);
  const [collapsedProgramIds, setCollapsedProgramIds] = useState<Set<string>>(() => new Set());
  const [managingPrograms, setManagingPrograms] = useState(false);
  const [quickPeekProjectId, setQuickPeekProjectId] = useState<string | null>(null);

  const canManagePrograms = !!(onAddProgram || onRenameProgram || onDeleteProgram || onMoveProgram || onReorderProgram);
  const programNameById = new Map(programs.map((pg) => [pg.id, pg.name]));

  // 統計每個專案未完成待辦數
  const openTaskCountByProject = new Map<string, number>();
  let totalOpenProjectTasks = 0;
  for (const t of tasks) {
    if (t.projectId === DEFAULT_PROJECT_ID) continue;
    if (getEffectiveStatus(t) === '已完成') continue;
    openTaskCountByProject.set(t.projectId, (openTaskCountByProject.get(t.projectId) ?? 0) + 1);
    if (realProjects.some((p) => p.id === t.projectId)) {
      totalOpenProjectTasks += 1;
    }
  }

  // 全域 KPI 數字（不受目前頁籤／主控快切影響，永遠代表整體狀態）
  const allActiveProjects = realProjects.filter((p) => !isClosedProject(p));
  const allRiskProjects = realProjects.filter((p) => isProjectAtRisk(p, weekEnd));
  const upcomingMpProjects = allActiveProjects
    .map((p) => ({ project: p, mp: getTargetMpDate(p.milestones) }))
    .filter((item): item is { project: Project; mp: string } => !!item.mp && item.mp >= today && item.mp <= next30Days)
    .sort((a, b) => a.mp.localeCompare(b.mp));

  const upcomingMpIdSet = new Set(upcomingMpProjects.map((item) => item.project.id));

  // 主控快切膠囊清單
  const usedProgramIds = new Set(realProjects.map((p) => p.programId).filter((id): id is string => !!id));
  const filterablePrograms = programs.filter((pg) => usedProgramIds.has(pg.id));
  const hasUngrouped = realProjects.some((p) => !p.programId || !programNameById.has(p.programId));

  const trimmedQuery = searchQuery.trim();
  const programAndSearchFiltered = realProjects.filter((project) => {
    if (upcomingMpOnly && !upcomingMpIdSet.has(project.id)) {
      return false;
    }
    if (filterProgramId !== 'ALL') {
      if (filterProgramId === '__ungrouped__') {
        if (project.programId && programNameById.has(project.programId)) return false;
      } else if (project.programId !== filterProgramId) {
        return false;
      }
    }
    if (!trimmedQuery) return true;
    return projectMatchesQuery(
      project,
      trimmedQuery,
      project.programId ? (programNameById.get(project.programId) ?? '') : ''
    );
  });

  const activeProjects = programAndSearchFiltered.filter((p) => !isClosedProject(p));
  const riskProjects = programAndSearchFiltered.filter((p) => isProjectAtRisk(p, weekEnd));
  const closedProjects = programAndSearchFiltered.filter((p) => isClosedProject(p));

  const tabCounts: Record<ProjectTab, number> = {
    全部: programAndSearchFiltered.length,
    進行中: activeProjects.length,
    有風險: riskProjects.length,
    已完成: closedProjects.length,
  };

  function toggleProgram(key: string) {
    setCollapsedProgramIds((previous) => {
      const next = new Set(previous);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  }

  const visibleGroupKeys: string[] = (() => {
    const keys: string[] = [];
    const collect = (list: Project[], prefix: string) => {
      for (const pg of programs) {
        if (list.some((p) => p.programId === pg.id)) keys.push(`${prefix}:${pg.id}`);
      }
    };
    if (activeTab === '全部') {
      collect(activeProjects, 'active');
      if (doneExpandedInAll || trimmedQuery) collect(closedProjects, 'closed');
    } else if (activeTab === '進行中') {
      collect(activeProjects, 'active');
    } else if (activeTab === '有風險') {
      collect(riskProjects, 'risk');
    } else if (activeTab === '已完成') {
      collect(closedProjects, 'closed');
    }
    return keys;
  })();

  const allGroupsCollapsed =
    visibleGroupKeys.length > 0 && visibleGroupKeys.every((k) => collapsedProgramIds.has(k));

  function handleToggleAllGroups() {
    if (allGroupsCollapsed) {
      setCollapsedProgramIds(new Set());
    } else {
      setCollapsedProgramIds(new Set(visibleGroupKeys));
    }
  }

  const isClosedCollapsedInAll = activeTab === '全部' && !trimmedQuery && !doneExpandedInAll;
  const quickPeekProject = quickPeekProjectId
    ? (realProjects.find((p) => p.id === quickPeekProjectId) ?? null)
    : null;

  return (
    <div className="space-y-4">
      {/* 頂部標題與控制列 */}
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <div className="flex items-baseline gap-2.5">
          <h1 className="text-2xl font-semibold">專案</h1>
          <span className="text-xs text-ink-faint tabular-nums">
            共 {realProjects.length} 案 · {programs.length} 主控
          </span>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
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

          {visibleGroupKeys.length > 1 && (
            <button
              type="button"
              onClick={handleToggleAllGroups}
              title={allGroupsCollapsed ? '全部展開群組' : '全部收合群組'}
              className="flex items-center gap-1 text-xs rounded-lg px-2.5 py-1.5 border border-edge bg-surface text-ink-muted hover:text-ink transition-colors"
            >
              {allGroupsCollapsed ? <ChevronsUpDown size={13} aria-hidden="true" /> : <ChevronsDownUp size={13} aria-hidden="true" />}
              {allGroupsCollapsed ? '展開全部' : '收合全部'}
            </button>
          )}

          {canManagePrograms && (
            <button
              type="button"
              onClick={() => setManagingPrograms((open) => !open)}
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

      {/* 頂部精簡 KPI 狀態條 */}
      {realProjects.length > 0 && (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5">
          <button
            type="button"
            onClick={() => {
              setUpcomingMpOnly(false);
              setActiveTab('進行中');
              setFilterProgramId('ALL');
            }}
            className={`flex items-center justify-between gap-2 rounded-xl border px-3.5 py-2.5 text-left transition-colors ${
              !upcomingMpOnly && activeTab === '進行中'
                ? 'border-info/55 bg-info/10'
                : 'border-edge bg-panel/60 hover:border-info/50'
            }`}
          >
            <div>
              <div className="text-[11px] text-ink-faint">進行中專案</div>
              <div className="text-lg font-semibold text-ink tabular-nums mt-0.5">{allActiveProjects.length}</div>
            </div>
            <FolderKanban size={18} className="text-info/80 shrink-0" aria-hidden="true" />
          </button>

          <button
            type="button"
            onClick={() => {
              setUpcomingMpOnly(false);
              setActiveTab('有風險');
              setFilterProgramId('ALL');
            }}
            className={`flex items-center justify-between gap-2 rounded-xl border px-3.5 py-2.5 text-left transition-colors ${
              !upcomingMpOnly && activeTab === '有風險'
                ? 'border-warning/65 bg-warning/15'
                : allRiskProjects.length > 0
                  ? 'border-warning/40 bg-warning/5 hover:border-warning/70'
                  : 'border-edge bg-panel/60 hover:border-edge'
            }`}
          >
            <div>
              <div className="text-[11px] text-ink-faint">有風險 / 逾期</div>
              <div
                className={`text-lg font-semibold tabular-nums mt-0.5 ${
                  allRiskProjects.length > 0 ? 'text-warning' : 'text-success'
                }`}
              >
                {allRiskProjects.length}
              </div>
            </div>
            <AlertTriangle
              size={18}
              className={allRiskProjects.length > 0 ? 'text-warning shrink-0' : 'text-success/70 shrink-0'}
              aria-hidden="true"
            />
          </button>

          <button
            type="button"
            aria-pressed={upcomingMpOnly}
            onClick={() => {
              const next = !upcomingMpOnly;
              setUpcomingMpOnly(next);
              if (next) {
                setActiveTab('進行中');
                setFilterProgramId('ALL');
              }
            }}
            className={`flex items-center justify-between gap-2 rounded-xl border px-3.5 py-2.5 text-left transition-colors ${
              upcomingMpOnly
                ? 'border-accent/60 bg-accent/12'
                : 'border-edge bg-panel/60 hover:border-accent/45'
            }`}
          >
            <div className="min-w-0">
              <div className="text-[11px] text-ink-faint">30 天內預計 MP</div>
              <div className="flex items-baseline gap-2 mt-0.5">
                <span className="text-lg font-semibold text-ink tabular-nums">{upcomingMpProjects.length}</span>
                {upcomingMpProjects[0] && (
                  <span className="text-[10px] font-mono text-ink-faint truncate">
                    最近 {upcomingMpProjects[0].mp.slice(5)}
                  </span>
                )}
              </div>
            </div>
            <CalendarClock size={18} className="text-accent/80 shrink-0" aria-hidden="true" />
          </button>

          <div className="flex items-center justify-between gap-2 rounded-xl border border-edge/60 bg-surface/35 px-3.5 py-2.5 select-none">
            <div>
              <div className="text-[11px] text-ink-faint">專案未完成待辦</div>
              <div className="text-lg font-semibold text-ink-subtle tabular-nums mt-0.5">{totalOpenProjectTasks}</div>
            </div>
            <CheckSquare size={18} className="text-ink-faint/70 shrink-0" aria-hidden="true" />
          </div>
        </div>
      )}

      {/* 主控/Other 右側抽屜管理面板 */}
      {canManagePrograms && (
        <ListManagerDrawer
          open={managingPrograms}
          onClose={() => setManagingPrograms(false)}
          title="主控/Other 清單管理"
          countSummary={`${programs.length} 組`}
          hint="拖曳可調整群組順序（同步影響專案總表欄序）· 刪除時可選擇改為未歸屬或合併至其他主控"
          itemNoun="主控"
          closeAriaLabel="關閉主控管理"
          emptyMessage="目前尚未建立任何主控/Other 群組。"
          addPlaceholder="新增主控/Other 名稱..."
          duplicateAddMessage="此主控名稱已存在，請直接選用或輸入不同名稱。"
          items={programs.map((program) => {
            const count = realProjects.filter((p) => p.programId === program.id).length;
            const platformTaskCount = tasks.filter((t) => t.projectId === toProgramTaskProjectId(program.id)).length;
            const hasDeps = count > 0 || platformTaskCount > 0;
            return {
              id: program.id,
              name: program.name,
              count,
              countLabel: `${count} 個機種${platformTaskCount > 0 ? ` · ${platformTaskCount} 任務` : ''}`,
              isEmpty: !hasDeps,
              hasDependents: hasDeps,
            };
          })}
          onAdd={onAddProgram ? (name) => { onAddProgram(name); } : undefined}
          onRename={onRenameProgram}
          onMove={onMoveProgram}
          onReorder={onReorderProgram}
          onDelete={onDeleteProgram}
          reassignMode="optional-unassign"
          reassignLabel={() => '機種與任務處理'}
          unassignOptionLabel="設為未歸屬／任務移至雜項"
          emptyDeleteConfirm="確認刪除此空主控？"
          noOtherDeleteWarning={() => '刪除後底下機種改為未歸屬、平台任務移至日常行政/雜項，確認刪除？'}
        />
      )}

      {/* 右側專案快覽抽屜 */}
      <ProjectQuickDrawer
        project={quickPeekProject}
        programs={programs}
        tasks={tasks}
        onClose={() => setQuickPeekProjectId(null)}
        onUpdateProject={onUpdateProject}
        onOpenDetail={onOpen}
      />

      {/* 狀態頁籤 ＋ 主控快切膠囊 */}
      {realProjects.length > 0 && (
        <div className="flex items-center justify-between gap-3 flex-wrap border-b border-edge pb-3">
          <div className="flex flex-wrap gap-1.5" role="tablist" aria-label="專案篩選">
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
                      ? 'bg-accent/20 text-accent font-medium'
                      : 'text-ink-muted hover:bg-surface hover:text-ink'
                  } focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-canvas`}
                >
                  {tab}
                  <span className="ml-1.5 text-xs text-ink-faint tabular-nums">{tabCounts[tab]}</span>
                </button>
              );
            })}
          </div>

          {filterablePrograms.length > 0 && (
            <div className="flex items-center gap-1.5 flex-wrap" role="group" aria-label="依主控快速切換專案">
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
              </button>
              {filterablePrograms.map((pg) => {
                const active = filterProgramId === pg.id;
                const cnt = realProjects.filter((p) => p.programId === pg.id).length;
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
              {hasUngrouped && (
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
                </button>
              )}
            </div>
          )}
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
                  openTaskCountByProject={openTaskCountByProject}
                  collapsedProgramIds={collapsedProgramIds}
                  keyPrefix="active"
                  today={today}
                  weekEnd={weekEnd}
                  quickPeekId={quickPeekProjectId}
                  onToggleProgram={toggleProgram}
                  onOpen={onOpen}
                  onQuickPeek={(id) => setQuickPeekProjectId((curr) => (curr === id ? null : id))}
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
                      openTaskCountByProject={openTaskCountByProject}
                      collapsedProgramIds={collapsedProgramIds}
                      keyPrefix="closed"
                      today={today}
                      weekEnd={weekEnd}
                      muted
                      quickPeekId={quickPeekProjectId}
                      onToggleProgram={toggleProgram}
                      onOpen={onOpen}
                      onQuickPeek={(id) => setQuickPeekProjectId((curr) => (curr === id ? null : id))}
                    />
                  )}
                </section>
              )}
            </>
          )}

          {activeTab === '進行中' &&
            (activeProjects.length === 0 ? (
              <p className="text-sm text-ink-faint">目前沒有進行中的專案。</p>
            ) : (
              <ProjectGroupList
                projects={activeProjects}
                programs={programs}
                openTaskCountByProject={openTaskCountByProject}
                collapsedProgramIds={collapsedProgramIds}
                keyPrefix="active"
                today={today}
                weekEnd={weekEnd}
                quickPeekId={quickPeekProjectId}
                onToggleProgram={toggleProgram}
                onOpen={onOpen}
                onQuickPeek={(id) => setQuickPeekProjectId((curr) => (curr === id ? null : id))}
              />
            ))}

          {activeTab === '有風險' &&
            (riskProjects.length === 0 ? (
              <p className="text-sm text-ink-faint">目前沒有有風險的專案。</p>
            ) : (
              <ProjectGroupList
                projects={riskProjects}
                programs={programs}
                openTaskCountByProject={openTaskCountByProject}
                collapsedProgramIds={collapsedProgramIds}
                keyPrefix="risk"
                today={today}
                weekEnd={weekEnd}
                quickPeekId={quickPeekProjectId}
                onToggleProgram={toggleProgram}
                onOpen={onOpen}
                onQuickPeek={(id) => setQuickPeekProjectId((curr) => (curr === id ? null : id))}
              />
            ))}

          {activeTab === '已完成' &&
            (closedProjects.length === 0 ? (
              <p className="text-sm text-ink-faint">目前沒有已完成的專案。</p>
            ) : (
              <ProjectGroupList
                projects={closedProjects}
                programs={programs}
                openTaskCountByProject={openTaskCountByProject}
                collapsedProgramIds={collapsedProgramIds}
                keyPrefix="closed"
                today={today}
                weekEnd={weekEnd}
                muted
                quickPeekId={quickPeekProjectId}
                onToggleProgram={toggleProgram}
                onOpen={onOpen}
                onQuickPeek={(id) => setQuickPeekProjectId((curr) => (curr === id ? null : id))}
              />
            ))}
        </div>
      )}
    </div>
  );
}
