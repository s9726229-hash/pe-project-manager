import { BookOpen, CalendarDays, CheckSquare, ClockIcon, FileStack, FolderKanban, LayoutDashboard, Search, Settings as SettingsIcon, Table, Table2 } from 'lucide-react';
import type { ViewState } from '../../App';
import ThemeToggle from './ThemeToggle';

interface NavItem {
  view: ViewState;
  label: string;
  icon: typeof LayoutDashboard;
}

const NAV_ITEMS: NavItem[] = [
  { view: 'DASHBOARD',        label: 'Dashboard', icon: LayoutDashboard },
  { view: 'PROJECTS',         label: '專案',       icon: FolderKanban },
  { view: 'SPEC_MATRIX',      label: '專案總表',    icon: Table },
  { view: 'TASKS',            label: '待辦事項',    icon: CheckSquare },
  { view: 'CALENDAR',         label: '行事曆',      icon: CalendarDays },
  { view: 'KNOWLEDGE_BASE',   label: '知識庫',      icon: BookOpen },
  { view: 'TEMPLATE_MANAGER', label: '範本管理',    icon: FileStack },
  { view: 'SPEC_FIELDS',      label: '規格欄位',    icon: Table2 },
  { view: 'SETTINGS',         label: '設定',        icon: SettingsIcon },
];

interface SidebarProps {
  currentView: ViewState;
  onNavigate: (view: ViewState) => void;
  onOpenSearch: () => void;
}

export default function Sidebar({ currentView, onNavigate, onOpenSearch }: SidebarProps) {
  return (
    <aside className="w-56 shrink-0 bg-sidebar border-r border-edge h-screen sticky top-0 flex flex-col p-4">
      <div className="text-lg font-bold mb-4 px-2">PE Project Manager</div>

      {/* 搜尋 */}
      <button
        onClick={onOpenSearch}
        className="w-full flex items-center gap-2 px-3 py-1.5 mb-4 rounded-lg bg-surface text-ink-muted hover:bg-raised hover:text-ink text-sm transition-colors"
      >
        <Search size={14} />
        <span className="flex-1 text-left">搜尋...</span>
        <kbd className="text-xs bg-raised px-1.5 py-0.5 rounded text-ink-faint">⌃K</kbd>
      </button>

      <nav className="space-y-1 flex-1 overflow-y-auto">
        {NAV_ITEMS.map(({ view, label, icon: Icon }) => {
          const active = currentView === view;
          return (
            <button
              key={view}
              onClick={() => onNavigate(view)}
              className={`w-full flex items-center gap-3 px-3 py-2 rounded-lg text-sm transition-colors ${
                active ? 'bg-accent/20 text-accent' : 'text-ink-subtle hover:bg-surface'
              }`}
            >
              <Icon size={18} />
              {label}
            </button>
          );
        })}
      </nav>

      {/* 版本記錄 — 固定在底部 */}
      <div className="mt-4 border-t border-edge pt-3">
        <ThemeToggle />
        <button
          onClick={() => onNavigate('CHANGELOG')}
          className={`w-full flex items-center gap-3 px-3 py-2 rounded-lg text-sm transition-colors ${
            currentView === 'CHANGELOG' ? 'bg-accent/20 text-accent' : 'text-ink-faint hover:bg-surface hover:text-ink-subtle'
          }`}
        >
          <ClockIcon size={16} />
          <span className="flex-1 text-left">版本記錄</span>
          <span className="text-xs font-mono text-ink-faint">v1.5</span>
        </button>
      </div>
    </aside>
  );
}
