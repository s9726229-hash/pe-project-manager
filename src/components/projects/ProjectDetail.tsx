import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  CalendarDays,
  FolderKanban,
  Pencil,
  Trash2,
  X,
} from 'lucide-react';
import type {
  Note,
  Program,
  Project,
  ProjectStatus,
  SpecFieldDef,
  SpecSheet,
  Task,
  TaskHorizon,
  TaskWaitingOn,
} from '../../types';
import { DEFAULT_PROJECT_ID } from '../../hooks/useProjects';
import { rescheduleFromStart } from '../../services/scheduling';
import { isValidIsoDate, localTodayIso } from '../../services/dateUtils';
import {
  computeProgressPercent,
  flattenLeaves,
  getEffectiveStageSummary,
  getTargetMpDate,
  isMilestoneDone,
} from '../../services/milestoneUtils';
import { formatProjectFullLabel } from '../../services/projectUtils';
import { getEffectiveStatus } from '../../services/taskUtils';
import ScheduleTab from './ScheduleTab';
import NotesTab from '../notes/NotesTab';
import ProjectTaskList from './ProjectTaskList';
import SpecTab from './SpecTab';

const STATUS_OPTIONS: ProjectStatus[] = ['進行中', '暫停', '已完成', '取消'];

const STATUS_DOT: Record<ProjectStatus, string> = {
  進行中: 'bg-info',
  暫停: 'bg-warning',
  已完成: 'bg-success',
  取消: 'bg-ink-faint',
};

const STATUS_STYLE: Record<ProjectStatus, string> = {
  進行中: 'text-info bg-info/10 border-info/35',
  暫停: 'text-warning bg-warning/10 border-warning/35',
  取消: 'text-ink-faint bg-surface border-edge',
  已完成: 'text-success bg-success/10 border-success/35',
};

const STATUS_BUTTON_ACTIVE: Record<ProjectStatus, string> = {
  進行中: 'bg-info/15 border-info/45 text-info font-medium',
  暫停: 'bg-warning/15 border-warning/45 text-warning font-medium',
  已完成: 'bg-success/15 border-success/45 text-success font-medium',
  取消: 'bg-surface border-edge text-ink-muted font-medium',
};

interface ProjectDetailProps {
  project: Project;
  allProjects?: Project[];
  programs: Program[];
  onAddProgram: (name: string) => string;
  onSelectProject?: (id: string) => void;
  onBack: () => void;
  onDelete: (id: string) => void;
  onUpdateProject: (id: string, patch: Partial<Project>) => void;
  onUpdateMilestones: (projectId: string, milestones: Project['milestones']) => void;
  tasks: Task[];
  onAddTask?: (input: {
    title: string;
    projectId: string;
    dueDate?: string;
    urgent?: boolean;
    waitingOn?: TaskWaitingOn;
    horizon?: TaskHorizon;
  }) => void;
  onChangeTask: (task: Task) => void;
  onPostponeTask: (id: string, newDate: string) => void;
  onAddSubTask: (parentId: string, title: string, dueDate?: string) => void;
  onDeleteTask: (id: string) => void;
  notes: Note[];
  onSaveNote: (projectId: string, content: string) => void;
  specFields: SpecFieldDef[];
  specSheets?: SpecSheet[];
  linkedSampleCount?: number;
  initialTab?: ProjectDetailTab;
}

export type ProjectDetailTab = 'SCHEDULE' | 'TASKS' | 'NOTES' | 'SPEC';

const TABS: { id: ProjectDetailTab; label: string }[] = [
  { id: 'SCHEDULE', label: '排程進度' },
  { id: 'TASKS', label: '任務' },
  { id: 'NOTES', label: '備忘事項' },
  { id: 'SPEC', label: '規格' },
];

const NEW_PROGRAM_VALUE = '__new__';

function hasNoteContent(html: string | undefined): boolean {
  if (!html) return false;
  return html.replace(/<[^>]+>/g, '').trim().length > 0 || /<img\b/i.test(html);
}

function countFilledSpecs(specFields: SpecFieldDef[], values: Record<string, string | string[]> | undefined): number {
  if (!values) return 0;
  return specFields.filter((f) => {
    const v = values[f.id];
    if (Array.isArray(v)) return v.some((item) => item.trim().length > 0);
    return typeof v === 'string' && v.trim().length > 0;
  }).length;
}

export default function ProjectDetail({
  project,
  allProjects,
  programs,
  onAddProgram,
  onSelectProject,
  onBack,
  onDelete,
  onUpdateProject,
  onUpdateMilestones,
  tasks,
  onAddTask,
  onChangeTask,
  onPostponeTask,
  onAddSubTask,
  onDeleteTask,
  notes,
  onSaveNote,
  specFields,
  specSheets,
  linkedSampleCount = 0,
  initialTab,
}: ProjectDetailProps) {
  const [tab, setTab] = useState<ProjectDetailTab>(initialTab ?? 'SCHEDULE');
  const [editDrawerOpen, setEditDrawerOpen] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [creatingProgram, setCreatingProgram] = useState(false);
  const [newProgramName, setNewProgramName] = useState('');
  const [pendingRescheduleDate, setPendingRescheduleDate] = useState<string | null>(null);

  useEffect(() => {
    if (initialTab) setTab(initialTab);
  }, [initialTab, project.id]);

  useEffect(() => {
    setConfirmDelete(false);
    setPendingRescheduleDate(null);
    setCreatingProgram(false);
    setNewProgramName('');
  }, [project.id]);

  useEffect(() => {
    if (!editDrawerOpen) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') setEditDrawerOpen(false);
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [editDrawerOpen]);

  const projectNote = notes.find((n) => n.projectId === project.id);
  const today = localTodayIso();
  const isClosed = project.status === '已完成' || project.status === '取消';
  const progress = computeProgressPercent(project.milestones);
  const targetMp = getTargetMpDate(project.milestones);
  const mpOverdue = !isClosed && !!targetMp && targetMp < today;
  const overdueMilestoneCount = isClosed
    ? 0
    : flattenLeaves(project.milestones).filter((m) => !isMilestoneDone(m) && !!m.plannedDate && m.plannedDate < today).length;
  const allProjectTaskCount = tasks.filter((t) => t.projectId === project.id).length;
  const milestoneLeafCount = flattenLeaves(project.milestones).length;
  const openTaskCount = tasks.filter(
    (t) => t.projectId === project.id && getEffectiveStatus(t) !== '已完成'
  ).length;
  const filledSpecCount = countFilledSpecs(specFields, project.specValues);
  const noteHasText = hasNoteContent(projectNote?.content);
  const currentProgram = project.programId ? programs.find((p) => p.id === project.programId) : undefined;
  const stageSummary = getEffectiveStageSummary(project.milestones);
  const switchableProjects = (allProjects ?? []).filter((p) => p.id !== DEFAULT_PROJECT_ID);
  const statusLabel: ProjectStatus = project.status || '進行中';

  const hasMetadata = Boolean(
    project.productLine.trim() ||
    project.owner.trim() ||
    project.startDate ||
    stageSummary.stage?.name ||
    project.notes.trim()
  );

  function field(patch: Partial<Project>) {
    onUpdateProject(project.id, patch);
  }

  function handleStartDateChange(nextDate: string) {
    if (!isValidIsoDate(nextDate) || nextDate === project.startDate) return;
    field({ startDate: nextDate });
    if (project.milestones.length > 0) {
      setPendingRescheduleDate(nextDate);
    }
  }

  function handleConfirmReschedule() {
    if (!pendingRescheduleDate) return;
    onUpdateMilestones(project.id, rescheduleFromStart(project.milestones, pendingRescheduleDate));
    setPendingRescheduleDate(null);
  }

  function handleCancelNewProgram() {
    setCreatingProgram(false);
    setNewProgramName('');
  }

  function handleProgramChange(value: string) {
    if (value === NEW_PROGRAM_VALUE) {
      setCreatingProgram(true);
    } else {
      field({ programId: value || undefined });
    }
  }

  function handleConfirmNewProgram() {
    if (!newProgramName.trim()) return;
    const id = onAddProgram(newProgramName.trim());
    field({ programId: id });
    setCreatingProgram(false);
    setNewProgramName('');
  }

  function renderTabBadge(tabId: ProjectDetailTab) {
    if (tabId === 'SCHEDULE' && project.milestones.length > 0) {
      return <span className="ml-1.5 text-xs text-ink-faint tabular-nums">{progress}%</span>;
    }
    if (tabId === 'TASKS' && openTaskCount > 0) {
      return <span className="ml-1.5 text-xs text-ink-faint tabular-nums">{openTaskCount}</span>;
    }
    if (tabId === 'NOTES' && noteHasText) {
      return <span className="ml-1.5 inline-block h-1.5 w-1.5 rounded-full bg-accent align-middle" aria-label="已有備忘" />;
    }
    if (tabId === 'SPEC' && specFields.length > 0) {
      return <span className="ml-1.5 text-xs text-ink-faint tabular-nums">{filledSpecCount}/{specFields.length}</span>;
    }
    return null;
  }

  return (
    <div>
      {/* 頂部精簡導覽列 */}
      <div className="flex items-center justify-between gap-3 flex-wrap mb-3">
        <div className="flex items-center gap-2 flex-wrap min-w-0">
          <button
            type="button"
            onClick={onBack}
            className="inline-flex items-center gap-1 rounded-lg border border-edge bg-surface/60 px-2.5 py-1 text-xs font-medium text-ink-muted hover:text-ink transition-colors"
          >
            <ArrowLeft size={14} aria-hidden="true" /> 返回列表
          </button>

          {onSelectProject && switchableProjects.length > 1 && (
            <div className="flex items-center gap-1.5 text-xs text-ink-faint">
              <span>/</span>
              <select
                aria-label="快速切換專案"
                value={project.id}
                onChange={(e) => onSelectProject(e.target.value)}
                className="max-w-[20rem] rounded-lg border border-edge bg-surface px-2.5 py-1 text-xs text-ink-subtle outline-none focus:border-accent cursor-pointer hover:text-ink"
              >
                {switchableProjects.map((p) => (
                  <option key={p.id} value={p.id} className="bg-panel text-ink">
                    {formatProjectFullLabel(p, programs)}
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>

        <button
          type="button"
          onClick={() => setEditDrawerOpen(true)}
          className="inline-flex items-center gap-1.5 rounded-lg border border-edge bg-surface/70 px-2.5 py-1 text-xs font-medium text-ink-subtle hover:border-accent/50 hover:text-accent transition-colors"
        >
          <Pencil size={12} aria-hidden="true" /> 編輯資料
        </button>
      </div>

      {/* 精簡 2 行專案標頭卡 */}
      <header className="rounded-xl border border-edge bg-panel/60 px-4 py-3 mb-4 space-y-2">
        {/* 第 1 行：機種標題＋關鍵標籤＋進度摘要＋狀態快切 */}
        <div className="flex items-center justify-between gap-3 flex-wrap">
          <div className="flex items-center gap-2 min-w-0 flex-wrap">
            <span
              title={statusLabel}
              className={`h-2.5 w-2.5 rounded-full shrink-0 ${STATUS_DOT[statusLabel] ?? 'bg-info'}`}
            />
            <h1 className="text-lg font-semibold text-ink leading-snug break-words">
              {project.name || '未命名專案'}
            </h1>
            {currentProgram && (
              <span className="rounded-md bg-accent/12 border border-accent/30 px-2 py-0.5 text-[11px] font-medium text-accent shrink-0">
                {currentProgram.name}
              </span>
            )}
            {project.grade.trim() && (
              <span className="rounded-md bg-surface border border-edge/80 px-2 py-0.5 text-[11px] font-medium text-ink-subtle shrink-0">
                {project.grade.trim()}
              </span>
            )}
          </div>

          <div className="flex items-center gap-3 shrink-0 flex-wrap">
            {project.milestones.length > 0 && (
              <div
                className="flex items-center gap-2 text-xs text-ink-faint"
                title="進度依葉項目完成數計算（已排除不適用 N/A），工期以日曆天順推"
              >
                <div className="w-16 h-1.5 bg-surface rounded-full overflow-hidden">
                  <div
                    className={`h-full rounded-full ${isClosed || progress === 100 ? 'bg-success' : overdueMilestoneCount > 0 ? 'bg-warning' : 'bg-info'}`}
                    style={{ width: `${progress > 0 ? Math.max(progress, 6) : 0}%` }}
                  />
                </div>
                <span className="font-mono tabular-nums text-ink-subtle font-medium">{progress}%</span>
                {targetMp && (
                  <span className={`font-mono ${mpOverdue ? 'text-danger font-medium' : 'text-ink-faint'}`}>
                    MP {targetMp}
                  </span>
                )}
                {overdueMilestoneCount > 0 && (
                  <span className="px-1.5 py-0.5 rounded border border-danger/35 bg-danger/10 text-danger text-[11px] font-medium">
                    逾期 {overdueMilestoneCount} 項
                  </span>
                )}
              </div>
            )}

            <select
              aria-label="專案狀態"
              value={statusLabel}
              onChange={(e) => field({ status: e.target.value as ProjectStatus })}
              className={`h-7 text-xs px-2.5 rounded-lg border outline-none cursor-pointer shrink-0 font-medium ${STATUS_STYLE[statusLabel] ?? 'bg-surface text-ink-muted border-edge'}`}
            >
              {STATUS_OPTIONS.map((status) => (
                <option key={status} value={status} className="bg-panel text-ink">
                  {status}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* 第 2 行：唯讀精簡資訊條 */}
        <div className="flex items-center gap-x-3 gap-y-1 flex-wrap text-xs text-ink-muted pl-4">
          {hasMetadata ? (
            <>
              {project.productLine.trim() && (
                <span className="inline-flex items-center gap-1">
                  <span className="text-ink-faint">PCB</span>
                  <span className="font-mono text-ink-subtle">{project.productLine.trim()}</span>
                </span>
              )}
              {stageSummary.stage?.name && (
                <span className="inline-flex items-center gap-1">
                  <span className="text-ink-faint">階段</span>
                  <span className="font-medium text-ink-subtle">{stageSummary.stage.name}</span>
                </span>
              )}
              {project.owner.trim() && (
                <span className="inline-flex items-center gap-1">
                  <span className="text-ink-faint">窗口</span>
                  <span className="text-ink-subtle">{project.owner.trim()}</span>
                </span>
              )}
              {project.startDate && (
                <span className="inline-flex items-center gap-1">
                  <span className="text-ink-faint">啟動</span>
                  <span className="font-mono text-ink-subtle">{project.startDate}</span>
                </span>
              )}
              {project.notes.trim() && (
                <span className="text-ink-faint truncate max-w-[32rem]" title={project.notes.trim()}>
                  · {project.notes.trim()}
                </span>
              )}
            </>
          ) : (
            <button
              type="button"
              onClick={() => setEditDrawerOpen(true)}
              className="text-ink-faint hover:text-accent transition-colors"
            >
              點擊右上「編輯資料」補充 PCB 板號、窗口或備註...
            </button>
          )}
        </div>

        {/* 啟動日變更但尚未決定是否重算時的提示條（抽屜關閉時仍可見） */}
        {pendingRescheduleDate && !editDrawerOpen && (
          <div className="flex items-center justify-between gap-3 flex-wrap bg-warning/10 border border-warning/30 rounded-lg px-3 py-2 text-xs">
            <span className="text-ink-subtle">
              啟動日已更新為 <span className="font-mono text-ink">{pendingRescheduleDate}</span>，要依新啟動日順推全部里程碑排程嗎？
            </span>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={handleConfirmReschedule}
                className="px-2.5 py-1 rounded-md bg-accent text-canvas hover:bg-accent/85 font-medium"
              >
                重算排程
              </button>
              <button
                type="button"
                onClick={() => setPendingRescheduleDate(null)}
                className="px-2.5 py-1 rounded-md bg-surface border border-edge text-ink-muted hover:text-ink"
              >
                保留原日期
              </button>
            </div>
          </div>
        )}
      </header>

      {/* 分頁列 */}
      <div className="flex flex-wrap gap-1.5 border-b border-edge pb-3 mb-4" role="tablist" aria-label="專案分頁">
        {TABS.map((t) => {
          const active = tab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setTab(t.id)}
              className={`rounded-lg px-3 py-1.5 text-sm transition-colors ${
                active
                  ? 'bg-accent/20 text-accent font-medium'
                  : 'text-ink-muted hover:bg-surface hover:text-ink'
              }`}
            >
              <span>{t.label}</span>
              {renderTabBadge(t.id)}
            </button>
          );
        })}
      </div>

      {/* 分頁主體（統一滿寬） */}
      <div role="tabpanel">
        {tab === 'SCHEDULE' && (
          <ScheduleTab
            milestones={project.milestones}
            projectStartDate={project.startDate}
            onChange={(milestones) => onUpdateMilestones(project.id, milestones)}
          />
        )}
        {tab === 'TASKS' && (
          <ProjectTaskList
            tasks={tasks}
            projectId={project.id}
            programId={project.programId}
            programName={currentProgram?.name}
            projects={allProjects ?? [project]}
            programs={programs}
            onAddTask={onAddTask}
            onChange={onChangeTask}
            onPostpone={onPostponeTask}
            onAddSubTask={onAddSubTask}
            onDelete={onDeleteTask}
          />
        )}
        {tab === 'NOTES' && (
          <NotesTab
            key={project.id}
            note={projectNote}
            onSave={(content) => onSaveNote(project.id, content)}
          />
        )}
        {tab === 'SPEC' && (
          <SpecTab
            specFields={specFields}
            specSheets={specSheets}
            values={project.specValues ?? {}}
            onChange={(specValues) => field({ specValues })}
          />
        )}
      </div>

      {/* 右側滿高「編輯專案資料」抽屜（對齊全站抽屜設計語言） */}
      {editDrawerOpen && (
        <div className="fixed inset-0 z-50 flex justify-end" role="dialog" aria-modal="true" aria-label="編輯專案資料">
          <div className="fixed inset-0 bg-black/35" onClick={() => setEditDrawerOpen(false)} aria-hidden="true" />

          <aside className="relative z-10 flex h-full w-full max-w-[30rem] flex-col border-l border-edge bg-panel shadow-2xl">
            <div className="flex items-center justify-between gap-2 border-b border-edge px-4 py-3">
              <div className="flex items-center gap-2 min-w-0">
                <FolderKanban size={16} className="text-accent shrink-0" aria-hidden="true" />
                <h2 className="text-sm font-semibold text-ink truncate">編輯專案資料</h2>
              </div>
              <button
                type="button"
                aria-label="關閉編輯抽屜"
                onClick={() => setEditDrawerOpen(false)}
                className="p-1 rounded text-ink-faint hover:text-ink transition-colors"
              >
                <X size={16} />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto px-4 py-4 space-y-4">
              {/* 機種名稱 */}
              <div className="space-y-1">
                <label className="text-[11px] font-medium text-ink-faint block">機種名稱</label>
                <input
                  aria-label="機種名稱"
                  value={project.name}
                  onChange={(e) => field({ name: e.target.value })}
                  placeholder="輸入機種名稱"
                  className="w-full h-9 bg-surface border border-edge rounded-lg px-2.5 text-sm font-medium text-ink outline-none focus:border-accent"
                />
              </div>

              {/* 專案狀態 */}
              <div className="space-y-1">
                <label className="text-[11px] font-medium text-ink-faint block">專案狀態</label>
                <div className="grid grid-cols-4 gap-1.5">
                  {STATUS_OPTIONS.map((st) => {
                    const active = statusLabel === st;
                    return (
                      <button
                        key={st}
                        type="button"
                        aria-pressed={active}
                        onClick={() => field({ status: st })}
                        className={`h-8 rounded-lg border text-xs transition-colors ${
                          active
                            ? STATUS_BUTTON_ACTIVE[st]
                            : 'border-edge bg-surface/50 text-ink-muted hover:text-ink'
                        }`}
                      >
                        {st}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* 主控/Other ＋ PCB 板號 */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="text-[11px] font-medium text-ink-faint block">主控/Other</label>
                  <select
                    aria-label="主控/Other"
                    value={project.programId ?? ''}
                    onChange={(e) => handleProgramChange(e.target.value)}
                    className="w-full h-8 bg-surface border border-edge rounded-lg px-2 text-xs text-ink outline-none cursor-pointer focus:border-accent"
                  >
                    <option value="" className="bg-panel text-ink">未歸屬</option>
                    {programs.map((p) => (
                      <option key={p.id} value={p.id} className="bg-panel text-ink">{p.name}</option>
                    ))}
                    <option value={NEW_PROGRAM_VALUE} className="bg-panel text-accent">＋ 新增主控...</option>
                  </select>
                </div>

                <div className="space-y-1">
                  <label className="text-[11px] font-medium text-ink-faint block">PCB板號</label>
                  <input
                    aria-label="PCB板號"
                    value={project.productLine}
                    onChange={(e) => field({ productLine: e.target.value })}
                    placeholder="例：Q3010284EAE8E11F"
                    className="w-full h-8 bg-surface border border-edge rounded-lg px-2.5 font-mono text-xs text-ink outline-none focus:border-accent"
                  />
                </div>
              </div>

              {creatingProgram && (
                <div className="flex items-center gap-1.5 rounded-lg border border-accent/40 bg-accent/5 p-2">
                  <input
                    autoFocus
                    className="flex-1 h-7 bg-surface rounded-md px-2 text-xs outline-none border border-accent"
                    placeholder="輸入新主控/Other名稱"
                    value={newProgramName}
                    onChange={(e) => setNewProgramName(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') handleConfirmNewProgram();
                      if (e.key === 'Escape') handleCancelNewProgram();
                    }}
                  />
                  <button
                    type="button"
                    onClick={handleConfirmNewProgram}
                    className="h-7 px-2.5 rounded-md bg-accent text-canvas text-xs font-medium hover:bg-accent/85"
                  >
                    建立
                  </button>
                  <button
                    type="button"
                    onClick={handleCancelNewProgram}
                    className="h-7 px-2 text-xs text-ink-faint hover:text-ink"
                  >
                    取消
                  </button>
                </div>
              )}

              {/* 產品等級 ＋ 負責窗口 */}
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="text-[11px] font-medium text-ink-faint block">產品等級</label>
                  <input
                    aria-label="產品等級"
                    value={project.grade}
                    onChange={(e) => field({ grade: e.target.value })}
                    placeholder="DC / 工規 / 商規"
                    className="w-full h-8 bg-surface border border-edge rounded-lg px-2.5 text-xs text-ink outline-none focus:border-accent"
                  />
                </div>

                <div className="space-y-1">
                  <label className="text-[11px] font-medium text-ink-faint block">負責窗口</label>
                  <input
                    aria-label="負責窗口"
                    value={project.owner}
                    onChange={(e) => field({ owner: e.target.value })}
                    placeholder="輸入窗口"
                    className="w-full h-8 bg-surface border border-edge rounded-lg px-2.5 text-xs text-ink outline-none focus:border-accent"
                  />
                </div>
              </div>

              {/* 啟動日 */}
              <div className="space-y-1.5">
                <label className="text-[11px] font-medium text-ink-faint flex items-center gap-1">
                  <CalendarDays size={11} aria-hidden="true" /> 啟動日
                </label>
                <input
                  type="date"
                  aria-label="啟動日"
                  value={project.startDate}
                  onChange={(e) => handleStartDateChange(e.target.value)}
                  className="w-full h-8 bg-surface border border-edge rounded-lg px-2.5 font-mono text-xs text-ink outline-none focus:border-accent"
                />
                {pendingRescheduleDate && (
                  <div className="rounded-lg border border-warning/35 bg-warning/10 p-2.5 space-y-2 text-xs">
                    <p className="text-ink-subtle leading-relaxed">
                      啟動日已改為 <span className="font-mono text-ink">{pendingRescheduleDate}</span>，要依新啟動日順推全部里程碑排程嗎？
                    </p>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={handleConfirmReschedule}
                        className="px-2.5 py-1 rounded-md bg-accent text-canvas hover:bg-accent/85 font-medium"
                      >
                        重算排程
                      </button>
                      <button
                        type="button"
                        onClick={() => setPendingRescheduleDate(null)}
                        className="px-2.5 py-1 rounded-md bg-surface border border-edge text-ink-muted hover:text-ink"
                      >
                        保留原日期
                      </button>
                    </div>
                  </div>
                )}
              </div>

              {/* 客戶／專案備註 */}
              <div className="space-y-1">
                <label className="text-[11px] font-medium text-ink-faint block">客戶／專案備註</label>
                <textarea
                  aria-label="專案備註"
                  rows={3}
                  value={project.notes}
                  onChange={(e) => field({ notes: e.target.value })}
                  placeholder="客戶名稱、特殊組態或專案重點..."
                  className="w-full bg-surface border border-edge rounded-lg px-2.5 py-2 text-xs text-ink outline-none focus:border-accent resize-y"
                />
              </div>
            </div>

            {/* 抽屜底部：刪除專案 */}
            <div className="border-t border-edge bg-surface/50 px-4 py-3">
              {confirmDelete ? (
                <div className="rounded-xl border border-danger/45 bg-danger/10 p-3 space-y-2.5 text-xs">
                  <div className="flex items-start gap-2 font-semibold text-danger">
                    <AlertTriangle size={14} className="shrink-0 mt-0.5" aria-hidden="true" />
                    <span>確定要刪除專案「{formatProjectFullLabel(project, programs)}」？</span>
                  </div>
                  <ul className="space-y-1 pl-5 text-[11px] text-ink-subtle list-disc">
                    <li>
                      關聯任務 <span className="font-mono font-semibold text-ink">{allProjectTaskCount}</span> 筆 → 自動移至「日常行政/雜項」
                    </li>
                    <li>
                      綁定樣品 <span className="font-mono font-semibold text-ink">{linkedSampleCount}</span> 批 → 保留批次與流向紀錄，解除專案連結
                    </li>
                    <li>
                      專案備忘 <span className="font-mono font-semibold text-ink">{noteHasText ? 1 : 0}</span> 則、已填規格{' '}
                      <span className="font-mono font-semibold text-ink">{filledSpecCount}</span> 欄、排程{' '}
                      <span className="font-mono font-semibold text-ink">{milestoneLeafCount}</span> 項 → 永久刪除
                    </li>
                  </ul>
                  <p className="text-[11px] text-ink-faint">
                    刪除前會自動留存今日快照，若誤刪可至「設定 → 本機每日快照」還原。
                  </p>
                  <div className="flex items-center gap-2 pt-0.5">
                    <button
                      type="button"
                      onClick={() => {
                        setEditDrawerOpen(false);
                        onDelete(project.id);
                      }}
                      className="rounded-lg bg-danger px-3 py-1.5 text-xs text-white font-medium hover:bg-danger/85 transition-colors"
                    >
                      確認刪除專案
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmDelete(false)}
                      className="rounded-lg border border-edge bg-surface px-3 py-1.5 text-xs text-ink-muted hover:text-ink transition-colors"
                    >
                      取消
                    </button>
                  </div>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmDelete(true)}
                  className="inline-flex items-center gap-1.5 text-xs text-ink-faint hover:text-danger transition-colors"
                >
                  <Trash2 size={13} aria-hidden="true" /> 刪除此專案
                </button>
              )}
            </div>
          </aside>
        </div>
      )}
    </div>
  );
}
