import { useEffect, useRef, useState } from 'react';
import {
  ChevronDown,
  ChevronRight,
  ChevronsDownUp,
  ChevronsUpDown,
  ChevronUp,
  Folder,
  FolderCog,
  FolderOpen,
  Pin,
  Plus,
  Search,
  Table2,
  Trash2,
  Undo2,
  X,
} from 'lucide-react';
import type { useKnowledge } from '../hooks/useKnowledge';
import type { KnowledgeNote } from '../types';
import { extractPreviewText, hasHtmlTable } from '../services/richText';

import RichTextEditor from '../components/common/RichTextEditor';

interface KnowledgeBaseProps {
  knowledgeApi: ReturnType<typeof useKnowledge>;
}

function formatDateTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso.slice(0, 16).replace('T', ' ');
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  return `${y}/${m}/${day} ${hh}:${mm}`;
}

export default function KnowledgeBase({ knowledgeApi }: KnowledgeBaseProps) {
  const {
    categories,
    notes,
    addCategory,
    renameCategory,
    moveCategory,
    deleteCategory,
    addNote,
    updateNote,
    deleteNote,
    restoreNote,
  } = knowledgeApi;

  const [selectedNoteId, setSelectedNoteId] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [collapsedCatIds, setCollapsedCatIds] = useState<Set<string>>(() => new Set());
  const [managingCategories, setManagingCategories] = useState(false);
  const [newCategoryName, setNewCategoryName] = useState('');
  const [confirmDeleteCatId, setConfirmDeleteCatId] = useState<string | null>(null);
  const [reassignTargetId, setReassignTargetId] = useState<string>('');
  const [confirmDeleteNoteId, setConfirmDeleteNoteId] = useState<string | null>(null);
  const [recentlyDeletedNote, setRecentlyDeletedNote] = useState<KnowledgeNote | null>(null);
  const deleteToastTimerRef = useRef<number | null>(null);
  const titleInputRef = useRef<HTMLInputElement>(null);
  const [focusTitle, setFocusTitle] = useState(false);

  const trimmedQuery = searchQuery.trim().toLowerCase();
  const categoryNameById = new Map(categories.map((c) => [c.id, c.name]));

  // 依關鍵字跨全部分類過濾（標題、內文、分類名皆可搜）
  const filteredNotes = trimmedQuery
    ? notes.filter((n) => {
        const title = (n.title ?? '').toLowerCase();
        const body = extractPreviewText(n.content).toLowerCase();
        const catName = (categoryNameById.get(n.categoryId) ?? '').toLowerCase();
        return title.includes(trimmedQuery) || body.includes(trimmedQuery) || catName.includes(trimmedQuery);
      })
    : notes;

  const pinnedNotes = filteredNotes.filter((n) => n.pinned);

  // 確保目前選中的筆記存在；否則優先選第一則（優先置頂，否則照分類順序第一則）
  const orderedAllNotes: KnowledgeNote[] = [
    ...categories.flatMap((c) => notes.filter((n) => n.categoryId === c.id)),
    ...notes.filter((n) => !categoryNameById.has(n.categoryId)),
  ];
  const selectedNote =
    notes.find((n) => n.id === selectedNoteId) ??
    pinnedNotes[0] ??
    filteredNotes[0] ??
    orderedAllNotes[0] ??
    null;

  const normalizedCatCounts = new Map<string, number>();
  for (const c of categories) {
    const key = c.name.trim().toLowerCase();
    normalizedCatCounts.set(key, (normalizedCatCounts.get(key) ?? 0) + 1);
  }
  const duplicateNewCat =
    !!newCategoryName.trim() && normalizedCatCounts.has(newCategoryName.trim().toLowerCase());

  const allCollapsed = categories.length > 0 && categories.every((c) => collapsedCatIds.has(c.id));

  useEffect(() => {
    if (focusTitle) {
      titleInputRef.current?.select();
      setFocusTitle(false);
    }
  }, [focusTitle, selectedNoteId]);

  function toggleCategoryCollapse(id: string) {
    setCollapsedCatIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function handleToggleAllCategories() {
    if (allCollapsed) {
      setCollapsedCatIds(new Set());
    } else {
      setCollapsedCatIds(new Set(categories.map((c) => c.id)));
    }
  }

  function handleAddCategorySubmit() {
    if (!newCategoryName.trim() || duplicateNewCat) return;
    addCategory(newCategoryName.trim());
    setNewCategoryName('');
  }

  function handleStartDeleteCategory(catId: string) {
    setConfirmDeleteCatId(catId);
    const fallback = categories.find((c) => c.id !== catId);
    setReassignTargetId(fallback?.id ?? '');
  }

  function handleConfirmDeleteCategory(catId: string) {
    const noteCount = notes.filter((n) => n.categoryId === catId).length;
    const target = noteCount > 0 && reassignTargetId ? reassignTargetId : undefined;
    deleteCategory(catId, target);
    setConfirmDeleteCatId(null);
    setReassignTargetId('');
  }

  function handleCreateNote(targetCategoryId?: string) {
    const catId = targetCategoryId ?? selectedNote?.categoryId ?? categories[0]?.id;
    if (!catId) return;
    const id = addNote(catId, '', '');
    setCollapsedCatIds((prev) => {
      const next = new Set(prev);
      next.delete(catId);
      return next;
    });
    setSelectedNoteId(id);
    setConfirmDeleteNoteId(null);
    setFocusTitle(true);
  }

  useEffect(() => {
    return () => {
      if (deleteToastTimerRef.current !== null) window.clearTimeout(deleteToastTimerRef.current);
    };
  }, []);

  function handleDeleteNote(id: string) {
    const target = notes.find((n) => n.id === id) ?? null;
    deleteNote(id);
    setConfirmDeleteNoteId(null);
    if (selectedNoteId === id) setSelectedNoteId(null);

    if (target) {
      if (deleteToastTimerRef.current !== null) window.clearTimeout(deleteToastTimerRef.current);
      setRecentlyDeletedNote(target);
      deleteToastTimerRef.current = window.setTimeout(() => {
        setRecentlyDeletedNote(null);
        deleteToastTimerRef.current = null;
      }, 6000);
    }
  }

  function handleRestoreDeletedNote() {
    if (!recentlyDeletedNote) return;
    if (deleteToastTimerRef.current !== null) {
      window.clearTimeout(deleteToastTimerRef.current);
      deleteToastTimerRef.current = null;
    }
    restoreNote?.(recentlyDeletedNote);
    setCollapsedCatIds((prev) => {
      const next = new Set(prev);
      next.delete(recentlyDeletedNote.categoryId);
      return next;
    });
    setSelectedNoteId(recentlyDeletedNote.id);
    setRecentlyDeletedNote(null);
  }

  function handleMoveNoteCategory(note: KnowledgeNote, nextCategoryId: string) {
    if (!nextCategoryId || nextCategoryId === note.categoryId) return;
    updateNote(note.id, { categoryId: nextCategoryId });
    setCollapsedCatIds((prev) => {
      const next = new Set(prev);
      next.delete(nextCategoryId);
      return next;
    });
  }

  function renderNoteItem(n: KnowledgeNote, showCategoryTag = false) {
    const isActive = selectedNote?.id === n.id;
    const isDraftEmpty = (!n.title || n.title === '（新筆記）') && !n.content;
    const hasTable = hasHtmlTable(n.content);
    const preview = extractPreviewText(n.content).slice(0, 48);
    const catName = showCategoryTag ? categoryNameById.get(n.categoryId) : undefined;

    return (
      <button
        key={`${showCategoryTag ? 'pin-' : ''}${n.id}`}
        type="button"
        onClick={() => {
          setSelectedNoteId(n.id);
          setConfirmDeleteNoteId(null);
        }}
        className={`w-full text-left rounded-md px-2.5 py-1.5 transition-colors ${
          isActive
            ? 'bg-accent/15 text-accent ring-1 ring-inset ring-accent/30'
            : 'text-ink-muted hover:bg-surface/70 hover:text-ink-subtle'
        }`}
      >
        <div className="flex items-center gap-1.5 min-w-0">
          <span
            className={`text-xs truncate flex-1 ${
              isActive ? 'font-semibold text-accent' : 'font-normal text-ink-muted'
            }`}
          >
            {n.title && n.title !== '（新筆記）' ? n.title : '（無標題）'}
          </span>
          {hasTable && (
            <Table2 size={11} className="text-ink-faint shrink-0" aria-label="含表格" />
          )}
          {n.pinned && !showCategoryTag && (
            <Pin size={10} className="text-warning shrink-0" aria-label="已置頂" />
          )}
          {isDraftEmpty && (
            <span className="text-[10px] text-warning shrink-0">未填</span>
          )}
        </div>
        {(catName || preview) && (
          <div className="mt-0.5 flex items-center gap-1.5 text-[10px] text-ink-faint/80 min-w-0">
            {catName && (
              <span className="shrink-0 rounded bg-surface px-1 text-[10px] text-ink-muted">
                {catName}
              </span>
            )}
            <span className="truncate">{preview || (hasTable ? '表格內容' : '')}</span>
          </div>
        )}
      </button>
    );
  }

  return (
    <div className="flex flex-col h-full">
      {/* 頂部標題與控制列（對齊專案頁與總表） */}
      <div className="mb-4 flex items-center justify-between gap-3 flex-wrap">
        <div className="flex items-baseline gap-2.5">
          <h1 className="text-2xl font-semibold">知識庫</h1>
          <span className="text-xs text-ink-faint tabular-nums">
            {notes.length} 則 · {categories.length} 分類
          </span>
        </div>
        <div className="flex items-center gap-2.5 flex-wrap">
          <button
            type="button"
            onClick={() => {
              setManagingCategories((v) => !v);
              setConfirmDeleteCatId(null);
            }}
            className={`flex items-center gap-1.5 text-sm rounded-lg px-3 py-1.5 border transition-colors ${
              managingCategories
                ? 'bg-accent/15 border-accent/40 text-accent'
                : 'bg-surface border-edge text-ink-subtle hover:text-ink'
            }`}
          >
            <FolderCog size={15} aria-hidden="true" /> 管理分類
          </button>
          <button
            type="button"
            onClick={() => handleCreateNote()}
            disabled={categories.length === 0}
            className="flex items-center gap-1 text-sm bg-accent text-canvas hover:bg-accent/80 disabled:opacity-40 rounded-lg px-3 py-1.5"
          >
            <Plus size={16} /> 新增筆記
          </button>
        </div>
      </div>

      {/* 內嵌分類管理面板（同「管理主控/Other」「管理欄位」） */}
      {managingCategories && (
        <section className="mb-4 p-4 rounded-xl border border-edge bg-panel/60 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-3 flex-wrap">
              <h2 className="text-sm font-semibold text-ink-subtle">知識庫分類管理</h2>
              <span className="text-xs text-ink-faint">
                可新增、改名、調順序或刪除分類；刪除時可將底下筆記安全移轉至其他分類。
              </span>
            </div>
            <button
              type="button"
              aria-label="關閉分類管理"
              onClick={() => {
                setManagingCategories(false);
                setConfirmDeleteCatId(null);
              }}
              className="text-ink-faint hover:text-ink p-1 rounded transition-colors shrink-0"
            >
              <X size={15} />
            </button>
          </div>

          {categories.length === 0 ? (
            <p className="text-xs text-ink-faint">目前尚未建立任何分類，請由下方新增。</p>
          ) : (
            <div className="max-h-64 overflow-y-auto space-y-1.5 pr-1">
              {categories.map((c, idx) => {
                const noteCount = notes.filter((n) => n.categoryId === c.id).length;
                const confirming = confirmDeleteCatId === c.id;
                const otherCats = categories.filter((other) => other.id !== c.id);
                const isDuplicate = (normalizedCatCounts.get(c.name.trim().toLowerCase()) ?? 0) > 1;
                return (
                  <div key={c.id} className="bg-surface/60 rounded-lg px-3 py-2 space-y-2">
                    <div className="flex items-center gap-2">
                      <div className="flex flex-col shrink-0">
                        <button
                          type="button"
                          aria-label={`上移分類 ${c.name}`}
                          onClick={() => moveCategory(c.id, 'up')}
                          disabled={idx === 0}
                          className="text-ink-faint hover:text-ink disabled:opacity-20"
                        >
                          <ChevronUp size={13} />
                        </button>
                        <button
                          type="button"
                          aria-label={`下移分類 ${c.name}`}
                          onClick={() => moveCategory(c.id, 'down')}
                          disabled={idx === categories.length - 1}
                          className="text-ink-faint hover:text-ink disabled:opacity-20"
                        >
                          <ChevronDown size={13} />
                        </button>
                      </div>

                      <input
                        aria-label={`分類名稱 ${c.name}`}
                        className="flex-1 min-w-0 bg-transparent text-sm text-ink outline-none border-b border-transparent focus:border-accent"
                        value={c.name}
                        onChange={(e) => renameCategory(c.id, e.target.value)}
                      />

                      {isDuplicate && (
                        <span className="text-[11px] px-1.5 py-0.5 rounded bg-warning/15 text-warning shrink-0">
                          重複名稱
                        </span>
                      )}

                      <span className="text-xs text-ink-faint shrink-0 tabular-nums">{noteCount} 則</span>

                      {!confirming && (
                        <button
                          type="button"
                          aria-label={`刪除分類 ${c.name}`}
                          onClick={() => handleStartDeleteCategory(c.id)}
                          className="text-ink-faint hover:text-danger p-1 shrink-0"
                        >
                          <Trash2 size={14} />
                        </button>
                      )}
                    </div>

                    {confirming && (
                      <div className="flex items-center justify-between gap-2 flex-wrap border-t border-edge/60 pt-2 text-xs">
                        {noteCount > 0 && otherCats.length > 0 ? (
                          <label className="flex items-center gap-2 text-ink-muted">
                            將 {noteCount} 則筆記移至
                            <select
                              aria-label="移轉目標分類"
                              value={reassignTargetId}
                              onChange={(e) => setReassignTargetId(e.target.value)}
                              className="bg-panel border border-edge rounded px-2 py-0.5 text-xs text-ink outline-none"
                            >
                              {otherCats.map((other) => (
                                <option key={other.id} value={other.id} className="bg-panel text-ink">
                                  {other.name}
                                </option>
                              ))}
                            </select>
                          </label>
                        ) : (
                          <span className="text-danger">
                            {noteCount > 0
                              ? `確認刪除此分類與底下 ${noteCount} 則筆記？（無其他分類可移轉）`
                              : '確認刪除此空分類？'}
                          </span>
                        )}
                        <div className="flex items-center gap-2 shrink-0">
                          <button
                            type="button"
                            onClick={() => handleConfirmDeleteCategory(c.id)}
                            className="text-danger font-medium hover:underline"
                          >
                            確認刪除
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteCatId(null)}
                            className="text-ink-faint hover:text-ink-subtle"
                          >
                            取消
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}

          <div className="space-y-1 pt-1">
            <div className="flex items-center gap-2">
              <input
                aria-label="新分類名稱"
                className="flex-1 max-w-xs bg-surface border border-edge rounded-lg px-2.5 py-1.5 text-xs text-ink outline-none focus:border-accent"
                placeholder="新分類名稱..."
                value={newCategoryName}
                onChange={(e) => setNewCategoryName(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && handleAddCategorySubmit()}
              />
              <button
                type="button"
                onClick={handleAddCategorySubmit}
                disabled={!newCategoryName.trim() || duplicateNewCat}
                className="flex items-center gap-1 text-xs px-3 py-1.5 rounded-lg bg-accent/20 border border-accent/40 text-accent hover:bg-accent/30 disabled:opacity-40"
              >
                <Plus size={13} /> 新增分類
              </button>
            </div>
            {duplicateNewCat && (
              <p className="text-[11px] text-warning">此分類名稱已存在，請輸入不同名稱。</p>
            )}
          </div>
        </section>
      )}

      {/* 方案 A 主工作區：左側分類樹狀目錄 ＋ 右側寬編輯器 */}
      <div className="flex gap-4 flex-1 min-h-[540px] h-[calc(100vh-8.5rem)]">
        {/* 左側目錄欄 */}
        <aside className="w-72 shrink-0 flex flex-col bg-panel/60 border border-edge rounded-xl overflow-hidden">
          {/* 跨全部分類即時搜尋 ＋ 全展開／全收合 */}
          <div className="flex items-center gap-1.5 p-2.5 border-b border-edge shrink-0">
            <div className="flex flex-1 min-w-0 items-center gap-1.5 rounded-lg border border-edge bg-surface px-2.5 py-1.5">
              <Search size={13} className="text-ink-faint shrink-0" aria-hidden="true" />
              <input
                aria-label="搜尋知識庫筆記"
                className="w-full min-w-0 bg-transparent text-xs text-ink placeholder:text-ink-faint outline-none"
                placeholder="搜尋標題或內容..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
              />
              {searchQuery && (
                <button
                  type="button"
                  aria-label="清除搜尋"
                  onClick={() => setSearchQuery('')}
                  className="text-ink-faint hover:text-ink shrink-0"
                >
                  <X size={12} />
                </button>
              )}
            </div>
            {categories.length > 0 && !trimmedQuery && (
              <button
                type="button"
                onClick={handleToggleAllCategories}
                title={allCollapsed ? '全部展開' : '全部收合'}
                aria-label={allCollapsed ? '全部展開分類' : '全部收合分類'}
                className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-edge bg-surface text-ink-muted hover:text-ink transition-colors"
              >
                {allCollapsed ? <ChevronsUpDown size={13} /> : <ChevronsDownUp size={13} />}
              </button>
            )}
          </div>

          {/* 樹狀分類＋筆記捲動區 */}
          <div className="flex-1 overflow-y-auto p-2 space-y-2.5">
            {/* 常用置頂區 */}
            {pinnedNotes.length > 0 && (
              <div className="rounded-lg border border-warning/25 bg-warning/5 p-1.5 space-y-1">
                <div className="flex items-center gap-1.5 px-1.5 py-0.5 text-xs font-semibold text-warning">
                  <Pin size={12} aria-hidden="true" />
                  <span>常用置頂</span>
                  <span className="ml-auto rounded-full bg-warning/15 px-1.5 text-[10px] font-mono tabular-nums">
                    {pinnedNotes.length}
                  </span>
                </div>
                <div className="space-y-0.5">
                  {pinnedNotes.map((n) => renderNoteItem(n, true))}
                </div>
              </div>
            )}

            {/* 分類折疊樹 */}
            {trimmedQuery && filteredNotes.length === 0 ? (
              <p className="text-xs text-ink-faint text-center py-8 px-4">
                找不到符合「{searchQuery.trim()}」的筆記。
              </p>
            ) : categories.length === 0 ? (
              <p className="text-xs text-ink-faint text-center py-8 px-4">
                尚未建立分類，請點右上角「管理分類」新增。
              </p>
            ) : (
              categories.map((cat) => {
                const catNotes = filteredNotes.filter((n) => n.categoryId === cat.id);
                if (trimmedQuery && catNotes.length === 0) return null;
                const isCollapsed = !trimmedQuery && collapsedCatIds.has(cat.id);
                const hasSelectedNote = !!selectedNote && catNotes.some((n) => n.id === selectedNote.id);

                return (
                  <div key={cat.id} className="space-y-1">
                    {/* 主層級：分類標頭 */}
                    <div
                      className={`group/cat flex items-center gap-1 rounded-lg px-2 py-1.5 transition-colors ${
                        hasSelectedNote
                          ? 'bg-surface border border-edge/90'
                          : 'bg-surface/55 border border-transparent hover:bg-surface/85'
                      }`}
                    >
                      <button
                        type="button"
                        aria-expanded={!isCollapsed}
                        onClick={() => toggleCategoryCollapse(cat.id)}
                        className="flex flex-1 min-w-0 items-center gap-1.5 text-left"
                      >
                        {isCollapsed ? (
                          <ChevronRight size={13} className="text-ink-muted shrink-0" />
                        ) : (
                          <ChevronDown size={13} className="text-ink-muted shrink-0" />
                        )}
                        {isCollapsed ? (
                          <Folder size={13} className="text-accent/70 shrink-0" aria-hidden="true" />
                        ) : (
                          <FolderOpen size={13} className="text-accent shrink-0" aria-hidden="true" />
                        )}
                        <span className="text-[13px] font-semibold text-ink truncate" title={cat.name}>
                          {cat.name}
                        </span>
                        <span className="ml-auto rounded-full bg-panel/80 px-1.5 py-0.5 text-[10px] font-mono text-ink-muted tabular-nums shrink-0">
                          {catNotes.length}
                        </span>
                      </button>
                      <button
                        type="button"
                        aria-label={`在 ${cat.name} 新增筆記`}
                        title={`在「${cat.name}」新增筆記`}
                        onClick={() => handleCreateNote(cat.id)}
                        className="opacity-0 group-hover/cat:opacity-100 focus:opacity-100 text-ink-muted hover:text-accent p-0.5 rounded transition-opacity shrink-0"
                      >
                        <Plus size={13} />
                      </button>
                    </div>

                    {/* 次層級：縮排筆記＋左側樹狀引導線 */}
                    {!isCollapsed && (
                      <div className="ml-3.5 border-l border-edge pl-2 space-y-0.5">
                        {catNotes.length === 0 ? (
                          <p className="px-2 py-1 text-[11px] text-ink-faint/70">尚無筆記</p>
                        ) : (
                          catNotes.map((n) => renderNoteItem(n))
                        )}
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>
        </aside>

        {/* 右側寬編輯器 */}
        <div className="flex-1 min-w-0 flex flex-col bg-panel/60 border border-edge rounded-xl overflow-hidden">
          {!selectedNote ? (
            <div className="flex-1 flex items-center justify-center text-ink-faint text-sm">
              選擇左側筆記，或點右上角「新增筆記」開始記錄
            </div>
          ) : (
            <>
              <div className="px-5 py-3 border-b border-edge space-y-2 shrink-0">
                {/* 標題列 ＋ 置頂 ＋ 刪除 */}
                <div className="flex items-center gap-2">
                  <input
                    ref={titleInputRef}
                    aria-label="筆記標題"
                    className="flex-1 min-w-0 bg-transparent text-lg font-semibold outline-none text-ink placeholder:text-ink-faint"
                    value={selectedNote.title === '（新筆記）' ? '' : (selectedNote.title ?? '')}
                    placeholder="輸入標題..."
                    onChange={(e) => updateNote(selectedNote.id, { title: e.target.value })}
                  />

                  <button
                    type="button"
                    onClick={() => updateNote(selectedNote.id, { pinned: !selectedNote.pinned })}
                    aria-pressed={!!selectedNote.pinned}
                    title={selectedNote.pinned ? '取消置頂' : '置頂至常用區'}
                    className={`flex h-7 items-center gap-1 rounded-md border px-2 text-xs font-medium transition-colors shrink-0 ${
                      selectedNote.pinned
                        ? 'border-warning/40 bg-warning/15 text-warning'
                        : 'border-edge bg-surface/60 text-ink-muted hover:text-ink'
                    }`}
                  >
                    <Pin size={12} aria-hidden="true" />
                    {selectedNote.pinned ? '已置頂' : '置頂'}
                  </button>

                  {confirmDeleteNoteId === selectedNote.id ? (
                    <div className="flex items-center gap-2 text-xs shrink-0">
                      <span className="text-danger">確認刪除？</span>
                      <button
                        type="button"
                        onClick={() => handleDeleteNote(selectedNote.id)}
                        className="text-danger font-medium hover:underline"
                      >
                        確認
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteNoteId(null)}
                        className="text-ink-faint hover:text-ink-subtle"
                      >
                        取消
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      aria-label="刪除筆記"
                      onClick={() => setConfirmDeleteNoteId(selectedNote.id)}
                      className="flex h-7 w-7 items-center justify-center rounded-md border border-edge/70 text-ink-faint hover:border-danger/40 hover:text-danger transition-colors shrink-0"
                      title="刪除筆記"
                    >
                      <Trash2 size={14} />
                    </button>
                  )}
                </div>

                {/* Metadata 列：一鍵切換分類 ＋ 最後更新時間 */}
                <div className="flex items-center gap-3 flex-wrap text-xs text-ink-faint">
                  <label className="flex items-center gap-1.5">
                    分類
                    <select
                      aria-label="筆記所屬分類"
                      value={selectedNote.categoryId}
                      onChange={(e) => handleMoveNoteCategory(selectedNote, e.target.value)}
                      className="bg-surface border border-edge/70 rounded px-2 py-0.5 text-xs text-ink-subtle outline-none cursor-pointer hover:text-ink"
                    >
                      {categories.map((c) => (
                        <option key={c.id} value={c.id} className="bg-panel text-ink">
                          {c.name}
                        </option>
                      ))}
                    </select>
                  </label>
                  <span>·</span>
                  <span className="font-mono">最後更新 {formatDateTime(selectedNote.updatedAt)}</span>
                  {hasHtmlTable(selectedNote.content) && (
                    <>
                      <span>·</span>
                      <span className="inline-flex items-center gap-1 text-ink-muted">
                        <Table2 size={11} aria-hidden="true" /> 含表格
                      </span>
                    </>
                  )}
                </div>
              </div>

              <div className="flex-1 flex flex-col min-h-0 overflow-hidden">
                <RichTextEditor
                  value={selectedNote.content === '（新筆記）' ? '' : selectedNote.content}
                  onChange={(html) => updateNote(selectedNote.id, { content: html })}
                  placeholder="輸入內容，也可以插入表格或直接從 Excel 貼上..."
                  className="flex-1 px-5 py-4"
                />
              </div>
            </>
          )}
        </div>
      </div>

      {recentlyDeletedNote && (
        <div
          role="status"
          className="fixed bottom-6 right-6 z-40 flex items-center gap-3 rounded-xl border border-edge bg-panel px-4 py-2.5 text-xs shadow-2xl"
        >
          <span className="text-ink-subtle">
            已刪除「{recentlyDeletedNote.title?.trim() || '無標題筆記'}」
          </span>
          <button
            type="button"
            onClick={handleRestoreDeletedNote}
            className="flex items-center gap-1 rounded-md border border-accent/40 bg-accent/15 px-2.5 py-1 font-medium text-accent hover:bg-accent/25 transition-colors"
          >
            <Undo2 size={12} /> 復原
          </button>
          <button
            type="button"
            aria-label="關閉提示"
            onClick={() => setRecentlyDeletedNote(null)}
            className="text-ink-faint hover:text-ink"
          >
            <X size={13} />
          </button>
        </div>
      )}
    </div>
  );
}
