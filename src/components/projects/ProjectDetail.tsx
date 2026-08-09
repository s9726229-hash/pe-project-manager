import { useState } from 'react';
import { ArrowLeft, Trash2 } from 'lucide-react';
import type { Note, Program, Project, SpecFieldDef, Task } from '../../types';
import ScheduleTab from './ScheduleTab';
import NotesTab from '../notes/NotesTab';
import ProjectTaskList from './ProjectTaskList';
import SpecTab from './SpecTab';

interface ProjectDetailProps {
  project: Project;
  programs: Program[];
  onAddProgram: (name: string) => string;
  onBack: () => void;
  onDelete: (id: string) => void;
  onUpdateProject: (id: string, patch: Partial<Project>) => void;
  onUpdateMilestones: (projectId: string, milestones: Project['milestones']) => void;
  tasks: Task[];
  onChangeTask: (task: Task) => void;
  onPostponeTask: (id: string, newDate: string) => void;
  onAddSubTask: (parentId: string, title: string, dueDate?: string) => void;
  onDeleteTask: (id: string) => void;
  notes: Note[];
  onSaveNote: (projectId: string, content: string) => void;
  specFields: SpecFieldDef[];
}

type Tab = 'SCHEDULE' | 'TASKS' | 'NOTES' | 'SPEC';

const TABS: { id: Tab; label: string }[] = [
  { id: 'SCHEDULE', label: '排程進度' },
  { id: 'TASKS', label: '任務' },
  { id: 'NOTES', label: '備忘事項' },
  { id: 'SPEC', label: '規格' },
];

const NEW_PROGRAM_VALUE = '__new__';

export default function ProjectDetail({
  project,
  programs,
  onAddProgram,
  onBack,
  onDelete,
  onUpdateProject,
  onUpdateMilestones,
  tasks,
  onChangeTask,
  onPostponeTask,
  onAddSubTask,
  onDeleteTask,
  notes,
  onSaveNote,
  specFields
}: ProjectDetailProps) {
  const [tab, setTab] = useState<Tab>('SCHEDULE');
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [creatingProgram, setCreatingProgram] = useState(false);
  const [newProgramName, setNewProgramName] = useState('');
  const projectNote = notes.find((n) => n.projectId === project.id);

  function field(patch: Partial<Project>) {
    onUpdateProject(project.id, patch);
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

  return (
    <div>
      <div className="flex items-center justify-between mb-4">
        <button onClick={onBack} className="flex items-center gap-1 text-sm text-ink-muted hover:text-ink">
          <ArrowLeft size={16} /> 返回專案列表
        </button>
        {confirmDelete ? (
          <div className="flex items-center gap-2 text-sm">
            <span className="text-ink-muted">確認刪除此專案？</span>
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
      <div className="bg-panel/60 border border-edge rounded-xl px-4 py-3 mb-6 space-y-2">
        {/* 第一行：專案名稱 + 狀態 */}
        <div className="flex items-center justify-between gap-3">
          <input
            className="text-base font-semibold bg-transparent outline-none text-ink flex-1 min-w-0 border-b border-transparent hover:border-edge focus:border-accent transition-colors pb-0.5"
            value={project.name}
            onChange={(e) => field({ name: e.target.value })}
            placeholder="專案名稱"
          />
          <span className="text-xs px-2 py-0.5 rounded bg-surface text-ink-muted shrink-0">{project.status}</span>
        </div>

        {/* 第二行：Metadata chips */}
        <div className="flex items-center gap-x-3 gap-y-1 flex-wrap text-xs text-ink-faint">
          <span className="flex items-center gap-1">
            主控/Other
            <select
              className="bg-transparent text-ink-subtle outline-none cursor-pointer hover:text-ink transition-colors"
              value={project.programId ?? ''}
              onChange={(e) => handleProgramChange(e.target.value)}
            >
              <option value="">—</option>
              {programs.map((p) => (
                <option key={p.id} value={p.id}>{p.name}</option>
              ))}
              <option value={NEW_PROGRAM_VALUE}>＋ 新增...</option>
            </select>
          </span>
          <span className="text-ink-faint">·</span>
          <span className="flex items-center gap-1">
            PCB板號
            <input
              className="bg-transparent text-ink-subtle outline-none w-24 border-b border-transparent hover:border-edge focus:border-accent transition-colors"
              value={project.productLine}
              onChange={(e) => field({ productLine: e.target.value })}
              placeholder="—"
            />
          </span>
          <span className="text-ink-faint">·</span>
          <span className="flex items-center gap-1">
            等級
            <input
              className="bg-transparent text-ink-subtle outline-none w-16 border-b border-transparent hover:border-edge focus:border-accent transition-colors"
              value={project.grade}
              onChange={(e) => field({ grade: e.target.value })}
              placeholder="—"
            />
          </span>
          <span className="text-ink-faint">·</span>
          <span className="flex items-center gap-1">
            負責窗口
            <input
              className="bg-transparent text-ink-subtle outline-none w-20 border-b border-transparent hover:border-edge focus:border-accent transition-colors"
              value={project.owner}
              onChange={(e) => field({ owner: e.target.value })}
              placeholder="—"
            />
          </span>
          <span className="text-ink-faint">·</span>
          <span>啟動日 <span className="text-ink-muted">{project.startDate}</span></span>
        </div>

        {creatingProgram && (
          <div className="flex items-center gap-1">
            <input
              autoFocus
              className="bg-surface rounded px-2 py-1 text-xs w-40"
              placeholder="新主控/Other名稱"
              value={newProgramName}
              onChange={(e) => setNewProgramName(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && handleConfirmNewProgram()}
            />
            <button onClick={handleConfirmNewProgram} className="text-xs text-accent hover:text-accent/80 px-2">
              確定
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

      <div className="flex items-center gap-1 border-b border-edge mb-6">
        {TABS.map((t) => (
          <button
            key={t.id}
            onClick={() => setTab(t.id)}
            className={`px-4 py-2 text-sm border-b-2 -mb-px ${
              tab === t.id ? 'border-accent text-accent' : 'border-transparent text-ink-muted hover:text-ink'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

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
          tasks={tasks}
          onChange={onChangeTask}
          onPostpone={onPostponeTask}
          onAddSubTask={onAddSubTask}
          onDelete={onDeleteTask}
        />
      )}
      {tab === 'NOTES' && <NotesTab note={projectNote} onSave={(content) => onSaveNote(project.id, content)} />}
      {tab === 'SPEC' && (
        <SpecTab
          specFields={specFields}
          values={project.specValues ?? {}}
          onChange={(specValues) => field({ specValues })}
        />
      )}
    </div>
  );
}
