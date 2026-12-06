import { useState } from 'react';
import { Flame, Plus } from 'lucide-react';
import type { Task } from '../../types';
import { sortTasksByDueDate } from '../../services/taskSelectors';
import { localTodayIso } from '../../services/dateUtils';
import TaskRow from '../tasks/TaskRow';

interface ProjectTaskListProps {
  projectId: string;
  tasks: Task[];
  onAddTask?: (input: { title: string; projectId: string; dueDate?: string; urgent?: boolean }) => void;
  onChange?: (task: Task) => void;
  onPostpone?: (id: string, newDate: string) => void;
  onAddSubTask?: (parentId: string, title: string, dueDate?: string) => void;
  onDelete?: (id: string) => void;
}

const noop = () => undefined;

export default function ProjectTaskList({
  projectId,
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

  const projectTasks = sortTasksByDueDate(tasks.filter((task) => task.projectId === projectId));

  function handleCreate() {
    if (!onAddTask || !title.trim()) return;
    onAddTask({
      projectId,
      title: title.trim(),
      dueDate: dueDate || undefined,
      urgent,
    });
    setTitle('');
    setUrgent(false);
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
        <div className="space-y-2 overflow-x-auto">
          {projectTasks.map((task) => (
            <div key={task.id}>
              <span className="sr-only">{task.title}</span>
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
    </div>
  );
}
