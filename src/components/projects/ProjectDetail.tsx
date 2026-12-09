import { useEffect, useState } from 'react';
import { ArrowLeft, Trash2 } from 'lucide-react';
import type { Note, Program, Project, ProjectStatus, SpecFieldDef, SpecSheet, Task, TaskHorizon, TaskWaitingOn } from '../../types';
import { rescheduleFromStart } from '../../services/scheduling';
import { isValidIsoDate, localTodayIso } from '../../services/dateUtils';
import { computeProgressPercent, flattenLeaves, getTargetMpDate, isMilestoneDone } from '../../services/milestoneUtils';
import { getEffectiveStatus } from '../../services/taskUtils';
import ScheduleTab from './ScheduleTab';
import NotesTab from '../notes/NotesTab';
import ProjectTaskList from './ProjectTaskList';
import SpecTab from './SpecTab';

const STATUS_OPTIONS: ProjectStatus[] = ['進行中', '暫停', '取消', '已完成'];
const STATUS_STYLE: Record<ProjectStatus, string> = {
  '進行中': 'text-info bg-info/10 border-info/30',
  '暫停': 'text-warning bg-warning/10 border-warning/30',
  '取消': 'text-ink-faint bg-surface border-edge',
  '已完成': 'text-success bg-success/10 border-success/30',
};

interface ProjectDetailProps {
  project: Project;
  programs: Program[];
  onAddProgram: (name: string) => string;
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
  return html.replace(/<[^>]+>/g, '').trim().length > 0;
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
  programs,
  onAddProgram,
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
  initialTab
}: ProjectDetailProps) {
  const [tab, setTab] = useState<ProjectDetailTab>(initialTab ?? 'SCHEDULE');
  const [confirmDelete, setConfirmDelete] = useState(false);

  useEffect(() => {
    if (initialTab) setTab(initialTab);
  }, [initialTab, project.id]);

  const [creatingProgram, setCreatingProgram] = useState(false);
  const [newProgramName, setNewProgramName] = useState('');
  const [pendingRescheduleDate, setPendingRescheduleDate] = useState<string | null>(null);
  const projectNote = notes.find((n) => n.projectId === project.id);

  const today = localTodayIso();
  const isClosed = project.status === '已完成' || project.status === '取消';
  const progress = computeProgressPercent(project.milestones);
  const targetMp = getTargetMpDate(project.milestones);
  const mpOverdue = !isClosed && !!targetMp && targetMp < today;
  const overdueMilestoneCount = isClosed
    ? 0
    : flattenLeaves(project.milestones).filter((m) => !isMilestoneDone(m) && !!m.plannedDate && m.plannedDate < today).length;
  const openTaskCount = tasks.filter(
    (t) => t.projectId === project.id && getEffectiveStatus(t) !== '已完成'
  ).length;
  const filledSpecCount = countFilledSpecs(specFields, project.specValues);
  const noteHasText = hasNoteContent(projectNote?.content);
  const currentProgram = project.programId ? programs.find((p) => p.id === project.programId) : undefined;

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
      <div className="flex items-center justify-between mb-4">
        <button onClick={onBack} className="flex items-center gap-1 text-sm text-ink-muted hover:text-ink">
          <ArrowLeft size={16} /> 返回專案列表
        </button>
        {confirmDelete ? (
          <div className="flex items-center gap-2 text-sm">
            <span className="text-ink-muted">確認刪除此專案？（關聯任務將移至日常行政/雜項）</span>
            <button onClick={() => onDelete(project.id)} className="text-danger hover:text-danger">確認</button>
            <button onClick={() => setConfirmDelete(false)} className="text-ink-faint hover:text-ink-subtle">取消</button>
          </div>
        ) : (
          <button onClick={() => setConfirmDelete(true)} className="flex items-center gap-1 text-sm text-ink-faint hover:text-danger transition-colors">
            <Trash2 size={14} /> 刪除專案
          </button>
        )}
      </div>

      {/* Meta Block — 緊湊化 */}
      <div className="bg-panel/60 border border-edge rounded-xl px-4 py-3 mb-5 space-y-2">
        {/* 第一行：機種名稱 + 精簡進度摘要 + 狀態 */}
        <div className="flex items-center justify-between gap-3 flex-wrap">
          <input
            className="text-base font-semibold bg-transparent outline-none text-ink flex-1 min-w-[12rem] border-b border-transparent hover:border-edge focus:border-accent transition-colors pb-0.5"
            value={project.name}
            onChange={(e) => field({ name: e.target.value })}
            placeholder="機種名稱"
          />
          <div className="flex items-center gap-3 shrink-0 flex-wrap">
            {project.milestones.length > 0 && (
              <div className="flex items-center gap-2 text-xs text-ink-faint">
                <div className="w-16 h-1.5 bg-surface rounded-full overflow-hidden">
                  <div
                    className={`h-full rounded-full ${isClosed || progress === 100 ? 'bg-success' : 'bg-info'}`}
                    style={{ width: `${progress}%` }}
                  />
                </div>
                <span className="tabular-nums text-ink-muted">{progress}%</span>
                {targetMp && (
                  <span className={`font-mono ${mpOverdue ? 'text-danger' : 'text-ink-faint'}`}>
                    MP {targetMp}
                  </span>
                )}
                {overdueMilestoneCount > 0 && (
                  <span className="px-1.5 py-0.5 rounded border border-danger/30 bg-danger/10 text-danger text-[11px] font-medium">
                    逾期 {overdueMilestoneCount}
                  </span>
                )}
              </div>
            )}
            <select
              aria-label="專案狀態"
              value={project.status}
              onChange={(e) => field({ status: e.target.value as ProjectStatus })}
              className={`h-7 text-xs px-2 rounded-md border outline-none cursor-pointer shrink-0 font-medium ${STATUS_STYLE[project.status] ?? 'bg-surface text-ink-muted border-edge'}`}
            >
              {STATUS_OPTIONS.map((status) => (
                <option key={status} value={status} className="bg-panel text-ink">
                  {status}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* 第二行：Metadata chips */}
        <div className="flex items-center gap-x-4 gap-y-1.5 flex-wrap text-xs text-ink-faint">
          <span className="flex items-center gap-1.5">
            主控/Other
            <select
              className="bg-surface border border-edge/60 text-ink-subtle rounded px-1.5 py-0.5 outline-none cursor-pointer hover:text-ink transition-colors"
              value={project.programId ?? ''}
              onChange={(e) => handleProgramChange(e.target.value)}
            >
              <option value="" className="bg-panel text-ink">—</option>
              {programs.map((p) => (
                <option key={p.id} value={p.id} className="bg-panel text-ink">{p.name}</option>
              ))}
              <option value={NEW_PROGRAM_VALUE} className="bg-panel text-ink">＋ 新增...</option>
            </select>
          </span>
          <span className="flex items-center gap-1.5">
            PCB板號
            <input
              className="bg-transparent text-ink-subtle outline-none w-36 font-mono border-b border-transparent hover:border-edge focus:border-accent transition-colors"
              value={project.productLine}
              onChange={(e) => field({ productLine: e.target.value })}
              placeholder="—"
            />
          </span>
          <span className="flex items-center gap-1.5">
            產品等級
            <input
              className="bg-transparent text-ink-subtle outline-none w-12 border-b border-transparent hover:border-edge focus:border-accent transition-colors"
              value={project.grade}
              onChange={(e) => field({ grade: e.target.value })}
              placeholder="—"
            />
          </span>
          <span className="flex items-center gap-1.5">
            負責窗口
            <input
              className="bg-transparent text-ink-subtle outline-none w-16 border-b border-transparent hover:border-edge focus:border-accent transition-colors"
              value={project.owner}
              onChange={(e) => field({ owner: e.target.value })}
              placeholder="—"
            />
          </span>
          <label className="flex items-center gap-1.5">
            啟動日
            <input
              type="date"
              aria-label="啟動日"
              className="bg-surface border border-edge/60 text-ink-subtle rounded px-1.5 py-0.5 text-xs font-mono outline-none"
              value={project.startDate}
              onChange={(e) => handleStartDateChange(e.target.value)}
            />
          </label>
        </div>

        {pendingRescheduleDate && (
          <div className="flex items-center justify-between gap-3 flex-wrap bg-warning/10 border border-warning/30 rounded-lg px-3 py-2 text-xs">
            <span className="text-ink-subtle">
              啟動日已更新為 <span className="font-mono text-ink">{pendingRescheduleDate}</span>，要依新啟動日順推全部里程碑排程嗎？
            </span>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={handleConfirmReschedule}
                className="px-2.5 py-1 rounded bg-accent text-canvas hover:bg-accent/80 font-medium"
              >
                重算排程
              </button>
              <button
                type="button"
                onClick={() => setPendingRescheduleDate(null)}
                className="px-2.5 py-1 rounded bg-surface border border-edge text-ink-muted hover:text-ink"
              >
                保留原日期
              </button>
            </div>
          </div>
        )}

        {creatingProgram && (
          <div className="flex items-center gap-1.5">
            <input
              autoFocus
              className="bg-surface rounded px-2 py-1 text-xs w-40 outline-none border border-edge focus:border-accent"
              placeholder="新主控/Other名稱"
              value={newProgramName}
              onChange={(e) => setNewProgramName(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') handleConfirmNewProgram();
                if (e.key === 'Escape') handleCancelNewProgram();
              }}
            />
            <button type="button" onClick={handleConfirmNewProgram} className="text-xs text-accent hover:text-accent/80 px-2">
              確定
            </button>
            <button type="button" onClick={handleCancelNewProgram} className="text-xs text-ink-faint hover:text-ink-subtle px-1">
              取消
            </button>
          </div>
        )}

        {/* 備註 */}
        <input
          className="w-full bg-transparent text-xs text-ink-muted outline-none placeholder:text-ink-faint border-t border-edge pt-2"
          placeholder="備註..."
          value={project.notes}
          onChange={(e) => field({ notes: e.target.value })}
        />
      </div>

      {/* 分頁列（與待辦頁同款 pill tab） */}
      <div className="flex flex-wrap gap-2 border-b border-edge pb-3 mb-5" role="tablist" aria-label="專案分頁">
        {TABS.map((t) => {
          const active = tab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setTab(t.id)}
              className={`rounded-md px-3 py-1.5 text-sm transition-colors ${
                active
                  ? 'bg-accent/20 text-accent'
                  : 'text-ink-muted hover:bg-surface hover:text-ink'
              }`}
            >
              <span>{t.label}</span>
              {renderTabBadge(t.id)}
            </button>
          );
        })}
      </div>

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
            projectId={project.id}
            programId={project.programId}
            programName={currentProgram?.name}
            tasks={tasks}
            onAddTask={onAddTask}
            onChange={onChangeTask}
            onPostpone={onPostponeTask}
            onAddSubTask={onAddSubTask}
            onDelete={onDeleteTask}
          />
        )}
        {tab === 'NOTES' && <NotesTab key={project.id} note={projectNote} onSave={(content) => onSaveNote(project.id, content)} />}
        {tab === 'SPEC' && (
          <SpecTab
            specFields={specFields}
            specSheets={specSheets}
            values={project.specValues ?? {}}
            onChange={(specValues) => field({ specValues })}
          />
        )}
      </div>
    </div>
  );
}
