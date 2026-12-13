import { useState } from 'react';
import { Plus, SlidersHorizontal } from 'lucide-react';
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
  const [showMore, setShowMore] = useState(false);

  const hasCustomOptions = waitingOn === 'other' || horizon === 'long' || urgent;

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
    setDueDate(localTodayIso());
    setUrgent(false);
    setWaitingOn('me');
    setHorizon('short');
  }

  return (
    <div className="bg-panel/60 border border-edge rounded-xl px-3 py-2.5 mb-4 space-y-2">
      <div className="flex items-center gap-2 flex-wrap">
        <input
          className="flex-1 min-w-[12rem] bg-surface border border-edge/70 rounded-lg px-2.5 py-1.5 text-sm outline-none focus:border-accent"
          placeholder="新增待辦事項..."
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && handleSubmit()}
        />
        <select
          aria-label="選擇所屬專案"
          className="bg-surface border border-edge/70 rounded-lg px-2 py-1.5 text-xs text-ink outline-none max-w-[12rem]"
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
          aria-label="新待辦到期日"
          className="bg-surface border border-edge/70 rounded-lg px-2 py-1.5 text-xs font-mono text-ink outline-none"
          value={dueDate}
          onChange={(e) => setDueDate(e.target.value)}
        />
        <button
          type="button"
          onClick={() => setShowMore((v) => !v)}
          aria-expanded={showMore}
          className={`inline-flex items-center gap-1 text-xs px-2.5 py-1.5 rounded-lg border transition-colors ${
            showMore || hasCustomOptions
              ? 'border-accent/45 bg-accent/10 text-accent'
              : 'border-edge/70 bg-surface text-ink-muted hover:text-ink'
          }`}
        >
          <SlidersHorizontal size={12} aria-hidden="true" />
          選項{hasCustomOptions ? ' •' : ''}
        </button>
        <button
          type="button"
          onClick={handleSubmit}
          className="flex items-center gap-1 text-xs font-medium bg-accent text-canvas hover:bg-accent/85 rounded-lg px-3 py-1.5 shrink-0"
        >
          <Plus size={14} /> 新增
        </button>
      </div>

      {showMore && (
        <div className="flex items-center gap-2 flex-wrap pt-1 border-t border-edge/50 text-xs">
          <div className="inline-flex rounded-md bg-surface p-0.5 border border-edge/70" role="group" aria-label="球權歸屬">
            <button
              type="button"
              onClick={() => setWaitingOn('me')}
              className={`rounded px-2 py-0.5 transition-colors ${waitingOn === 'me' ? 'bg-accent/20 text-accent font-medium' : 'text-ink-faint hover:text-ink'}`}
            >
              待我處理
            </button>
            <button
              type="button"
              onClick={() => setWaitingOn('other')}
              className={`rounded px-2 py-0.5 transition-colors ${waitingOn === 'other' ? 'bg-warning/20 text-warning font-medium' : 'text-ink-faint hover:text-ink'}`}
            >
              等對方
            </button>
          </div>
          <div className="inline-flex rounded-md bg-surface p-0.5 border border-edge/70" role="group" aria-label="短期或長期">
            <button
              type="button"
              onClick={() => setHorizon('short')}
              className={`rounded px-2 py-0.5 transition-colors ${horizon === 'short' ? 'bg-panel text-ink font-medium' : 'text-ink-faint hover:text-ink'}`}
            >
              短期
            </button>
            <button
              type="button"
              onClick={() => setHorizon('long')}
              className={`rounded px-2 py-0.5 transition-colors ${horizon === 'long' ? 'bg-info/20 text-info font-medium' : 'text-ink-faint hover:text-ink'}`}
            >
              長期
            </button>
          </div>
          <button
            type="button"
            onClick={() => setUrgent((v) => !v)}
            className={`px-2.5 py-1 rounded-md border transition-colors ${
              urgent
                ? 'border-danger/45 bg-danger/15 text-danger font-medium'
                : 'border-edge/70 bg-surface text-ink-faint hover:text-danger'
            }`}
          >
            急件
          </button>
        </div>
      )}
    </div>
  );
}
