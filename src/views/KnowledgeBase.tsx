import { useEffect, useRef, useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import type { useKnowledge } from '../hooks/useKnowledge';
import { estimateWidthCh } from '../services/textWidth';
import { stripHtml } from '../services/richText';
import RichTextEditor from '../components/common/RichTextEditor';

interface KnowledgeBaseProps {
  knowledgeApi: ReturnType<typeof useKnowledge>;
}

export default function KnowledgeBase({ knowledgeApi }: KnowledgeBaseProps) {
  const { categories, notes, addCategory, renameCategory, deleteCategory, addNote, updateNote, deleteNote } = knowledgeApi;

  const [selectedCategoryId, setSelectedCategoryId] = useState<string | null>(null);
  const [newCategoryName, setNewCategoryName] = useState('');
  const [selectedNoteId, setSelectedNoteId] = useState<string | null>(null);
  const [confirmDeleteNoteId, setConfirmDeleteNoteId] = useState<string | null>(null);
  const titleInputRef = useRef<HTMLInputElement>(null);
  const [focusTitle, setFocusTitle] = useState(false);

  const activeCategoryId =
    (selectedCategoryId && categories.some((c) => c.id === selectedCategoryId) ? selectedCategoryId : null)
    ?? categories[0]?.id
    ?? null;
  const notesInCategory = notes.filter((n) => n.categoryId === activeCategoryId);
  const selectedNote = notesInCategory.find((n) => n.id === selectedNoteId) ?? notesInCategory[0] ?? null;

  function handleAddCategory() {
    if (!newCategoryName.trim()) return;
    addCategory(newCategoryName.trim());
    setNewCategoryName('');
  }

  useEffect(() => {
    if (focusTitle) {
      titleInputRef.current?.select();
      setFocusTitle(false);
    }
  }, [focusTitle, selectedNoteId]);

  function handleAddNote() {
    if (!activeCategoryId) return;
    const id = addNote(activeCategoryId, '', '');
    setSelectedNoteId(id);
    setConfirmDeleteNoteId(null);
    setFocusTitle(true);
  }

  function handleDeleteNote(id: string) {
    deleteNote(id);
    setConfirmDeleteNoteId(null);
    if (selectedNoteId === id) setSelectedNoteId(null);
  }

  return (
    <div className="flex flex-col h-full">
      <h1 className="text-2xl font-semibold mb-1">知識庫</h1>
      <p className="text-ink-muted mb-4 text-sm">全域 SOP／注意事項，跟專案無關，分類可以自由新增。</p>

      {/* 分類（橫向） */}
      <section className="mb-4">
        <div className="flex flex-wrap items-center gap-2">
          {categories.map((c) => (
            <div
              key={c.id}
              className={`group flex items-center gap-2 pl-3 pr-2 py-1.5 rounded-full text-sm cursor-pointer border ${
                activeCategoryId === c.id
                  ? 'bg-accent/20 text-accent border-accent/40'
                  : 'text-ink-subtle border-edge hover:bg-surface'
              }`}
              onClick={() => { setSelectedCategoryId(c.id); setSelectedNoteId(null); }}
            >
              <input
                className="bg-transparent outline-none"
                style={{ width: `${estimateWidthCh(c.name)}ch` }}
                value={c.name}
                onClick={(e) => e.stopPropagation()}
                onChange={(e) => renameCategory(c.id, e.target.value)}
              />
              <button
                aria-label={`刪除分類 ${c.name}`}
                className="opacity-0 group-hover:opacity-100 focus:opacity-100 text-ink-faint hover:text-danger"
                onClick={(e) => {
                  e.stopPropagation();
                  if (confirm(`刪除分類「${c.name}」？底下的筆記也會一併刪除。`)) {
                    deleteCategory(c.id);
                    if (selectedCategoryId === c.id) {
                      setSelectedCategoryId(null);
                      setSelectedNoteId(null);
                    }
                  }
                }}
              >
                <Trash2 size={13} />
              </button>
            </div>
          ))}
          <div className="flex items-center gap-1">
            <input
              className="w-32 bg-surface rounded-full px-3 py-1.5 text-xs"
              placeholder="新分類名稱"
              value={newCategoryName}
              onChange={(e) => setNewCategoryName(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && handleAddCategory()}
            />
            <button onClick={handleAddCategory} className="text-accent hover:text-accent/80 p-1">
              <Plus size={16} />
            </button>
          </div>
        </div>
      </section>

      {/* Master-detail layout */}
      <div className="flex gap-4 flex-1" style={{ minHeight: '500px' }}>
        {/* Left: note list */}
        <div className="w-60 shrink-0 flex flex-col bg-panel/60 border border-edge rounded-xl overflow-hidden">
          <div className="flex items-center justify-between px-3 py-2 border-b border-edge">
            <span className="text-xs font-semibold text-ink-muted">筆記</span>
            <button
              onClick={handleAddNote}
              disabled={!activeCategoryId}
              className="text-accent hover:text-accent/80 disabled:opacity-40 p-0.5"
              title="新增筆記"
            >
              <Plus size={15} />
            </button>
          </div>
          <div className="flex-1 overflow-y-auto">
            {notesInCategory.length === 0 && (
              <p className="text-xs text-ink-faint text-center mt-6 px-3">還沒有筆記，點 + 新增</p>
            )}
            {notesInCategory.map((n) => {
              const isActive = (selectedNote?.id === n.id);
              return (
                <button
                  key={n.id}
                  onClick={() => setSelectedNoteId(n.id)}
                  className={`w-full text-left px-3 py-3 border-b border-edge hover:bg-surface transition-colors ${isActive ? 'bg-surface border-l-2 border-l-accent' : ''}`}
                >
                  <div className="flex items-center gap-1.5">
                    <span className="text-sm font-medium truncate text-ink flex-1">
                      {n.title || '（無標題）'}
                    </span>
                    {(!n.title || n.title === '（新筆記）') && !n.content && (
                      <span className="text-[10px] text-warning shrink-0">未填</span>
                    )}
                  </div>
                  <div className="text-xs text-ink-faint truncate mt-0.5">
                    {stripHtml(n.content).slice(0, 60)}
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Right: note editor */}
        <div className="flex-1 flex flex-col bg-panel/60 border border-edge rounded-xl overflow-hidden">
          {!selectedNote ? (
            <div className="flex-1 flex items-center justify-center text-ink-faint text-sm">
              選擇或新增一則筆記
            </div>
          ) : (
            <>
              <div className="flex items-center gap-2 px-4 py-2.5 border-b border-edge">
                <input
                  ref={titleInputRef}
                  className="flex-1 bg-transparent text-base font-semibold outline-none text-ink"
                  value={selectedNote.title === '（新筆記）' ? '' : (selectedNote.title ?? '')}
                  placeholder="輸入標題..."
                  onChange={(e) => updateNote(selectedNote.id, { title: e.target.value })}
                />
                {confirmDeleteNoteId === selectedNote.id ? (
                  <div className="flex items-center gap-2 text-xs shrink-0">
                    <span className="text-ink-muted">確認刪除？</span>
                    <button onClick={() => handleDeleteNote(selectedNote.id)} className="text-danger hover:underline">確認</button>
                    <button onClick={() => setConfirmDeleteNoteId(null)} className="text-ink-faint hover:text-ink-subtle">取消</button>
                  </div>
                ) : (
                  <button
                    onClick={() => setConfirmDeleteNoteId(selectedNote.id)}
                    className="text-ink-faint hover:text-danger p-1 shrink-0"
                    title="刪除筆記"
                  >
                    <Trash2 size={15} />
                  </button>
                )}
              </div>
              <div className="flex-1 flex flex-col overflow-hidden">
                <RichTextEditor
                  value={selectedNote.content === '（新筆記）' ? '' : selectedNote.content}
                  onChange={(html) => updateNote(selectedNote.id, { content: html })}
                  placeholder="內容，也可以插入表格..."
                  className="flex-1"
                />
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
