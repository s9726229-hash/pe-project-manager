import { ChevronDown, ChevronRight, FolderCog, Plus, Trash2 } from 'lucide-react';
import { useState } from 'react';
import type { Program, Project } from '../../types';
import {
  computeProgressPercent,
  getEffectiveStageSummary,
  getTargetMpDate,
  isProjectAtRisk,
} from '../../services/milestoneUtils';
import { addCalendarDaysIso, localTodayIso, startOfWeekIso } from '../../services/dateUtils';
import { DEFAULT_PROJECT_ID } from '../../hooks/useProjects';

interface ProjectListProps {
  projects: Project[];
  programs: Program[];
  onOpen: (id: string) => void;
  onNewProject: () => void;
  onDelete: (id: string) => void;
  onAddProgram?: (name: string) => string;
  onRenameProgram?: (id: string, name: string) => void;
  onDeleteProgram?: (id: string) => void;
}

const DEFAULT_COL_WIDTHS = ['17%', '17%', '9%', '11%', '7%', '21%', '14%', '4%'];
const COL_WIDTHS_STORAGE_KEY = 'pe-pm:projectListColWidths:v3';
const STATUS_COLOR: Record<string, string> = {
  '進行中': 'text-info bg-info/10',
  '暫停': 'text-warning bg-warning/10',
  '取消': 'text-ink-faint bg-surface/60',
  '已完成': 'text-success bg-success/10',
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

function currentStageInfo(project: Project): { stage: string; next?: string; earlierOpenCount: number } {
  const { stage, next, earlierOpenCount } = getEffectiveStageSummary(project.milestones);
  if (!stage) return { stage: '—', earlierOpenCount: 0 };
  return { stage: stage.name, next, earlierOpenCount };
}

function getGroupSummary(projects: Project[], weekEnd: string) {
  const progress = Math.round(projects.reduce((total, project) => total + computeProgressPercent(project.milestones), 0) / projects.length);
  const atRisk = projects.filter((project) => isProjectAtRisk(project, weekEnd)).length;
  return { progress, atRisk };
}

interface ProjectTableProps {
  projects: Project[];
  colWidths: string[];
  onResizeCol: (index: number, px: number) => void;
  onOpen: (id: string) => void;
  onDelete: (id: string) => void;
}

function ProjectTable({ projects, colWidths, onResizeCol, onOpen, onDelete }: ProjectTableProps) {
  const [confirmId, setConfirmId] = useState<string | null>(null);
  const headers = ['機種', 'PCB板號', '產品等級', '備註', '狀態', '目前階段', '進度%'];

  function handleDelete(event: React.MouseEvent, id: string) {
    event.stopPropagation();
    if (confirmId === id) {
      onDelete(id);
      setConfirmId(null);
    } else {
      setConfirmId(id);
    }
  }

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
          <th />
        </tr>
      </thead>
      <tbody>
        {projects.map((project) => {
          const progress = computeProgressPercent(project.milestones);
          const stage = currentStageInfo(project);
          const targetMp = getTargetMpDate(project.milestones);
          const confirming = confirmId === project.id;
          return (
            <tr key={project.id} className="border-t border-edge hover:bg-panel/60 cursor-pointer group" onClick={() => { if (!confirming) onOpen(project.id); }} onMouseLeave={() => { if (confirmId === project.id) setConfirmId(null); }}>
              <td className="px-4 py-3 font-medium break-words">{project.name}</td>
              <td className="px-4 py-3 text-ink-muted text-xs font-mono whitespace-normal break-all">{project.productLine || '—'}</td>
              <td className="px-4 py-3 text-ink-muted whitespace-nowrap">{project.grade || '—'}</td>
              <td className="px-4 py-3 text-ink-muted break-words">{project.notes || '—'}</td>
              <td className="px-4 py-3 whitespace-nowrap"><span className={`text-xs px-2 py-0.5 rounded ${STATUS_COLOR[project.status] ?? 'text-ink-subtle bg-surface/60'}`}>{project.status}</span></td>
              <td className="px-4 py-3 text-ink-muted" title={stage.next ? `${stage.stage} — ${stage.next}` : stage.stage}>
                <div className="leading-5 break-words flex items-center gap-1.5 flex-wrap">
                  <span>{stage.stage}</span>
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
                  <div className="flex items-center justify-end gap-1.5">
                    <span className="text-xs text-ink-muted tabular-nums w-8 text-right">{progress}%</span>
                    <div className="w-12 h-1.5 bg-surface rounded-full overflow-hidden shrink-0"><div className="h-full bg-info rounded-full" style={{ width: `${progress}%` }} /></div>
                  </div>
                  {targetMp && <span className="text-[10px] font-mono text-ink-faint">MP {targetMp}</span>}
                </div>
              </td>
              <td className="px-2 py-3 text-right">
                <button onClick={(event) => handleDelete(event, project.id)} className={confirming ? 'text-xs text-danger hover:text-danger whitespace-nowrap px-1' : 'opacity-0 group-hover:opacity-100 focus:opacity-100 text-ink-faint hover:text-danger transition-opacity'} aria-label={confirming ? `Confirm delete ${project.name}` : `Delete ${project.name}`}>
                  {confirming ? '確認刪除' : <Trash2 size={14} />}
                </button>
              </td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

export default function ProjectList({
  projects,
  programs,
  onOpen,
  onNewProject,
  onDelete,
  onAddProgram,
  onRenameProgram,
  onDeleteProgram,
}: ProjectListProps) {
  const realProjects = projects.filter((project) => project.id !== DEFAULT_PROJECT_ID);
  const today = localTodayIso();
  const weekEnd = addCalendarDaysIso(startOfWeekIso(today), 6) ?? today;
  const programIds = new Set(programs.map((program) => program.id));
  const grouped = programs.map((program) => ({ program, projects: realProjects.filter((project) => project.programId === program.id) })).filter((group) => group.projects.length > 0);
  const ungrouped = realProjects.filter((project) => !project.programId || !programIds.has(project.programId));
  const [colWidths, setColWidths] = useState<string[]>(loadColWidths);
  const [collapsedProgramIds, setCollapsedProgramIds] = useState<Set<string>>(() => new Set());
  const [managingPrograms, setManagingPrograms] = useState(false);
  const [newProgramName, setNewProgramName] = useState('');
  const [confirmDeleteProgramId, setConfirmDeleteProgramId] = useState<string | null>(null);
  const customized = colWidths.some((width, index) => width !== DEFAULT_COL_WIDTHS[index]);
  const canManagePrograms = !!(onAddProgram || onRenameProgram || onDeleteProgram);

  function handleAddProgramSubmit() {
    if (!onAddProgram || !newProgramName.trim()) return;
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

  function toggleProgram(id: string) {
    setCollapsedProgramIds((previous) => {
      const next = new Set(previous);
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });
  }

  return (
    <div>
      <div className="flex items-center justify-between mb-4">
        <h1 className="text-2xl font-semibold">專案</h1>
        <div className="flex items-center gap-3">
          {customized && <button onClick={() => { try { localStorage.removeItem(COL_WIDTHS_STORAGE_KEY); } catch { /* ignore */ } setColWidths(DEFAULT_COL_WIDTHS); }} className="text-xs text-ink-faint hover:text-ink-subtle transition-colors">重設欄寬</button>}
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
          <button onClick={onNewProject} className="flex items-center gap-1 text-sm bg-accent text-canvas hover:bg-accent/80 rounded-lg px-3 py-1.5"><Plus size={16} /> 新增專案</button>
        </div>
      </div>

      {managingPrograms && canManagePrograms && (
        <section className="mb-5 p-4 rounded-xl border border-edge bg-panel/60 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-ink-subtle">主控/Other 清單管理</h2>
            <span className="text-xs text-ink-faint">刪除群組不會刪除專案，底下機種會自動改為未歸屬。</span>
          </div>
          {programs.length === 0 ? (
            <p className="text-xs text-ink-faint">目前尚未建立任何主控/Other 群組。</p>
          ) : (
            <div className="space-y-2">
              {programs.map((program) => {
                const count = realProjects.filter((p) => p.programId === program.id).length;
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
                    <span className="text-xs text-ink-faint shrink-0">{count} 個機種</span>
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
            <div className="flex items-center gap-2 pt-1">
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
                disabled={!newProgramName.trim()}
                className="text-xs px-3 py-1.5 rounded-lg bg-accent/20 border border-accent/40 text-accent hover:bg-accent/30 disabled:opacity-40"
              >
                新增
              </button>
            </div>
          )}
        </section>
      )}
      {realProjects.length === 0 && <p className="text-ink-faint text-sm">尚無專案，請新增專案。</p>}
      <div className="space-y-6">
        {grouped.map(({ program, projects: groupProjects }) => {
          const collapsed = collapsedProgramIds.has(program.id);
          const summary = getGroupSummary(groupProjects, weekEnd);
          const contentId = `program-${program.id}`;
          const summaryLabel = `${program.name} 群組，${groupProjects.length} 個機種，進度 ${summary.progress}%，${summary.atRisk} 個風險中`;
          return (
            <section key={program.id} className="border border-edge rounded-xl overflow-hidden">
              <button type="button" aria-expanded={!collapsed} aria-controls={contentId} aria-label={summaryLabel} onClick={() => toggleProgram(program.id)} className="w-full flex items-center gap-3 px-4 py-3 text-left bg-panel/60 hover:bg-panel transition-colors">
                {collapsed ? <ChevronRight size={16} aria-hidden="true" /> : <ChevronDown size={16} aria-hidden="true" />}
                <span className="font-semibold text-ink">{program.name}</span>
                <span className="text-xs text-ink-faint">{groupProjects.length} 個機種</span>
                <span className="ml-auto text-xs text-ink-muted tabular-nums">{summary.progress}%</span>
                <span className={`text-xs ${summary.atRisk > 0 ? 'text-warning' : 'text-success'}`}>{summary.atRisk} 個風險中</span>
              </button>
              {!collapsed && <div id={contentId} className="overflow-x-auto"><ProjectTable projects={groupProjects} colWidths={colWidths} onResizeCol={resizeCol} onOpen={onOpen} onDelete={onDelete} /></div>}
            </section>
          );
        })}
        {ungrouped.length > 0 && (
          <div>
            {grouped.length > 0 && <h2 className="text-sm font-semibold text-ink-faint mb-2">未歸屬主控/Other</h2>}
            <div className="border border-edge rounded-xl overflow-x-auto"><ProjectTable projects={ungrouped} colWidths={colWidths} onResizeCol={resizeCol} onOpen={onOpen} onDelete={onDelete} /></div>
          </div>
        )}
      </div>
    </div>
  );
}
