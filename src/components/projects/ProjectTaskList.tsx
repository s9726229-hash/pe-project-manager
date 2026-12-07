import { useState } from 'react';
import { ChevronDown, ChevronRight, Flame, Plus } from 'lucide-react';
import type { Task, TaskHorizon, TaskWaitingOn } from '../../types';
import { sortTasksByDueDate } from '../../services/taskSelectors';
import { getEffectiveStatus } from '../../services/taskUtils';
import { toProgramTaskProjectId } from '../../services/projectUtils';
import { localTodayIso } from '../../services/dateUtils';
import TaskRow from '../tasks/TaskRow';

interface ProjectTaskListProps {
  projectId: string;
  programId?: string;
  programName?: string;
  tasks: Task[];
  onAddTask?: (input: {
    title: string;
    projectId: string;
    dueDate?: string;
    urgent?: boolean;
    waitingOn?: TaskWaitingOn;
    horizon?: TaskHorizon;
  }) => void;
  onChange?: (task: Task) => void;
  onPostpone?: (id: string, newDate: string) => void;
  onAddSubTask?: (parentId: string, title: string, dueDate?: string) => void;
  onDelete?: (id: string) => void;
}

const noop = () => undefined;

export default function ProjectTaskList({
  projectId,
  programId,
  programName,
  tasks,
  onAddTask,
  onChange = noop,
  onPostpone = noop,
  onAddSubTask = noop,
  onDelete = noop,
}: ProjectTaskListProps) {
  const [title, setTitle] = useState('');
  const [dueDate, setDueDate] = useState(localTodayIso());
  const [urgent, setUrgent] = useState(false);
  const [waitingOn, setWaitingOn] = useState<TaskWaitingOn>('me');
  const [horizon, setHorizon] = useState<TaskHorizon>('short');
  const [doneExpanded, setDoneExpanded] = useState(false);
  const [platformExpanded, setPlatformExpanded] = useState(false);

  const projectTasks = sortTasksByDueDate(tasks.filter((task) => task.projectId === projectId));
  const activeTasks = projectTasks.filter((task) => getEffectiveStatus(task) !== '已完成');
  const doneTasks = projectTasks.filter((task) => getEffectiveStatus(task) === '已完成');

  const platformScopeId = programId ? toProgramTaskProjectId(programId) : null;
  const platformTasks = platformScopeId
    ? sortTasksByDueDate(
        tasks.filter((task) => task.projectId === platformScopeId && getEffectiveStatus(task) !== '已完成')
      )
    : [];

  function handleCreate() {
    if (!onAddTask || !title.trim()) return;
    onAddTask({
      projectId,
      title: title.trim(),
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
    <div className="space-y-4">
      {onAddTask && (
        <div className="flex items-center gap-2 flex-wrap bg-panel/60 border border-edge rounded-lg p-3">
          <input
            aria-label="新增此專案任務"
            className="flex-1 min-w-[12rem] bg-surface rounded px-2.5 py-1.5 text-sm outline-none"
            placeholder="新增此專案的任務..."
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && handleCreate()}
          />
          <input
            type="date"
            aria-label="新任務到期日"
            className="bg-surface rounded px-2 py-1.5 text-xs font-mono"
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
            onClick={() => setUrgent((u) => !u)}
            className={`flex items-center gap-1 px-2.5 py-1.5 rounded text-xs border transition-colors ${
              urgent
                ? 'bg-danger/15 border-danger/40 text-danger'
                : 'bg-surface border-edge text-ink-faint hover:text-ink-subtle'
            }`}
            title="標記為急件"
          >
            <Flame size={13} /> 急件
          </button>
          <button
            type="button"
            onClick={handleCreate}
            disabled={!title.trim()}
            className="flex items-center gap-1 text-xs bg-accent text-canvas hover:bg-accent/80 disabled:opacity-40 rounded-lg px-3 py-1.5 font-medium"
          >
            <Plus size={14} /> 新增
          </button>
        </div>
      )}

      {projectTasks.length === 0 ? (
        <p className="py-2 text-sm text-ink-faint">此專案尚未連結任何任務。</p>
      ) : (
        <div className="space-y-5">
          {activeTasks.length > 0 && (
            <div className="space-y-2.5">
              {activeTasks.map((task) => (
                <div key={task.id}>
                  <TaskRow
                    task={task}
                    onChange={onChange}
                    onPostpone={onPostpone}
                    onAddSubTask={onAddSubTask}
                    onDelete={onDelete}
                  />
                </div>
              ))}
            </div>
          )}

          {doneTasks.length > 0 && (
            <section>
              <button
                type="button"
                onClick={() => setDoneExpanded((v) => !v)}
                className="mb-3 flex w-full items-center gap-2 text-left group"
              >
                {doneExpanded ? (
                  <ChevronDown size={14} className="text-ink-muted group-hover:text-ink" />
                ) : (
                  <ChevronRight size={14} className="text-ink-muted group-hover:text-ink" />
                )}
                <span className="text-xs font-semibold text-success">已完成</span>
                <span className="text-xs text-ink-faint">{doneTasks.length} 項</span>
                <span className="text-[11px] text-ink-faint group-hover:text-ink-muted">
                  {doneExpanded ? '（點擊收合）' : '（點擊展開）'}
                </span>
                <div className="h-px flex-1 bg-surface" />
              </button>
              {doneExpanded && (
                <div className="space-y-2.5">
                  {doneTasks.map((task) => (
                    <div key={task.id}>
                      <TaskRow
                        task={task}
                        onChange={onChange}
                        onPostpone={onPostpone}
                        onAddSubTask={onAddSubTask}
                        onDelete={onDelete}
                      />
                    </div>
                  ))}
                </div>
              )}
            </section>
          )}
        </div>
      )}

      {platformTasks.length > 0 && (
        <section className="pt-2">
          <button
            type="button"
            onClick={() => setPlatformExpanded((v) => !v)}
            className="mb-3 flex w-full items-center gap-2 text-left group"
          >
            {platformExpanded ? (
              <ChevronDown size={14} className="text-ink-muted group-hover:text-ink" />
            ) : (
              <ChevronRight size={14} className="text-ink-muted group-hover:text-ink" />
            )}
            <span className="text-xs font-semibold text-accent">
              同主控{programName ? `（${programName}）` : ''}平台任務
            </span>
            <span className="text-xs text-ink-faint">{platformTasks.length} 項未完成</span>
            <span className="text-[11px] text-ink-faint group-hover:text-ink-muted">
              {platformExpanded ? '（點擊收合）' : '（點擊展開）'}
            </span>
            <div className="h-px flex-1 bg-surface" />
          </button>
          {platformExpanded && (
            <div className="space-y-2.5">
              {platformTasks.map((task) => (
                <div key={task.id}>
                  <TaskRow
                    task={task}
                    inlineScopeControl={
                      <div className="inline-flex items-center gap-1.5">
                        <span className="rounded bg-accent/10 border border-accent/25 px-1.5 py-0.5 text-[11px] text-accent">
                          {programName ? `主控：${programName}` : '平台級'}
                        </span>
                        <button
                          type="button"
                          onClick={() => onChange({ ...task, projectId })}
                          className="rounded border border-edge bg-surface px-1.5 py-0.5 text-[11px] text-ink-muted hover:border-accent/50 hover:text-accent transition-colors"
                          title="將此平台任務改歸屬到目前專案"
                        >
                          歸入此專案
                        </button>
                      </div>
                    }
                    onChange={onChange}
                    onPostpone={onPostpone}
                    onAddSubTask={onAddSubTask}
                    onDelete={onDelete}
                  />
                </div>
              ))}
            </div>
          )}
        </section>
      )}
    </div>
  );
}
