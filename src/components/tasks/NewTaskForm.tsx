import { useState } from 'react';
import { Plus } from 'lucide-react';
import { DEFAULT_PROJECT_ID } from '../../hooks/useProjects';
import type { Program, Project, TaskHorizon, TaskWaitingOn } from '../../types';
import { localTodayIso } from '../../services/dateUtils';
import { formatProjectFullLabel, toProgramTaskProjectId } from '../../services/projectUtils';

interface NewTaskFormProps {
  projects: Project[];
  programs?: Program[];
  onCreate: (input: {
    title: string;
    projectId: string;
    dueDate?: string;
    urgent?: boolean;
    waitingOn?: TaskWaitingOn;
    horizon?: TaskHorizon;
  }) => void;
}

export default function NewTaskForm({ projects, programs = [], onCreate }: NewTaskFormProps) {
  const [title, setTitle] = useState('');
  const [dueDate, setDueDate] = useState(localTodayIso());
  const [urgent, setUrgent] = useState(false);
  const [waitingOn, setWaitingOn] = useState<TaskWaitingOn>('me');
  const [horizon, setHorizon] = useState<TaskHorizon>('short');
  const [projectId, setProjectId] = useState(DEFAULT_PROJECT_ID);

  function handleSubmit() {
    if (!title.trim()) return;
    onCreate({
      title: title.trim(),
      projectId,
      dueDate: dueDate || undefined,
      urgent,
      waitingOn,
      horizon,
    });
    setTitle('');
    setUrgent(false);
    setWaitingOn('me');
    setHorizon('short');
  }

  return (
    <div className="flex items-center gap-2 flex-wrap bg-panel/60 border border-edge rounded-lg p-3 mb-4">
      <input
        className="flex-1 min-w-[10rem] bg-surface rounded px-2 py-1.5 text-sm"
        placeholder="新增待辦事項..."
        value={title}
        onChange={(e) => setTitle(e.target.value)}
        onKeyDown={(e) => e.key === 'Enter' && handleSubmit()}
      />
      <select
        aria-label="選擇所屬專案"
        className="bg-surface rounded px-2 py-1.5 text-sm"
        value={projectId}
        onChange={(event) => setProjectId(event.target.value)}
      >
        <option value={DEFAULT_PROJECT_ID}>日常行政/雜項</option>
        {programs.length > 0 && (
          <optgroup label="主控/Other（平台級）">
            {programs.map((program) => (
              <option key={program.id} value={toProgramTaskProjectId(program.id)}>
                主控：{program.name}
              </option>
            ))}
          </optgroup>
        )}
        {projects
          .filter((project) => project.id !== DEFAULT_PROJECT_ID && project.status !== '取消' && project.status !== '已完成')
          .map((project) => (
            <option key={project.id} value={project.id}>
              {formatProjectFullLabel(project, programs)}
            </option>
          ))}
      </select>
      <input
        type="date"
        className="bg-surface rounded px-2 py-1.5 text-sm"
        value={dueDate}
        onChange={(e) => setDueDate(e.target.value)}
      />
      <div className="inline-flex rounded bg-surface p-0.5 text-xs border border-edge/70" role="group" aria-label="球權歸屬">
        <button
          type="button"
          onClick={() => setWaitingOn('me')}
          className={`rounded px-2 py-1 transition-colors ${waitingOn === 'me' ? 'bg-accent/20 text-accent font-medium' : 'text-ink-faint hover:text-ink'}`}
        >
          待我處理
        </button>
        <button
          type="button"
          onClick={() => setWaitingOn('other')}
          className={`rounded px-2 py-1 transition-colors ${waitingOn === 'other' ? 'bg-warning/20 text-warning font-medium' : 'text-ink-faint hover:text-ink'}`}
        >
          等對方
        </button>
      </div>
      <div className="inline-flex rounded bg-surface p-0.5 text-xs border border-edge/70" role="group" aria-label="短期或長期">
        <button
          type="button"
          onClick={() => setHorizon('short')}
          className={`rounded px-2 py-1 transition-colors ${horizon === 'short' ? 'bg-panel text-ink font-medium' : 'text-ink-faint hover:text-ink'}`}
        >
          短期
        </button>
        <button
          type="button"
          onClick={() => setHorizon('long')}
          className={`rounded px-2 py-1 transition-colors ${horizon === 'long' ? 'bg-info/20 text-info font-medium' : 'text-ink-faint hover:text-ink'}`}
        >
          長期
        </button>
      </div>
      <button
        type="button"
        onClick={() => setUrgent((v) => !v)}
        className={`text-sm px-2 py-1.5 rounded ${urgent ? 'bg-danger/10 text-danger' : 'bg-surface text-ink-faint'}`}
      >
        急件
      </button>
      <button type="button" onClick={handleSubmit} className="flex items-center gap-1 text-sm bg-accent text-canvas hover:bg-accent/80 rounded-lg px-3 py-1.5">
        <Plus size={16} /> 新增
      </button>
    </div>
  );
}
