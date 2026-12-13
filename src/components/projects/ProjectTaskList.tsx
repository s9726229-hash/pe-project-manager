import { useState } from 'react';
import { ChevronDown, ChevronRight, Flame, Plus } from 'lucide-react';
import type { Program, Project, Task, TaskHorizon, TaskWaitingOn } from '../../types';
import { sortTasksByDueDate } from '../../services/taskSelectors';
import { getEffectiveStatus } from '../../services/taskUtils';
import { toProgramTaskProjectId } from '../../services/projectUtils';
import { localTodayIso } from '../../services/dateUtils';
import CompactTaskRow, { TaskListHeader } from '../tasks/CompactTaskRow';
import TaskDetailDrawer from '../tasks/TaskDetailDrawer';

interface ProjectTaskListProps {
  projectId: string;
  programId?: string;
  programName?: string;
  projects?: Project[];
  programs?: Program[];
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
  projects = [],
  programs = [],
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
  const [selectedTaskId, setSelectedTaskId] = useState<string | null>(null);

  const today = localTodayIso();
  const projectTasks = sortTasksByDueDate(tasks.filter((task) => task.projectId === projectId));
  const activeTasks = projectTasks.filter((task) => getEffectiveStatus(task) !== '已完成');
  const doneTasks = projectTasks.filter((task) => getEffectiveStatus(task) === '已完成');

  const platformScopeId = programId ? toProgramTaskProjectId(programId) : null;
  const platformTasks = platformScopeId
    ? sortTasksByDueDate(
        tasks.filter((task) => task.projectId === platformScopeId && getEffectiveStatus(task) !== '已完成')
      )
    : [];

  const selectedTask = selectedTaskId ? tasks.find((t) => t.id === selectedTaskId) ?? null : null;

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
    setDueDate(localTodayIso());
    setUrgent(false);
    setWaitingOn('me');
    setHorizon('short');
  }

  return (
    <div className="space-y-4">
      {/* 精簡快速新增任務列 */}
      {onAddTask && (
        <div className="flex items-center gap-2 flex-wrap rounded-xl border border-edge bg-panel/50 p-2.5">
          <input
            aria-label="新增此專案任務"
            className="flex-1 min-w-[12rem] h-8 bg-surface border border-edge/80 rounded-lg px-2.5 text-sm text-ink outline-none focus:border-accent placeholder:text-ink-faint"
            placeholder="新增此專案的任務，按 Enter 建立..."
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && handleCreate()}
          />
          <input
            type="date"
            aria-label="新任務到期日"
            className="h-8 bg-surface border border-edge/80 rounded-lg px-2 text-xs font-mono text-ink outline-none focus:border-accent"
            value={dueDate}
            onChange={(e) => setDueDate(e.target.value)}
          />
          <div className="inline-flex h-8 items-center rounded-lg bg-surface p-0.5 text-xs border border-edge/70" role="group" aria-label="球權歸屬">
            <button
              type="button"
              onClick={() => setWaitingOn('me')}
              className={`h-full rounded-md px-2 transition-colors ${waitingOn === 'me' ? 'bg-accent/20 text-accent font-medium' : 'text-ink-faint hover:text-ink'}`}
            >
              待我處理
            </button>
            <button
              type="button"
              onClick={() => setWaitingOn('other')}
              className={`h-full rounded-md px-2 transition-colors ${waitingOn === 'other' ? 'bg-warning/20 text-warning font-medium' : 'text-ink-faint hover:text-ink'}`}
            >
              等對方
            </button>
          </div>
          <div className="inline-flex h-8 items-center rounded-lg bg-surface p-0.5 text-xs border border-edge/70" role="group" aria-label="短期或長期">
            <button
              type="button"
              onClick={() => setHorizon('short')}
              className={`h-full rounded-md px-2 transition-colors ${horizon === 'short' ? 'bg-panel text-ink font-medium' : 'text-ink-faint hover:text-ink'}`}
            >
              短期
            </button>
            <button
              type="button"
              onClick={() => setHorizon('long')}
              className={`h-full rounded-md px-2 transition-colors ${horizon === 'long' ? 'bg-info/20 text-info font-medium' : 'text-ink-faint hover:text-ink'}`}
            >
              長期
            </button>
          </div>
          <button
            type="button"
            onClick={() => setUrgent((u) => !u)}
            className={`h-8 flex items-center gap-1 px-2.5 rounded-lg text-xs border transition-colors ${
              urgent
                ? 'bg-danger/15 border-danger/40 text-danger font-medium'
                : 'bg-surface border-edge/80 text-ink-faint hover:text-ink-subtle'
            }`}
            title="標記為急件"
          >
            <Flame size={13} /> 急件
          </button>
          <button
            type="button"
            onClick={handleCreate}
            disabled={!title.trim()}
            className="h-8 flex items-center gap-1 text-xs bg-accent text-canvas hover:bg-accent/85 disabled:opacity-40 rounded-lg px-3 font-medium transition-colors"
          >
            <Plus size={14} /> 新增
          </button>
        </div>
      )}

      {/* 專案關聯任務 */}
      {projectTasks.length === 0 ? (
        <div className="rounded-xl border border-edge/70 bg-panel/40 px-4 py-8 text-center text-sm text-ink-faint">
          此專案尚未連結任何任務。
        </div>
      ) : (
        <div className="space-y-4">
          {activeTasks.length > 0 && (
            <section className="rounded-xl border border-edge bg-panel/50 overflow-hidden">
              <div className="overflow-x-auto">
                <div className="min-w-[38rem]">
                  <TaskListHeader hideScope />
                  <div className="divide-y divide-edge/60 bg-panel/40">
                    {activeTasks.map((task) => (
                      <CompactTaskRow
                        key={task.id}
                        task={task}
                        hideScope
                        today={today}
                        selected={selectedTaskId === task.id}
                        onSelect={setSelectedTaskId}
                        onChange={onChange}
                        onPostpone={onPostpone}
                      />
                    ))}
                  </div>
                </div>
              </div>
            </section>
          )}

          {doneTasks.length > 0 && (
            <section className="rounded-xl border border-edge bg-panel/50 overflow-hidden">
              <button
                type="button"
                aria-expanded={doneExpanded}
                onClick={() => setDoneExpanded((v) => !v)}
                className="w-full flex items-center gap-2 px-4 py-2.5 text-left bg-surface/55 hover:bg-surface/85 transition-colors"
              >
                {doneExpanded ? (
                  <ChevronDown size={14} className="text-ink-muted shrink-0" />
                ) : (
                  <ChevronRight size={14} className="text-ink-muted shrink-0" />
                )}
                <span className="text-xs font-semibold text-success">已完成</span>
                <span className="rounded-full bg-panel/80 border border-edge/60 px-2 py-0.5 text-[11px] text-ink-muted tabular-nums">
                  {doneTasks.length} 項
                </span>
              </button>
              {doneExpanded && (
                <div className="overflow-x-auto border-t border-edge/60">
                  <div className="min-w-[38rem]">
                    <TaskListHeader hideScope />
                    <div className="divide-y divide-edge/60 bg-panel/40">
                      {doneTasks.map((task) => (
                        <CompactTaskRow
                          key={task.id}
                          task={task}
                          hideScope
                          today={today}
                          selected={selectedTaskId === task.id}
                          onSelect={setSelectedTaskId}
                          onChange={onChange}
                          onPostpone={onPostpone}
                        />
                      ))}
                    </div>
                  </div>
                </div>
              )}
            </section>
          )}
        </div>
      )}

      {/* 同主控平台級任務 */}
      {platformTasks.length > 0 && (
        <section className="rounded-xl border border-edge border-l-[3px] border-l-accent/70 bg-panel/50 overflow-hidden">
          <button
            type="button"
            aria-expanded={platformExpanded}
            onClick={() => setPlatformExpanded((v) => !v)}
            className="w-full flex items-center gap-2 px-4 py-2.5 text-left bg-surface/55 hover:bg-surface/85 transition-colors"
          >
            {platformExpanded ? (
              <ChevronDown size={14} className="text-ink-muted shrink-0" />
            ) : (
              <ChevronRight size={14} className="text-ink-muted shrink-0" />
            )}
            <span className="text-xs font-semibold text-accent">
              同主控{programName ? `（${programName}）` : ''}平台任務
            </span>
            <span className="rounded-full bg-panel/80 border border-edge/60 px-2 py-0.5 text-[11px] text-ink-muted tabular-nums">
              {platformTasks.length} 項未完成
            </span>
          </button>
          {platformExpanded && (
            <div className="overflow-x-auto border-t border-edge/60">
              <div className="min-w-[38rem]">
                <TaskListHeader hideScope />
                <div className="divide-y divide-edge/60 bg-panel/40">
                  {platformTasks.map((task) => (
                    <CompactTaskRow
                      key={task.id}
                      task={task}
                      hideScope
                      today={today}
                      selected={selectedTaskId === task.id}
                      onSelect={setSelectedTaskId}
                      onChange={onChange}
                      onPostpone={onPostpone}
                      inlineAction={
                        <button
                          type="button"
                          onClick={() => onChange({ ...task, projectId })}
                          className="rounded border border-edge bg-surface px-1.5 py-0.5 text-[11px] text-ink-muted hover:border-accent/50 hover:text-accent transition-colors"
                          title="將此平台任務改歸屬到目前專案"
                        >
                          歸入此專案
                        </button>
                      }
                    />
                  ))}
                </div>
              </div>
            </div>
          )}
        </section>
      )}

      {/* 右側任務詳情抽屜（與待辦總頁共用同一套體驗） */}
      <TaskDetailDrawer
        task={selectedTask}
        projects={projects}
        programs={programs}
        onClose={() => setSelectedTaskId(null)}
        onChange={onChange}
        onPostpone={onPostpone}
        onAddSubTask={onAddSubTask}
        onDelete={(id) => {
          onDelete(id);
          setSelectedTaskId(null);
        }}
      />
    </div>
  );
}
