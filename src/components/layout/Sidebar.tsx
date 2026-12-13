import { useEffect, useState } from 'react';
import {
  BookOpen,
  CalendarDays,
  CheckSquare,
  ClockIcon,
  FileStack,
  FolderKanban,
  HelpCircle,
  LayoutDashboard,
  Package,
  PanelLeftClose,
  PanelLeftOpen,
  Search,
  Settings as SettingsIcon,
  Table,
} from 'lucide-react';
import type { ViewState } from '../../App';
import { APP_VERSION } from '../../services/appMeta';
import { BACKUP_META_CHANGE_EVENT } from '../../services/backup';
import { getBackupHealthStatus, type BackupHealthStatus } from '../../services/autoBackup';
import ThemeToggle from './ThemeToggle';

interface NavItem {
  view: ViewState;
  label: string;
  icon: typeof LayoutDashboard;
}

const MAIN_NAV_ITEMS: NavItem[] = [
  { view: 'DASHBOARD',      label: 'Dashboard', icon: LayoutDashboard },
  { view: 'PROJECTS',       label: '專案',       icon: FolderKanban },
  { view: 'SPEC_MATRIX',    label: '專案總表',    icon: Table },
  { view: 'SAMPLES',        label: '樣品管理',    icon: Package },
  { view: 'TASKS',          label: '待辦事項',    icon: CheckSquare },
  { view: 'CALENDAR',       label: '行事曆',      icon: CalendarDays },
  { view: 'KNOWLEDGE_BASE', label: '知識庫',      icon: BookOpen },
];

const MANAGE_NAV_ITEMS: NavItem[] = [
  { view: 'TEMPLATE_MANAGER', label: '範本管理', icon: FileStack },
  { view: 'SETTINGS',         label: '設定',    icon: SettingsIcon },
];

const SIDEBAR_STORAGE_KEY = 'pe-pm:sidebarCollapsed';

function loadCollapsed(): boolean {
  try {
    return localStorage.getItem(SIDEBAR_STORAGE_KEY) === '1';
  } catch {
    return false;
  }
}

interface SidebarProps {
  currentView: ViewState;
  onNavigate: (view: ViewState) => void;
  onOpenSearch: () => void;
}

export default function Sidebar({ currentView, onNavigate, onOpenSearch }: SidebarProps) {
  const [collapsed, setCollapsed] = useState<boolean>(loadCollapsed);
  const [backupHealth, setBackupHealth] = useState<BackupHealthStatus | null>(null);

  useEffect(() => {
    let active = true;
    async function refreshHealth() {
      const status = await getBackupHealthStatus();
      if (active) setBackupHealth(status);
    }
    void refreshHealth();
    const onMetaChange = () => { void refreshHealth(); };
    window.addEventListener(BACKUP_META_CHANGE_EVENT, onMetaChange);
    return () => {
      active = false;
      window.removeEventListener(BACKUP_META_CHANGE_EVENT, onMetaChange);
    };
  }, [currentView]);

  function toggleCollapsed() {
    setCollapsed((prev) => {
      const next = !prev;
      try { localStorage.setItem(SIDEBAR_STORAGE_KEY, next ? '1' : '0'); } catch { /* optional */ }
      return next;
    });
  }

  return (
    <aside
      className={`${collapsed ? 'w-16 p-2.5' : 'w-56 p-4'} shrink-0 bg-sidebar border-r border-edge h-screen sticky top-0 flex flex-col transition-[width] duration-150`}
    >
      <div className={`flex items-center gap-1 mb-4 ${collapsed ? 'justify-center' : 'justify-between px-1'}`}>
        {!collapsed && <div className="text-[15px] font-bold tracking-tight whitespace-nowrap">PE Project Manager</div>}
        <button
          type="button"
          onClick={toggleCollapsed}
          aria-label={collapsed ? '展開側邊欄' : '收合側邊欄'}
          title={collapsed ? '展開側邊欄' : '收合側邊欄'}
          className="text-ink-muted hover:text-ink hover:bg-surface p-1.5 rounded-lg transition-colors shrink-0"
        >
          {collapsed ? <PanelLeftOpen size={17} /> : <PanelLeftClose size={17} />}
        </button>
      </div>

      {/* 搜尋 */}
      <button
        onClick={onOpenSearch}
        title="全域搜尋 (Ctrl+K)"
        aria-label="全域搜尋"
        className={`w-full flex items-center ${collapsed ? 'justify-center px-0 py-2' : 'gap-2 px-3 py-1.5'} mb-4 rounded-lg bg-surface text-ink-muted hover:bg-raised hover:text-ink text-sm transition-colors`}
      >
        <Search size={15} />
        {!collapsed && (
          <>
            <span className="flex-1 text-left">搜尋...</span>
            <kbd className="text-xs bg-raised px-1.5 py-0.5 rounded text-ink-faint">⌃K</kbd>
          </>
        )}
      </button>

      <nav className="flex-1 overflow-y-auto">
        <div className="space-y-1">
          {MAIN_NAV_ITEMS.map(({ view, label, icon: Icon }) => {
            const active = currentView === view;
            return (
              <button
                key={view}
                onClick={() => onNavigate(view)}
                title={collapsed ? label : undefined}
                aria-label={label}
                className={`w-full flex items-center ${collapsed ? 'justify-center px-0 py-2' : 'gap-3 px-3 py-2'} rounded-lg text-sm transition-colors ${
                  active ? 'bg-accent/20 text-accent' : 'text-ink-subtle hover:bg-surface'
                }`}
              >
                <Icon size={18} className="shrink-0" />
                {!collapsed && <span className="truncate">{label}</span>}
              </button>
            );
          })}
        </div>

        <div className="my-3 border-t border-edge/70 pt-3 space-y-1">
          {MANAGE_NAV_ITEMS.map(({ view, label, icon: Icon }) => {
            const active = currentView === view;
            const showBackupDot = view === 'SETTINGS' && !!backupHealth?.needsAttention;
            const dotTitle = showBackupDot ? backupHealth!.reasons.join('；') : undefined;
            const dotColor = backupHealth?.level === 'danger' ? 'bg-danger' : 'bg-warning';
            return (
              <button
                key={view}
                onClick={() => onNavigate(view)}
                title={dotTitle ? `${label}（${dotTitle}）` : collapsed ? label : undefined}
                aria-label={dotTitle ? `${label}：${dotTitle}` : label}
                className={`relative w-full flex items-center ${collapsed ? 'justify-center px-0 py-2' : 'gap-3 px-3 py-2'} rounded-lg text-sm transition-colors ${
                  active ? 'bg-accent/20 text-accent' : 'text-ink-subtle hover:bg-surface'
                }`}
              >
                <Icon size={18} className="shrink-0" />
                {!collapsed && <span className="truncate flex-1 text-left">{label}</span>}
                {showBackupDot && (
                  <span
                    aria-hidden="true"
                    className={`${dotColor} w-2 h-2 rounded-full shrink-0 ${
                      collapsed ? 'absolute top-1.5 right-2.5' : ''
                    }`}
                  />
                )}
              </button>
            );
          })}
        </div>
      </nav>

      {/* 操作說明與版本記錄 — 固定在底部 */}
      <div className="mt-4 border-t border-edge pt-3 space-y-1">
        <ThemeToggle compact={collapsed} />
        <button
          onClick={() => onNavigate('USER_GUIDE')}
          title={collapsed ? '操作說明' : undefined}
          aria-label="操作說明"
          className={`w-full flex items-center ${collapsed ? 'justify-center px-0 py-2' : 'gap-3 px-3 py-2'} rounded-lg text-sm transition-colors ${
            currentView === 'USER_GUIDE' ? 'bg-accent/20 text-accent' : 'text-ink-faint hover:bg-surface hover:text-ink-subtle'
          }`}
        >
          <HelpCircle size={16} className="shrink-0" />
          {!collapsed && <span className="flex-1 text-left">操作說明</span>}
        </button>
        <button
          onClick={() => onNavigate('CHANGELOG')}
          title={collapsed ? `版本記錄 ${APP_VERSION}` : undefined}
          aria-label="版本記錄"
          className={`w-full flex items-center ${collapsed ? 'justify-center px-0 py-2' : 'gap-3 px-3 py-2'} rounded-lg text-sm transition-colors ${
            currentView === 'CHANGELOG' ? 'bg-accent/20 text-accent' : 'text-ink-faint hover:bg-surface hover:text-ink-subtle'
          }`}
        >
          <ClockIcon size={16} className="shrink-0" />
          {!collapsed && (
            <>
              <span className="flex-1 text-left">版本記錄</span>
              <span className="text-xs font-mono text-ink-faint">{APP_VERSION}</span>
            </>
          )}
        </button>
      </div>
    </aside>
  );
}
