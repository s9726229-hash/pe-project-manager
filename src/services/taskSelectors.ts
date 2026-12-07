import type { Project, Task } from '../types';
import { flattenTaskLeaves, getEffectiveDueDate, getEffectiveStatus } from './taskUtils';

export type TaskPageTab = '全部' | '待我處理' | '等對方' | '進行中' | '延遲' | '已完成';

function matchesTaskPageTab(task: Task, tab: Exclude<TaskPageTab, '全部'>, today: string): boolean {
  const status = getEffectiveStatus(task);
  const dueDate = getEffectiveDueDate(task);

  switch (tab) {
    case '待我處理':
      return status !== '已完成' && task.waitingOn !== 'other';
    case '等對方':
      return status !== '已完成' && task.waitingOn === 'other';
    case '進行中':
      return status === '進行中';
    case '延遲':
      return status !== '已完成' && !!dueDate && dueDate < today;
    case '已完成':
      return status === '已完成';
  }
}

export function getTasksForTab(tasks: Task[], tab: TaskPageTab, today: string): Task[] {
  if (tab === '全部') return tasks;

  return tasks.flatMap((task) => {
    if (task.subTasks?.length) {
      const subTasks = task.subTasks.filter((subTask) =>
        matchesTaskPageTab(
          {
            ...subTask,
            waitingOn: subTask.waitingOn ?? task.waitingOn,
            horizon: subTask.horizon ?? task.horizon,
          },
          tab,
          today,
        )
      );
      return subTasks.length > 0 ? [{ ...task, subTasks }] : [];
    }

    return matchesTaskPageTab(task, tab, today) ? [task] : [];
  });
}

export function countTaskLeaves(tasks: Task[]): number {
  return flattenTaskLeaves(tasks).length;
}

export function mergeFilteredTaskUpdate(source: Task, filteredUpdate: Task): Task {
  if (!source.subTasks?.length || !filteredUpdate.subTasks) return filteredUpdate;

  const visibleUpdates = new Map(filteredUpdate.subTasks.map((task) => [task.id, task]));
  return {
    ...filteredUpdate,
    subTasks: source.subTasks.map((task) => visibleUpdates.get(task.id) ?? task),
  };
}

export function limitTaskPreview(tasks: Task[], limit = 5): Task[] {
  return tasks.slice(0, limit);
}

export function getInProgressTaskLeaves(tasks: Task[]): Task[] {
  return flattenTaskLeaves(tasks).filter((task) => getEffectiveStatus(task) === '進行中');
}

export function getDashboardTaskLeaves(
  tasks: Task[],
  parent?: Task,
  parentUrgent = false,
  parentBlocker?: string,
  parentWaitingOn?: Task['waitingOn'],
  parentHorizon?: Task['horizon'],
): Task[] {
  return tasks.flatMap((task) => {
    const urgent = parentUrgent || !!task.urgent;
    const blocker = task.blocker ?? parentBlocker;
    const waitingOn = task.waitingOn ?? parentWaitingOn;
    const horizon = task.horizon ?? parentHorizon;

    if (task.subTasks?.length) {
      return getDashboardTaskLeaves(task.subTasks, task, urgent, blocker, waitingOn, horizon);
    }

    return [{
      ...task,
      title: parent ? `${parent.title}－${task.title}` : task.title,
      urgent,
      blocker,
      waitingOn,
      horizon,
    }];
  });
}

export function getPendingTaskLeaves(tasks: Task[]): Task[] {
  return flattenTaskLeaves(tasks).filter((task) => {
    const status = getEffectiveStatus(task);
    return status !== '進行中' && status !== '已完成';
  });
}

export function getOverdueTaskLeaves(tasks: Task[], today: string): Task[] {
  return flattenTaskLeaves(tasks).filter((task) =>
    getEffectiveStatus(task) !== '已完成' && !!task.dueDate && task.dueDate < today
  );
}

export function getUpcomingTaskLeaves(tasks: Task[], today: string, weekEnd: string): Task[] {
  return getPendingTaskLeaves(tasks).filter(
    (task) => !!task.dueDate && task.dueDate >= today && task.dueDate <= weekEnd
  );
}

export function getWaitingOnMeTaskLeaves(tasks: Task[]): Task[] {
  return flattenTaskLeaves(tasks).filter(
    (task) => getEffectiveStatus(task) !== '已完成' && task.waitingOn !== 'other'
  );
}

export function getWaitingOnOtherTaskLeaves(tasks: Task[]): Task[] {
  return flattenTaskLeaves(tasks).filter(
    (task) => getEffectiveStatus(task) !== '已完成' && task.waitingOn === 'other'
  );
}

export function sortTasksByDueDate(tasks: Task[]): Task[] {
  return [...tasks].sort((a, b) =>
    (getEffectiveDueDate(a) ?? '9999-99-99').localeCompare(getEffectiveDueDate(b) ?? '9999-99-99')
  );
}

export function getTaskProjectName(task: Task, projects: Project[]): string {
  return projects.find((project) => project.id === task.projectId)?.name ?? '未歸屬專案';
}
