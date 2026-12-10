import { useEffect, useRef, useState } from 'react';
import { BookOpen, CheckSquare, FileText, FolderKanban, Package, Search, X } from 'lucide-react';
import type { KnowledgeCategory, KnowledgeNote, Note, Program, Project, SampleLot, Task } from '../../types';
import { globalSearch, type SearchResult, type SearchResultKind } from '../../services/search';
import type { ViewState } from '../../App';
import type { ProjectDetailTab } from '../projects/ProjectDetail';

interface SearchModalProps {
  projects: Project[];
  programs: Program[];
  tasks: Task[];
  notes: Note[];
  knowledgeNotes: KnowledgeNote[];
  knowledgeCategories: KnowledgeCategory[];
  samples?: SampleLot[];
  onClose: () => void;
  onNavigate: (view: ViewState) => void;
  onOpenProject: (id: string, tab?: ProjectDetailTab) => void;
}

const KIND_ICON: Record<SearchResultKind, typeof FolderKanban> = {
  project: FolderKanban,
  task: CheckSquare,
  note: FileText,
  knowledge: BookOpen,
  sample: Package,
};

const KIND_LABEL: Record<SearchResultKind, string> = {
  project: '專案',
  task: '待辦',
  note: '備忘',
  knowledge: '知識庫',
  sample: '樣品',
};

export default function SearchModal({
  projects, programs, tasks, notes, knowledgeNotes, knowledgeCategories, samples,
  onClose, onNavigate, onOpenProject,
}: SearchModalProps) {
  const [query, setQuery] = useState('');
  const [activeIdx, setActiveIdx] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const activeRef = useRef<HTMLButtonElement>(null);

  const results = globalSearch(query, { projects, programs, tasks, notes, knowledgeNotes, knowledgeCategories, samples });

  useEffect(() => { inputRef.current?.focus(); }, []);
  useEffect(() => { setActiveIdx(0); }, [query]);
  useEffect(() => { activeRef.current?.scrollIntoView({ block: 'nearest' }); }, [activeIdx]);

  function handleSelect(r: SearchResult) {
    onClose();
    switch (r.kind) {
      case 'project': onOpenProject(r.id); break;
      case 'task':    onNavigate('TASKS'); break;
      case 'note':    if (r.projectId) onOpenProject(r.projectId, 'NOTES'); break;
      case 'knowledge': onNavigate('KNOWLEDGE_BASE'); break;
      case 'sample':  onNavigate('SAMPLES'); break;
    }
  }

  function handleKeyDown(e: React.KeyboardEvent) {
    if (e.key === 'Escape') { onClose(); return; }
    if (results.length === 0) return;
    if (e.key === 'ArrowDown') { e.preventDefault(); setActiveIdx((i) => Math.min(i + 1, results.length - 1)); }
    if (e.key === 'ArrowUp')   { e.preventDefault(); setActiveIdx((i) => Math.max(i - 1, 0)); }
    if (e.key === 'Enter' && results[activeIdx]) handleSelect(results[activeIdx]);
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center pt-20 bg-canvas/80 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg bg-panel border border-edge rounded-xl shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* 搜尋輸入列 */}
        <div className="flex items-center gap-3 px-4 py-3 border-b border-edge">
          <Search size={18} className="text-ink-faint shrink-0" />
          <input
            ref={inputRef}
            className="flex-1 bg-transparent outline-none text-base placeholder:text-ink-faint"
            placeholder="搜尋專案、樣品（BOM/領料單號）、待辦、備忘、知識庫..."
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={handleKeyDown}
          />
          {query && (
            <button onClick={() => setQuery('')} className="text-ink-faint hover:text-ink-subtle">
              <X size={15} />
            </button>
          )}
        </div>

        {/* 結果列表 */}
        <div className="max-h-80 overflow-y-auto">
          {!query.trim() && (
            <p className="text-ink-faint text-xs text-center py-8">輸入關鍵字開始搜尋</p>
          )}
          {query.trim() && results.length === 0 && (
            <p className="text-ink-faint text-sm text-center py-8">找不到「{query}」的相關結果</p>
          )}
          {results.map((r, i) => {
            const Icon = KIND_ICON[r.kind];
            const isActive = i === activeIdx;
            return (
              <button
                key={`${r.kind}-${r.id}`}
                ref={isActive ? activeRef : undefined}
                className={`w-full flex items-center gap-3 px-4 py-2.5 text-left transition-colors ${isActive ? 'bg-surface' : 'hover:bg-surface/60'}`}
                onClick={() => handleSelect(r)}
                onMouseEnter={() => setActiveIdx(i)}
              >
                <Icon size={15} className="text-ink-faint shrink-0" />
                <div className="flex-1 min-w-0">
                  <p className="text-sm truncate">{r.title}</p>
                  <p className="text-xs text-ink-faint truncate">{r.subtitle}</p>
                </div>
                <span className="text-xs text-ink-faint shrink-0 bg-surface px-1.5 py-0.5 rounded">
                  {KIND_LABEL[r.kind]}
                </span>
              </button>
            );
          })}
        </div>

        {/* 快捷鍵提示 */}
        <div className="px-4 py-2 border-t border-edge flex items-center gap-4 text-xs text-ink-faint">
          <span>↑↓ 移動</span>
          <span>Enter 開啟</span>
          <span>Esc 關閉</span>
        </div>
      </div>
    </div>
  );
}
