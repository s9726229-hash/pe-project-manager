import { useEffect, useMemo, useState } from 'react';
import { ChevronDown, ChevronUp, FolderCog, GripVertical, Plus, Trash2, X } from 'lucide-react';

export interface ListManagerItem {
  id: string;
  name: string;
  count: number;
  countLabel: string;
  isEmpty?: boolean;
  hasDependents?: boolean;
}

interface ListManagerDrawerProps {
  open: boolean;
  onClose: () => void;
  title: string;
  countSummary: string;
  hint: string;
  itemNoun: string;
  closeAriaLabel: string;
  emptyMessage: string;
  addPlaceholder: string;
  duplicateAddMessage: string;
  items: ListManagerItem[];
  onAdd?: (name: string) => void;
  onRename?: (id: string, name: string) => void;
  onMove?: (id: string, direction: 'up' | 'down') => void;
  onReorder?: (dragId: string, targetId: string, position: 'before' | 'after') => void;
  onDelete?: (id: string, reassignToId?: string) => void;
  reassignMode: 'required-if-others' | 'optional-unassign';
  reassignLabel?: (item: ListManagerItem) => string;
  unassignOptionLabel?: string;
  noOtherDeleteWarning?: (item: ListManagerItem) => string;
  emptyDeleteConfirm?: string;
}

export default function ListManagerDrawer({
  open,
  onClose,
  title,
  countSummary,
  hint,
  itemNoun,
  closeAriaLabel,
  emptyMessage,
  addPlaceholder,
  duplicateAddMessage,
  items,
  onAdd,
  onRename,
  onMove,
  onReorder,
  onDelete,
  reassignMode,
  reassignLabel,
  unassignOptionLabel = '設為未歸屬／移至雜項',
  noOtherDeleteWarning,
  emptyDeleteConfirm,
}: ListManagerDrawerProps) {
  const [newName, setNewName] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [reassignTargetId, setReassignTargetId] = useState('');
  const [draggedId, setDraggedId] = useState<string | null>(null);
  const [dropTarget, setDropTarget] = useState<{ id: string; position: 'before' | 'after' } | null>(null);

  useEffect(() => {
    if (!open) return;
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') onClose();
    }
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [open, onClose]);

  const normalizedNameCounts = useMemo(() => {
    const map = new Map<string, number>();
    for (const item of items) {
      const key = item.name.trim().toLowerCase();
      map.set(key, (map.get(key) ?? 0) + 1);
    }
    return map;
  }, [items]);

  if (!open) return null;

  const duplicateNew = !!newName.trim() && normalizedNameCounts.has(newName.trim().toLowerCase());
  const canDrag = !!onReorder;

  function handleAddSubmit() {
    if (!onAdd || !newName.trim() || duplicateNew) return;
    onAdd(newName.trim());
    setNewName('');
  }

  function handleStartDelete(item: ListManagerItem) {
    setConfirmDeleteId(item.id);
    if (reassignMode === 'required-if-others') {
      const fallback = items.find((other) => other.id !== item.id);
      setReassignTargetId(fallback?.id ?? '');
    } else {
      setReassignTargetId('');
    }
  }

  function handleConfirmDelete(item: ListManagerItem) {
    if (!onDelete) return;
    const hasDeps = item.hasDependents ?? item.count > 0;
    const otherExists = items.some((other) => other.id !== item.id);
    if (hasDeps && otherExists && reassignTargetId && reassignTargetId !== item.id) {
      onDelete(item.id, reassignTargetId);
    } else {
      onDelete(item.id);
    }
    setConfirmDeleteId(null);
  }

  function handleDrop(targetId: string, position: 'before' | 'after') {
    if (draggedId && onReorder && draggedId !== targetId) {
      onReorder(draggedId, targetId, position);
    }
    setDraggedId(null);
    setDropTarget(null);
  }

  return (
    <div className="fixed inset-0 z-50 flex justify-end" role="dialog" aria-modal="true" aria-label={title}>
      <div
        className="fixed inset-0 bg-black/35 transition-opacity"
        onClick={onClose}
        aria-hidden="true"
      />

      <aside className="relative z-10 flex h-full w-full max-w-[30rem] flex-col border-l border-edge bg-panel shadow-2xl">
        {/* 頂部標題列 */}
        <div className="flex items-center justify-between gap-3 border-b border-edge px-4 py-3">
          <div className="flex items-center gap-2 min-w-0">
            <FolderCog size={16} className="text-accent shrink-0" aria-hidden="true" />
            <h2 className="text-sm font-semibold text-ink truncate">{title}</h2>
            <span className="text-xs text-ink-faint tabular-nums shrink-0">{countSummary}</span>
          </div>
          <button
            type="button"
            aria-label={closeAriaLabel}
            onClick={onClose}
            className="text-ink-faint hover:text-ink p-1 rounded transition-colors shrink-0"
          >
            <X size={16} />
          </button>
        </div>

        {/* 提示條 */}
        <div className="border-b border-edge/60 bg-surface/40 px-4 py-1.5 text-[11px] text-ink-faint">
          {hint}
        </div>

        {/* 項目列表 */}
        <div className="flex-1 overflow-y-auto px-4 py-3 space-y-1.5">
          {items.length === 0 ? (
            <p className="text-xs text-ink-faint py-6 text-center">{emptyMessage}</p>
          ) : (
            items.map((item, idx) => {
              const isDuplicate = (normalizedNameCounts.get(item.name.trim().toLowerCase()) ?? 0) > 1;
              const confirming = confirmDeleteId === item.id;
              const hasDeps = item.hasDependents ?? item.count > 0;
              const isEmpty = item.isEmpty ?? !hasDeps;
              const otherItems = items.filter((other) => other.id !== item.id);
              const isDragging = draggedId === item.id;
              const isDropBefore = dropTarget?.id === item.id && dropTarget.position === 'before';
              const isDropAfter = dropTarget?.id === item.id && dropTarget.position === 'after';

              return (
                <div
                  key={item.id}
                  draggable={canDrag}
                  onDragStart={(e) => {
                    if (!canDrag) return;
                    const tag = (e.target as HTMLElement)?.tagName;
                    if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA') {
                      e.preventDefault();
                      return;
                    }
                    setDraggedId(item.id);
                    e.dataTransfer.effectAllowed = 'move';
                    e.dataTransfer.setData('text/plain', item.id);
                  }}
                  onDragOver={(e) => {
                    if (!canDrag || !draggedId || draggedId === item.id) return;
                    e.preventDefault();
                    const rect = e.currentTarget.getBoundingClientRect();
                    const pos = e.clientY < rect.top + rect.height / 2 ? 'before' : 'after';
                    setDropTarget({ id: item.id, position: pos });
                  }}
                  onDrop={(e) => {
                    if (!canDrag || !draggedId) return;
                    e.preventDefault();
                    const rect = e.currentTarget.getBoundingClientRect();
                    const pos = e.clientY < rect.top + rect.height / 2 ? 'before' : 'after';
                    handleDrop(item.id, pos);
                  }}
                  onDragEnd={() => {
                    setDraggedId(null);
                    setDropTarget(null);
                  }}
                  className={`rounded-lg bg-surface/55 px-2.5 py-2 border transition-colors space-y-2 ${
                    isDragging ? 'opacity-40 border-accent/60' : 'border-edge/60'
                  } ${isDropBefore ? 'border-t-2 border-t-accent' : ''} ${
                    isDropAfter ? 'border-b-2 border-b-accent' : ''
                  }`}
                >
                  <div className="flex items-center gap-1.5">
                    {canDrag && (
                      <span
                        className="cursor-grab active:cursor-grabbing text-ink-faint hover:text-ink-subtle shrink-0"
                        title="按住拖曳調整順序"
                        aria-hidden="true"
                      >
                        <GripVertical size={14} />
                      </span>
                    )}

                    {onMove && (
                      <div className="flex flex-col shrink-0">
                        <button
                          type="button"
                          aria-label={`上移${itemNoun} ${item.name}`}
                          onClick={() => onMove(item.id, 'up')}
                          disabled={idx === 0}
                          className="text-ink-faint hover:text-ink disabled:opacity-20 leading-none"
                        >
                          <ChevronUp size={12} />
                        </button>
                        <button
                          type="button"
                          aria-label={`下移${itemNoun} ${item.name}`}
                          onClick={() => onMove(item.id, 'down')}
                          disabled={idx === items.length - 1}
                          className="text-ink-faint hover:text-ink disabled:opacity-20 leading-none"
                        >
                          <ChevronDown size={12} />
                        </button>
                      </div>
                    )}

                    <input
                      aria-label={`${itemNoun}名稱 ${item.name}`}
                      className="flex-1 min-w-0 bg-panel/70 border border-edge/60 rounded px-2 py-1 text-xs text-ink outline-none focus:border-accent"
                      value={item.name}
                      onChange={(e) => onRename?.(item.id, e.target.value)}
                      disabled={!onRename}
                    />

                    {isDuplicate && (
                      <span className="text-[10px] px-1.5 py-0.5 rounded bg-warning/15 text-warning border border-warning/30 shrink-0">
                        重複名稱
                      </span>
                    )}

                    <span
                      className={`text-[11px] tabular-nums shrink-0 px-1.5 py-0.5 rounded ${
                        isEmpty ? 'text-ink-faint/70' : 'bg-panel/80 text-ink-subtle'
                      }`}
                    >
                      {item.countLabel}
                    </span>

                    {onDelete && !confirming && (
                      <button
                        type="button"
                        aria-label={`刪除${itemNoun} ${item.name}`}
                        onClick={() => handleStartDelete(item)}
                        className="text-ink-faint hover:text-danger p-1 shrink-0"
                      >
                        <Trash2 size={13} />
                      </button>
                    )}
                  </div>

                  {confirming && onDelete && (
                    <div className="flex items-center justify-between gap-2 flex-wrap border-t border-edge/60 pt-2 text-xs">
                      {hasDeps && otherItems.length > 0 ? (
                        <label className="flex items-center gap-2 text-ink-muted min-w-0">
                          <span className="shrink-0">{reassignLabel ? reassignLabel(item) : '移轉至'}</span>
                          <select
                            aria-label={`移轉目標${itemNoun}`}
                            value={reassignTargetId}
                            onChange={(e) => setReassignTargetId(e.target.value)}
                            className="bg-panel border border-edge rounded px-2 py-0.5 text-xs text-ink outline-none max-w-[11rem]"
                          >
                            {reassignMode === 'optional-unassign' && (
                              <option value="" className="bg-panel text-ink">
                                {unassignOptionLabel}
                              </option>
                            )}
                            {otherItems.map((other) => (
                              <option key={other.id} value={other.id} className="bg-panel text-ink">
                                {other.name}
                              </option>
                            ))}
                          </select>
                        </label>
                      ) : (
                        <span className="text-danger">
                          {hasDeps && noOtherDeleteWarning
                            ? noOtherDeleteWarning(item)
                            : emptyDeleteConfirm ?? `確認刪除此${itemNoun}？`}
                        </span>
                      )}

                      <div className="flex items-center gap-2 shrink-0 ml-auto">
                        <button
                          type="button"
                          onClick={() => handleConfirmDelete(item)}
                          className="text-danger font-medium hover:underline"
                        >
                          確認刪除
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(null)}
                          className="text-ink-faint hover:text-ink-subtle"
                        >
                          取消
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>

        {/* 底部固定新增列 */}
        {onAdd && (
          <div className="border-t border-edge bg-surface/60 px-4 py-3 space-y-1.5">
            <div className="flex items-center gap-2">
              <input
                aria-label={`新增${itemNoun}名稱`}
                className="flex-1 min-w-0 bg-panel border border-edge rounded-lg px-2.5 py-1.5 text-xs text-ink outline-none focus:border-accent"
                placeholder={addPlaceholder}
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && handleAddSubmit()}
              />
              <button
                type="button"
                onClick={handleAddSubmit}
                disabled={!newName.trim() || duplicateNew}
                className="flex items-center gap-1 text-xs px-3 py-1.5 rounded-lg bg-accent/20 border border-accent/40 text-accent hover:bg-accent/30 disabled:opacity-40 shrink-0"
              >
                <Plus size={13} /> 新增
              </button>
            </div>
            {duplicateNew && <p className="text-[11px] text-warning">{duplicateAddMessage}</p>}
          </div>
        )}
      </aside>
    </div>
  );
}
