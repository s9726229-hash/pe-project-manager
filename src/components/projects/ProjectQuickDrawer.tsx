import { useEffect } from 'react';
import {
  ArrowUpRight,
  CalendarDays,
  CheckSquare,
  FileText,
  FolderKanban,
  Table2,
  X,
} from 'lucide-react';
import type { Program, Project, ProjectStatus, Task } from '../../types';
import type { ProjectDetailTab } from './ProjectDetail';
import {
  computeProgressPercent,
  flattenLeaves,
  getEffectiveStageSummary,
  getTargetMpDate,
  isMilestoneDone,
} from '../../services/milestoneUtils';
import { getEffectiveStatus } from '../../services/taskUtils';
import { localTodayIso } from '../../services/dateUtils';

interface ProjectQuickDrawerProps {
  project: Project | null;
  programs: Program[];
  tasks: Task[];
  onClose: () => void;
  onUpdateProject?: (id: string, patch: Partial<Project>) => void;
  onOpenDetail: (id: string, tab?: ProjectDetailTab) => void;
}

const STATUS_OPTIONS: ProjectStatus[] = ['進行中', '暫停', '已完成', '取消'];

const STATUS_ACTIVE_STYLE: Record<ProjectStatus, string> = {
  進行中: 'bg-info/15 border-info/45 text-info font-medium',
  暫停: 'bg-warning/15 border-warning/45 text-warning font-medium',
  已完成: 'bg-success/15 border-success/45 text-success font-medium',
  取消: 'bg-surface border-edge text-ink-muted font-medium',
};

export default function ProjectQuickDrawer({
  project,
  programs,
  tasks,
  onClose,
  onUpdateProject,
  onOpenDetail,
}: ProjectQuickDrawerProps) {
  useEffect(() => {
    if (!project) return;
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape') onClose();
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [project, onClose]);

  if (!project) return null;

  const today = localTodayIso();
  const isClosed = project.status === '已完成' || project.status === '取消';
  const progress = computeProgressPercent(project.milestones);
  const targetMp = getTargetMpDate(project.milestones);
  const mpOverdue = !isClosed && !!targetMp && targetMp < today;
  const stageSummary = getEffectiveStageSummary(project.milestones);
  const overdueMilestones = isClosed
    ? 0
    : flattenLeaves(project.milestones).filter(
        (m) => !isMilestoneDone(m) && !!m.plannedDate && m.plannedDate < today
      ).length;

  const openTasks = tasks.filter(
    (t) => t.projectId === project.id && getEffectiveStatus(t) !== '已完成'
  );
  const editable = !!onUpdateProject;

  function patch(next: Partial<Project>) {
    onUpdateProject?.(project!.id, next);
  }

  return (
    <div className="fixed inset-0 z-50 flex justify-end" role="dialog" aria-modal="true" aria-label="專案快覽">
      <div className="fixed inset-0 bg-black/35" onClick={onClose} aria-hidden="true" />

      <aside className="relative z-10 flex h-full w-full max-w-[30rem] flex-col border-l border-edge bg-panel shadow-2xl">
        {/* 頂部標題 */}
        <div className="flex items-center justify-between gap-2 border-b border-edge px-4 py-3">
          <div className="flex items-center gap-2 min-w-0">
            <FolderKanban size={16} className="text-accent shrink-0" aria-hidden="true" />
            <h2 className="text-sm font-semibold text-ink truncate">專案快覽</h2>
            {editable && (
              <span className="text-[10px] text-ink-faint shrink-0">· 自動儲存</span>
            )}
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenDetail(project.id, 'SCHEDULE');
              }}
              className="inline-flex items-center gap-1 rounded-md border border-accent/40 bg-accent/15 px-2.5 py-1 text-xs font-medium text-accent hover:bg-accent/25 transition-colors"
            >
              開啟詳情 <ArrowUpRight size={12} aria-hidden="true" />
            </button>
            <button
              type="button"
              aria-label="關閉專案快覽"
              onClick={onClose}
              className="p-1 rounded text-ink-faint hover:text-ink transition-colors"
            >
              <X size={16} />
            </button>
          </div>
        </div>

        {/* 主體區 */}
        <div className="flex-1 overflow-y-auto px-4 py-4 space-y-4">
          {/* 進度摘要卡 */}
          <div className="rounded-xl border border-edge bg-surface/50 p-3 space-y-2">
            <div className="flex items-center justify-between gap-2 text-xs">
              <span className="text-ink-muted">
                目前階段：<span className="font-semibold text-ink">{stageSummary.stage?.name ?? '—'}</span>
              </span>
              <span className="font-mono font-semibold text-ink tabular-nums">{progress}%</span>
            </div>
            <div className="h-1.5 bg-panel rounded-full overflow-hidden">
              <div
                className={`h-full rounded-full ${isClosed || progress === 100 ? 'bg-success' : overdueMilestones > 0 ? 'bg-warning' : 'bg-info'}`}
                style={{ width: `${progress}%` }}
              />
            </div>
            <div className="flex items-center justify-between gap-2 flex-wrap text-[11px] text-ink-faint">
              <span className="truncate">{stageSummary.next ? `Next: ${stageSummary.next}` : '無待辦里程碑'}</span>
              <div className="flex items-center gap-2 shrink-0">
                {overdueMilestones > 0 && (
                  <span className="rounded border border-danger/35 bg-danger/10 px-1.5 py-0.5 text-[10px] font-medium text-danger">
                    逾期 {overdueMilestones}
                  </span>
                )}
                {targetMp && (
                  <span className={`font-mono ${mpOverdue ? 'text-danger font-medium' : 'text-ink-muted'}`}>
                    MP {targetMp}
                  </span>
                )}
              </div>
            </div>
          </div>

          {/* 機種名稱 */}
          <div className="space-y-1">
            <label className="text-[11px] font-medium text-ink-faint block">機種名稱</label>
            <input
              aria-label="快覽機種名稱"
              disabled={!editable}
              value={project.name}
              onChange={(e) => patch({ name: e.target.value })}
              className="w-full h-8 bg-surface border border-edge rounded-lg px-2.5 text-sm font-medium text-ink outline-none focus:border-accent disabled:opacity-70"
            />
          </div>

          {/* 狀態快切 */}
          <div className="space-y-1">
            <label className="text-[11px] font-medium text-ink-faint block">狀態</label>
            <div className="grid grid-cols-4 gap-1.5">
              {STATUS_OPTIONS.map((st) => {
                const active = (project.status || '進行中') === st;
                return (
                  <button
                    key={st}
                    type="button"
                    disabled={!editable}
                    aria-pressed={active}
                    onClick={() => patch({ status: st })}
                    className={`h-8 rounded-lg border text-xs transition-colors disabled:opacity-60 ${
                      active
                        ? STATUS_ACTIVE_STYLE[st]
                        : 'border-edge bg-surface/50 text-ink-muted hover:text-ink'
                    }`}
                  >
                    {st}
                  </button>
                );
              })}
            </div>
          </div>

          {/* 主控 ＋ PCB板號 */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1">
              <label className="text-[11px] font-medium text-ink-faint block">主控/Other</label>
              <select
                aria-label="快覽所屬主控"
                disabled={!editable}
                value={project.programId ?? ''}
                onChange={(e) => patch({ programId: e.target.value || undefined })}
                className="w-full h-8 bg-surface border border-edge rounded-lg px-2 text-xs text-ink outline-none focus:border-accent disabled:opacity-70"
              >
                <option value="" className="bg-panel text-ink">未歸屬</option>
                {programs.map((pg) => (
                  <option key={pg.id} value={pg.id} className="bg-panel text-ink">{pg.name}</option>
                ))}
              </select>
            </div>
            <div className="space-y-1">
              <label className="text-[11px] font-medium text-ink-faint block">PCB板號</label>
              <input
                aria-label="快覽PCB板號"
                disabled={!editable}
                value={project.productLine}
                onChange={(e) => patch({ productLine: e.target.value })}
                placeholder="例：Q3010284EAE8E11F"
                className="w-full h-8 bg-surface border border-edge rounded-lg px-2.5 font-mono text-xs text-ink outline-none focus:border-accent disabled:opacity-70"
              />
            </div>
          </div>

          {/* 產品等級 ＋ 負責窗口 */}
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1">
              <label className="text-[11px] font-medium text-ink-faint block">產品等級</label>
              <input
                aria-label="快覽產品等級"
                disabled={!editable}
                value={project.grade}
                onChange={(e) => patch({ grade: e.target.value })}
                placeholder="DC / 工規 / 商規"
                className="w-full h-8 bg-surface border border-edge rounded-lg px-2.5 text-xs text-ink outline-none focus:border-accent disabled:opacity-70"
              />
            </div>
            <div className="space-y-1">
              <label className="text-[11px] font-medium text-ink-faint block">負責窗口</label>
              <input
                aria-label="快覽負責窗口"
                disabled={!editable}
                value={project.owner}
                onChange={(e) => patch({ owner: e.target.value })}
                placeholder="自由輸入"
                className="w-full h-8 bg-surface border border-edge rounded-lg px-2.5 text-xs text-ink outline-none focus:border-accent disabled:opacity-70"
              />
            </div>
          </div>

          {/* 專案備註 */}
          <div className="space-y-1">
            <label className="text-[11px] font-medium text-ink-faint block">客戶／專案備註</label>
            <textarea
              aria-label="快覽專案備註"
              disabled={!editable}
              rows={2}
              value={project.notes}
              onChange={(e) => patch({ notes: e.target.value })}
              placeholder="客戶名稱、特殊組態或重點說明..."
              className="w-full bg-surface border border-edge rounded-lg px-2.5 py-2 text-xs text-ink outline-none focus:border-accent resize-y disabled:opacity-70"
            />
          </div>

          {/* 關聯未完成待辦預覽 */}
          <div className="space-y-2 border-t border-edge/60 pt-3">
            <div className="flex items-center justify-between text-xs">
              <span className="font-semibold text-ink-subtle flex items-center gap-1.5">
                <CheckSquare size={13} className="text-accent" aria-hidden="true" />
                未完成待辦（{openTasks.length}）
              </span>
              {openTasks.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenDetail(project.id, 'TASKS');
                  }}
                  className="text-[11px] text-accent hover:underline"
                >
                  查看全部
                </button>
              )}
            </div>
            {openTasks.length === 0 ? (
              <p className="text-xs text-ink-faint">此專案目前沒有未完成待辦。</p>
            ) : (
              <ul className="space-y-1.5">
                {openTasks.slice(0, 3).map((t) => (
                  <li
                    key={t.id}
                    className="flex items-center justify-between gap-2 rounded-lg border border-edge/60 bg-surface/50 px-2.5 py-1.5 text-xs"
                  >
                    <span className="truncate text-ink-subtle">{t.title}</span>
                    <span className="shrink-0 font-mono text-[11px] text-ink-faint">
                      {t.dueDate ?? (t.waitingOn === 'other' ? '等對方' : '待我')}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>

        {/* 底部直達 4 分頁 */}
        <div className="border-t border-edge bg-surface/50 px-4 py-2.5">
          <div className="grid grid-cols-4 gap-1.5">
            {(
              [
                ['SCHEDULE', '排程', CalendarDays],
                ['TASKS', '任務', CheckSquare],
                ['NOTES', '備忘', FileText],
                ['SPEC', '規格', Table2],
              ] as const
            ).map(([tabId, label, Icon]) => (
              <button
                key={tabId}
                type="button"
                onClick={() => {
                  onClose();
                  onOpenDetail(project.id, tabId);
                }}
                className="flex items-center justify-center gap-1 rounded-lg border border-edge bg-panel py-1.5 text-xs text-ink-subtle hover:border-accent/45 hover:text-accent transition-colors"
              >
                <Icon size={12} aria-hidden="true" />
                {label}
              </button>
            ))}
          </div>
        </div>
      </aside>
    </div>
  );
}
