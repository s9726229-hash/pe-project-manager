import { useEffect, useMemo, useState } from 'react';
import {
  Check,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  Copy,
  GripVertical,
  Layers,
  Pencil,
  Plus,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import type { useSpecFields } from '../../hooks/useSpecFields';
import type { Project, SpecFieldDef, SpecFieldType } from '../../types';
import { consolidateFieldsByGroup, isSpecValueFilled } from '../../services/specMatrixUtils';

const TYPE_OPTIONS: SpecFieldType[] = ['文字', '驗證狀態'];
const UNGROUPED_LABEL = '規格追蹤';
const NEW_GROUP_SENTINEL = '__NEW_GROUP__';

interface SpecFieldManagerDrawerProps {
  open: boolean;
  onClose: () => void;
  specFieldsApi: ReturnType<typeof useSpecFields>;
  projects: Project[];
  onRemoveFieldValues: (fieldId: string) => void;
  activeSheetId?: string;
}

interface DropIndicator {
  groupKey: string;
  fieldId?: string;
  position?: 'before' | 'after';
}

function normalizeLabelKey(label: string): string {
  return label.trim().replace(/\s+/g, ' ').toLowerCase();
}

function suggestNextGroupName(source: string, existing: Set<string>): string {
  if (!source) return '新分組';
  const match = source.match(/^(.*?)(\d+)$/);
  if (match) {
    const [, prefix, numStr] = match;
    let num = Number(numStr) + 1;
    while (num < 999) {
      const candidate = `${prefix}${String(num).padStart(numStr.length, '0')}`;
      if (!existing.has(candidate)) return candidate;
      num++;
    }
  }
  const fallback = `${source} 複製`;
  return existing.has(fallback) ? '' : fallback;
}

export default function SpecFieldManagerDrawer({
  open,
  onClose,
  specFieldsApi,
  projects,
  onRemoveFieldValues,
  activeSheetId,
}: SpecFieldManagerDrawerProps) {
  const {
    sheets,
    fields: allFields,
    addField,
    addFieldsBatch,
    renameField,
    setFieldSheet,
    setFieldGroup,
    renameGroup,
    setGroupFieldType,
    duplicateGroup,
    moveGroup,
    moveFieldInGroup,
    reorderField,
    changeFieldType,
    deleteField,
  } = specFieldsApi;

  const fallbackSheetId = sheets[0]?.id ?? 'sheet-verification';
  const resolvedSheetId =
    activeSheetId && sheets.some((s) => s.id === activeSheetId) ? activeSheetId : fallbackSheetId;
  const activeSheet = sheets.find((s) => s.id === resolvedSheetId) ?? sheets[0];
  const fields = useMemo(
    () => allFields.filter((f) => (f.sheetId ?? fallbackSheetId) === resolvedSheetId),
    [allFields, fallbackSheetId, resolvedSheetId]
  );

  const [collapsedGroups, setCollapsedGroups] = useState<Set<string>>(() => new Set());
  const [searchQuery, setSearchQuery] = useState('');
  const [renamingGroupKey, setRenamingGroupKey] = useState<string | null>(null);
  const [renameGroupDraft, setRenameGroupDraft] = useState('');

  const [duplicatingGroupKey, setDuplicatingGroupKey] = useState<string | null>(null);
  const [duplicateNameDraft, setDuplicateNameDraft] = useState('');

  // 組內快速新增（單筆 / 批次）
  const [addingInGroupKey, setAddingInGroupKey] = useState<string | null>(null);
  const [addMode, setAddMode] = useState<'single' | 'batch'>('single');
  const [singleLabel, setSingleLabel] = useState('');
  const [singleType, setSingleType] = useState<SpecFieldType>('文字');
  const [batchPrefix, setBatchPrefix] = useState('');
  const [batchItemsText, setBatchItemsText] = useState('');
  const [batchType, setBatchType] = useState<SpecFieldType>('文字');

  // 單列選「+ 新分組」
  const [newGroupForFieldId, setNewGroupForFieldId] = useState<string | null>(null);
  const [fieldNewGroupDraft, setFieldNewGroupDraft] = useState('');

  // 底部新增全新分組
  const [footerGroupName, setFooterGroupName] = useState('');
  const [footerFieldName, setFooterFieldName] = useState('');
  const [footerFieldType, setFooterFieldType] = useState<SpecFieldType>('文字');

  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  // 拖曳排序狀態
  const [draggedFieldId, setDraggedFieldId] = useState<string | null>(null);
  const [dropIndicator, setDropIndicator] = useState<DropIndicator | null>(null);

  useEffect(() => {
    if (!open) {
      setSearchQuery('');
      return;
    }
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape' && !renamingGroupKey && !duplicatingGroupKey && !newGroupForFieldId) {
        onClose();
      }
    }
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [open, onClose, renamingGroupKey, duplicatingGroupKey, newGroupForFieldId]);

  const groups = useMemo(() => {
    const consolidated = consolidateFieldsByGroup(fields);
    const list: Array<{ key: string; title: string; items: SpecFieldDef[] }> = [];
    for (const f of consolidated) {
      const key = f.group?.trim() ?? '';
      const last = list[list.length - 1];
      if (last && last.key === key) {
        last.items.push(f);
      } else {
        list.push({ key, title: key || UNGROUPED_LABEL, items: [f] });
      }
    }
    return list;
  }, [fields]);

  const namedGroupKeys = useMemo(
    () => groups.map((g) => g.key).filter((k) => k.length > 0),
    [groups]
  );

  const existingGroupSet = useMemo(() => new Set(namedGroupKeys), [namedGroupKeys]);

  // 計算各欄位有幾個專案已填寫，及重複名稱偵測
  const { usageCountByFieldId, duplicateLabelKeys } = useMemo(() => {
    const usage = new Map<string, number>();
    const labelCounts = new Map<string, number>();
    for (const f of fields) {
      let count = 0;
      for (const p of projects) {
        if (isSpecValueFilled(p.specValues?.[f.id])) count++;
      }
      usage.set(f.id, count);
      const norm = normalizeLabelKey(f.label);
      if (norm) labelCounts.set(norm, (labelCounts.get(norm) ?? 0) + 1);
    }
    const dups = new Set<string>();
    for (const [k, cnt] of labelCounts) {
      if (cnt > 1) dups.add(k);
    }
    return { usageCountByFieldId: usage, duplicateLabelKeys: dups };
  }, [fields, projects]);

  const parsedBatchLabels = useMemo(() => {
    const tokens = batchItemsText
      .split(/[\r\n,，、]+/)
      .map((s) => s.trim())
      .filter(Boolean);
    const prefix = batchPrefix.trim();
    return tokens.map((token) => (prefix ? `${prefix} ${token}` : token));
  }, [batchItemsText, batchPrefix]);

  const trimmedSearch = searchQuery.trim().toLowerCase();
  const visibleGroups = useMemo(() => {
    if (!trimmedSearch) return groups;
    return groups
      .map((g) => {
        if (g.title.toLowerCase().includes(trimmedSearch)) return g;
        const matched = g.items.filter((item) => item.label.toLowerCase().includes(trimmedSearch));
        return matched.length > 0 ? { ...g, items: matched } : null;
      })
      .filter((g): g is { key: string; title: string; items: SpecFieldDef[] } => g !== null);
  }, [groups, trimmedSearch]);

  if (!open) return null;

  function toggleGroupCollapse(key: string) {
    setCollapsedGroups((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  }

  function handleCollapseToggleAll() {
    if (collapsedGroups.size === groups.length && groups.length > 0) {
      setCollapsedGroups(new Set());
    } else {
      setCollapsedGroups(new Set(groups.map((g) => g.key)));
    }
  }

  function openAddInGroup(key: string) {
    if (addingInGroupKey === key) {
      setAddingInGroupKey(null);
      return;
    }
    setAddingInGroupKey(key);
    setAddMode('single');
    setSingleLabel('');
    setSingleType('文字');
    setBatchPrefix(key ? `${key} ` : '');
    setBatchItemsText('');
    setBatchType('文字');
    setCollapsedGroups((prev) => {
      if (!prev.has(key)) return prev;
      const next = new Set(prev);
      next.delete(key);
      return next;
    });
  }

  function handleSingleAdd(groupKey: string) {
    if (!singleLabel.trim()) return;
    addField(singleLabel.trim(), singleType, groupKey || undefined, resolvedSheetId);
    setSingleLabel('');
  }

  function handleBatchAdd(groupKey: string) {
    if (parsedBatchLabels.length === 0) return;
    addFieldsBatch(
      parsedBatchLabels.map((label) => ({ label, type: batchType })),
      groupKey || undefined,
      resolvedSheetId
    );
    setBatchItemsText('');
    setAddingInGroupKey(null);
  }

  function handleFooterAdd() {
    if (!footerFieldName.trim()) return;
    addField(footerFieldName.trim(), footerFieldType, footerGroupName.trim() || undefined, resolvedSheetId);
    setFooterFieldName('');
  }

  function handleConfirmDelete(id: string) {
    deleteField(id);
    onRemoveFieldValues(id);
    setConfirmDeleteId(null);
  }

  function commitRenameGroup(oldKey: string) {
    const trimmed = renameGroupDraft.trim();
    if (trimmed && trimmed !== oldKey) {
      renameGroup(oldKey, trimmed, resolvedSheetId);
    }
    setRenamingGroupKey(null);
  }

  function commitDuplicateGroup(sourceKey: string) {
    const trimmed = duplicateNameDraft.trim();
    if (!trimmed) return;
    duplicateGroup(sourceKey, trimmed, resolvedSheetId);
    setDuplicatingGroupKey(null);
    setDuplicateNameDraft('');
  }

  function commitFieldNewGroup(fieldId: string) {
    const trimmed = fieldNewGroupDraft.trim();
    if (trimmed) {
      setFieldGroup(fieldId, trimmed);
    }
    setNewGroupForFieldId(null);
    setFieldNewGroupDraft('');
  }

  function handleDrop(target: DropIndicator) {
    if (!draggedFieldId) return;
    reorderField(draggedFieldId, target.groupKey, target.fieldId, target.position);
    setDraggedFieldId(null);
    setDropIndicator(null);
  }

  const allCollapsed = groups.length > 0 && collapsedGroups.size === groups.length;

  return (
    <div className="fixed inset-0 z-50 flex justify-end" role="dialog" aria-modal="true" aria-label="管理規格欄位">
      <div
        className="fixed inset-0 bg-black/35 transition-opacity"
        onClick={onClose}
        aria-hidden="true"
      />

      <aside className="relative z-10 flex h-full w-full max-w-[36rem] flex-col border-l border-edge bg-panel shadow-2xl">
        {/* 頂部標題列 */}
        <div className="flex items-center justify-between gap-3 border-b border-edge px-4 py-3">
          <div className="flex items-center gap-2 min-w-0">
            <Layers size={16} className="text-accent shrink-0" aria-hidden="true" />
            <h2 className="text-sm font-semibold text-ink truncate">管理規格欄位</h2>
            {activeSheet && (
              <span className="rounded bg-accent/15 border border-accent/30 px-1.5 py-0.5 text-[11px] font-medium text-accent truncate max-w-[8rem]">
                {activeSheet.name}
              </span>
            )}
            <span className="text-xs text-ink-faint tabular-nums shrink-0">
              {fields.length} 欄 · {groups.length} 組
            </span>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {groups.length > 1 && (
              <button
                type="button"
                onClick={handleCollapseToggleAll}
                className="text-xs text-ink-muted hover:text-ink px-2 py-1 rounded border border-edge/70 bg-surface/60"
              >
                {allCollapsed ? '全部展開' : '全部收合'}
              </button>
            )}
            <button
              type="button"
              aria-label="關閉欄位管理"
              onClick={onClose}
              className="text-ink-faint hover:text-ink p-1 rounded transition-colors"
            >
              <X size={16} />
            </button>
          </div>
        </div>

        {/* 操作提示條 ＋ 抽屜內快速搜尋 */}
        <div className="border-b border-edge/60 bg-surface/40 px-4 py-2 space-y-1.5">
          <div className="text-[11px] text-ink-faint">
            拖曳左側握把可組內排序或跨分組移動 · 同名分組會自動整合於總表
          </div>
          {fields.length > 0 && (
            <div className="flex items-center gap-1.5 rounded-lg border border-edge bg-panel px-2.5 py-1">
              <Search size={12} className="text-ink-faint shrink-0" aria-hidden="true" />
              <input
                aria-label="搜尋規格欄位"
                className="flex-1 min-w-0 bg-transparent text-xs text-ink placeholder:text-ink-faint outline-none"
                placeholder="快速搜尋欄位或分組..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
              />
              {searchQuery && (
                <button
                  type="button"
                  aria-label="清除欄位搜尋"
                  onClick={() => setSearchQuery('')}
                  className="text-ink-faint hover:text-ink"
                >
                  <X size={12} />
                </button>
              )}
            </div>
          )}
        </div>

        {/* 主內容：依分組卡片排列 */}
        <div className="flex-1 overflow-y-auto px-4 py-3 space-y-3">
          {groups.length === 0 ? (
            <p className="text-xs text-ink-faint py-6 text-center">尚無規格欄位，請由下方新增。</p>
          ) : visibleGroups.length === 0 ? (
            <p className="text-xs text-ink-faint py-6 text-center">找不到符合「{searchQuery}」的規格欄位。</p>
          ) : (
            visibleGroups.map((group, groupIdx) => {
              const collapsed = !trimmedSearch && collapsedGroups.has(group.key);
              const isGroupDropTarget =
                dropIndicator?.groupKey === group.key && !dropIndicator.fieldId;
              const isRenaming = renamingGroupKey === group.key;
              const isDuplicating = duplicatingGroupKey === group.key;
              const isAddingHere = addingInGroupKey === group.key;

              return (
                <section
                  key={group.key || '__ungrouped__'}
                  onDragOver={(e) => {
                    if (!draggedFieldId) return;
                    e.preventDefault();
                    e.dataTransfer.dropEffect = 'move';
                    if (collapsed || group.items.length === 0) {
                      setDropIndicator({ groupKey: group.key });
                    }
                  }}
                  onDrop={(e) => {
                    if (!draggedFieldId) return;
                    e.preventDefault();
                    if (dropIndicator?.groupKey === group.key && dropIndicator.fieldId) {
                      handleDrop(dropIndicator);
                    } else {
                      handleDrop({ groupKey: group.key });
                    }
                  }}
                  className={`rounded-xl border transition-colors bg-surface/35 ${
                    isGroupDropTarget ? 'border-accent ring-2 ring-accent/40' : 'border-edge'
                  }`}
                >
                  {/* 分組標題列 */}
                  <div
                    className="flex items-center gap-1.5 px-3 py-2 border-b border-edge/60 bg-surface/65 rounded-t-xl"
                    onDragOver={(e) => {
                      if (!draggedFieldId) return;
                      e.preventDefault();
                      e.stopPropagation();
                      setDropIndicator({ groupKey: group.key });
                    }}
                    onDrop={(e) => {
                      if (!draggedFieldId) return;
                      e.preventDefault();
                      e.stopPropagation();
                      handleDrop({ groupKey: group.key });
                    }}
                  >
                    <button
                      type="button"
                      onClick={() => toggleGroupCollapse(group.key)}
                      aria-expanded={!collapsed}
                      className="text-ink-muted hover:text-ink p-0.5 shrink-0"
                      aria-label={collapsed ? `展開分組 ${group.title}` : `收合分組 ${group.title}`}
                    >
                      {collapsed ? <ChevronRight size={14} /> : <ChevronDown size={14} />}
                    </button>

                    {isRenaming ? (
                      <div className="flex items-center gap-1.5 flex-1 min-w-0">
                        <input
                          autoFocus
                          aria-label="修改分組名稱"
                          className="flex-1 min-w-0 bg-panel border border-accent rounded px-2 py-0.5 text-xs text-ink outline-none"
                          value={renameGroupDraft}
                          onChange={(e) => setRenameGroupDraft(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') commitRenameGroup(group.key);
                            if (e.key === 'Escape') setRenamingGroupKey(null);
                          }}
                        />
                        <button
                          type="button"
                          onClick={() => commitRenameGroup(group.key)}
                          className="text-accent hover:text-accent/80 p-0.5"
                          aria-label="確認分組改名"
                        >
                          <Check size={14} />
                        </button>
                        <button
                          type="button"
                          onClick={() => setRenamingGroupKey(null)}
                          className="text-ink-faint hover:text-ink p-0.5"
                          aria-label="取消分組改名"
                        >
                          <X size={14} />
                        </button>
                      </div>
                    ) : (
                      <div className="flex items-center gap-2 flex-1 min-w-0">
                        <span className="text-xs font-semibold text-accent truncate">{group.title}</span>
                        <span className="text-[11px] font-mono text-ink-faint tabular-nums shrink-0">
                          {group.items.length}
                        </span>
                        {group.key && (
                          <button
                            type="button"
                            onClick={() => {
                              setRenamingGroupKey(group.key);
                              setRenameGroupDraft(group.key);
                            }}
                            title="整組改名"
                            aria-label={`改名分組 ${group.title}`}
                            className="text-ink-faint hover:text-ink p-0.5 rounded"
                          >
                            <Pencil size={11} />
                          </button>
                        )}
                      </div>
                    )}

                    {/* 分組操作鈕：整組轉型別、整組上移/下移、複製整組、組內新增 */}
                    {!isRenaming && (() => {
                      const allVerification = group.items.length > 0 && group.items.every((item) => item.type === '驗證狀態');
                      const nextBatchType: SpecFieldType = allVerification ? '文字' : '驗證狀態';
                      return (
                      <div className="flex items-center gap-0.5 shrink-0">
                        <button
                          type="button"
                          aria-label={`整組轉換 ${group.title} 型別為${nextBatchType}`}
                          title={allVerification ? '將整組欄位一次轉為「文字」' : '將整組欄位一次轉為「驗證狀態」'}
                          onClick={() => setGroupFieldType(group.key, nextBatchType, resolvedSheetId)}
                          className="mr-1 rounded border border-edge/80 bg-panel/80 px-1.5 py-0.5 text-[10px] font-medium text-ink-muted hover:border-accent/50 hover:text-accent transition-colors whitespace-nowrap"
                        >
                          {allVerification ? '整組轉文字' : '整組轉驗證狀態'}
                        </button>
                        <button
                          type="button"
                          aria-label={`上移分組 ${group.title}`}
                          title="整組上移"
                          disabled={groupIdx === 0}
                          onClick={() => moveGroup(group.key, 'up', resolvedSheetId)}
                          className="p-1 text-ink-faint hover:text-ink disabled:opacity-20 rounded"
                        >
                          <ChevronUp size={13} />
                        </button>
                        <button
                          type="button"
                          aria-label={`下移分組 ${group.title}`}
                          title="整組下移"
                          disabled={groupIdx === groups.length - 1}
                          onClick={() => moveGroup(group.key, 'down', resolvedSheetId)}
                          className="p-1 text-ink-faint hover:text-ink disabled:opacity-20 rounded"
                        >
                          <ChevronDown size={13} />
                        </button>
                        <button
                          type="button"
                          aria-label={`複製分組 ${group.title}`}
                          title="複製整組欄位"
                          onClick={() => {
                            if (isDuplicating) {
                              setDuplicatingGroupKey(null);
                            } else {
                              setDuplicatingGroupKey(group.key);
                              setDuplicateNameDraft(suggestNextGroupName(group.key, existingGroupSet));
                            }
                          }}
                          className={`p-1 rounded transition-colors ${
                            isDuplicating ? 'text-accent bg-accent/15' : 'text-ink-faint hover:text-ink'
                          }`}
                        >
                          <Copy size={12} />
                        </button>
                        <button
                          type="button"
                          aria-label={`新增欄位到 ${group.title}`}
                          title="新增欄位到此分組"
                          onClick={() => openAddInGroup(group.key)}
                          className={`p-1 rounded transition-colors ${
                            isAddingHere ? 'text-accent bg-accent/15' : 'text-ink-faint hover:text-accent'
                          }`}
                        >
                          <Plus size={13} />
                        </button>
                      </div>
                      );
                    })()}
                  </div>

                  {/* 複製整組面板 */}
                  {isDuplicating && (
                    <div className="px-3 py-2 border-b border-edge/60 bg-panel/70 flex items-center gap-2">
                      <span className="text-[11px] text-ink-muted shrink-0">複製為新分組：</span>
                      <input
                        autoFocus
                        aria-label="複製後的新分組名稱"
                        className="flex-1 min-w-0 bg-surface border border-accent rounded px-2 py-1 text-xs text-ink outline-none"
                        placeholder="輸入新分組名稱（例：AML02）"
                        value={duplicateNameDraft}
                        onChange={(e) => setDuplicateNameDraft(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') commitDuplicateGroup(group.key);
                          if (e.key === 'Escape') setDuplicatingGroupKey(null);
                        }}
                      />
                      <button
                        type="button"
                        disabled={!duplicateNameDraft.trim()}
                        onClick={() => commitDuplicateGroup(group.key)}
                        className="text-xs px-2.5 py-1 rounded bg-accent/20 border border-accent/40 text-accent hover:bg-accent/30 disabled:opacity-40 shrink-0"
                      >
                        建立 {group.items.length} 欄
                      </button>
                    </div>
                  )}

                  {/* 分組內欄位列表 */}
                  {!collapsed && (
                    <div className="p-2 space-y-1">
                      {group.items.map((f, idx) => {
                        const usedCount = usageCountByFieldId.get(f.id) ?? 0;
                        const isDup = duplicateLabelKeys.has(normalizeLabelKey(f.label));
                        const confirming = confirmDeleteId === f.id;
                        const isDragging = draggedFieldId === f.id;
                        const isDropBefore =
                          dropIndicator?.fieldId === f.id && dropIndicator.position === 'before';
                        const isDropAfter =
                          dropIndicator?.fieldId === f.id && dropIndicator.position === 'after';

                        return (
                          <div
                            key={f.id}
                            draggable
                            onDragStart={(e) => {
                              const tag = (e.target as HTMLElement)?.tagName;
                              if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA') {
                                e.preventDefault();
                                return;
                              }
                              setDraggedFieldId(f.id);
                              e.dataTransfer.effectAllowed = 'move';
                              e.dataTransfer.setData('text/plain', f.id);
                            }}
                            onDragOver={(e) => {
                              if (!draggedFieldId || draggedFieldId === f.id) return;
                              e.preventDefault();
                              e.stopPropagation();
                              const rect = e.currentTarget.getBoundingClientRect();
                              const pos = e.clientY < rect.top + rect.height / 2 ? 'before' : 'after';
                              setDropIndicator({ groupKey: group.key, fieldId: f.id, position: pos });
                            }}
                            onDrop={(e) => {
                              if (!draggedFieldId) return;
                              e.preventDefault();
                              e.stopPropagation();
                              const rect = e.currentTarget.getBoundingClientRect();
                              const pos = e.clientY < rect.top + rect.height / 2 ? 'before' : 'after';
                              handleDrop({ groupKey: group.key, fieldId: f.id, position: pos });
                            }}
                            onDragEnd={() => {
                              setDraggedFieldId(null);
                              setDropIndicator(null);
                            }}
                            className={`rounded-lg bg-panel/75 px-2 py-1.5 border transition-colors space-y-1.5 ${
                              isDragging ? 'opacity-40 border-accent/60' : 'border-edge/50'
                            } ${isDropBefore ? 'border-t-2 border-t-accent' : ''} ${
                              isDropAfter ? 'border-b-2 border-b-accent' : ''
                            }`}
                          >
                            <div className="flex items-center gap-1.5">
                              {/* 拖曳握把 */}
                              <span
                                className="cursor-grab active:cursor-grabbing text-ink-faint hover:text-ink-subtle shrink-0"
                                title="按住拖曳排序或換組"
                                aria-hidden="true"
                              >
                                <GripVertical size={14} />
                              </span>

                              {/* 組內微調箭頭 */}
                              <div className="flex flex-col shrink-0">
                                <button
                                  type="button"
                                  aria-label={`上移欄位 ${f.label}`}
                                  onClick={() => moveFieldInGroup(f.id, 'up')}
                                  disabled={idx === 0}
                                  className="text-ink-faint hover:text-ink disabled:opacity-20 leading-none"
                                >
                                  <ChevronUp size={11} />
                                </button>
                                <button
                                  type="button"
                                  aria-label={`下移欄位 ${f.label}`}
                                  onClick={() => moveFieldInGroup(f.id, 'down')}
                                  disabled={idx === group.items.length - 1}
                                  className="text-ink-faint hover:text-ink disabled:opacity-20 leading-none"
                                >
                                  <ChevronDown size={11} />
                                </button>
                              </div>

                              {/* 欄位名稱 */}
                              <input
                                aria-label={`欄位名稱 ${f.label}`}
                                className="flex-1 min-w-0 bg-surface/70 border border-edge/60 rounded px-2 py-1 text-xs text-ink outline-none focus:border-accent"
                                value={f.label}
                                onChange={(e) => renameField(f.id, e.target.value)}
                              />

                              {/* 重複名稱提醒 */}
                              {isDup && (
                                <span
                                  title="與其他欄位名稱重複"
                                  className="text-[10px] px-1.5 py-0.5 rounded bg-warning/15 text-warning border border-warning/30 shrink-0"
                                >
                                  重複
                                </span>
                              )}

                              {/* 已填專案數（固定寬度對齊） */}
                              <span
                                title={usedCount > 0 ? `目前有 ${usedCount} 個專案已填寫此欄` : '尚無專案填寫'}
                                className={`w-10 text-center text-[10px] font-mono tabular-nums px-1 py-0.5 rounded shrink-0 ${
                                  usedCount > 0
                                    ? 'bg-surface text-ink-subtle'
                                    : 'text-ink-faint/70'
                                }`}
                              >
                                {usedCount > 0 ? `${usedCount}案` : '空'}
                              </span>

                              {/* 分組切換下拉（固定寬度對齊） */}
                              <select
                                aria-label={`切換分組 ${f.label}`}
                                value={group.key}
                                onChange={(e) => {
                                  const val = e.target.value;
                                  if (val === NEW_GROUP_SENTINEL) {
                                    setNewGroupForFieldId(f.id);
                                    setFieldNewGroupDraft('');
                                  } else {
                                    setFieldGroup(f.id, val);
                                  }
                                }}
                                className="w-[5.25rem] bg-surface/70 border border-edge/60 rounded px-1.5 py-1 text-[11px] text-ink-subtle outline-none shrink-0"
                              >
                                <option value="" className="bg-panel text-ink">
                                  {UNGROUPED_LABEL}
                                </option>
                                {namedGroupKeys.map((gk) => (
                                  <option key={gk} value={gk} className="bg-panel text-ink">
                                    {gk}
                                  </option>
                                ))}
                                <option value={NEW_GROUP_SENTINEL} className="bg-panel text-accent">
                                  ＋ 新分組...
                                </option>
                              </select>

                                {/* 跨分頁搬移（僅多於 1 個分頁時顯示） */}
                                {sheets.length > 1 && (
                                  <select
                                    aria-label={`移至分頁 ${f.label}`}
                                    title="將此欄位搬移至其他總表分頁"
                                    value={resolvedSheetId}
                                    onChange={(e) => setFieldSheet(f.id, e.target.value)}
                                    className="max-w-[5rem] bg-surface/70 border border-edge/60 rounded px-1 py-1 text-[11px] text-ink-muted outline-none shrink-0"
                                  >
                                    {sheets.map((s) => (
                                      <option key={s.id} value={s.id} className="bg-panel text-ink">
                                        {s.name}
                                      </option>
                                    ))}
                                  </select>
                                )}

                                {/* 型別下拉：文字 / 驗證狀態（固定寬度避免左右跳動） */}
                              <select
                                aria-label={`欄位型別 ${f.label}`}
                                className={`w-[5.25rem] bg-surface/70 border rounded px-1.5 py-1 text-[11px] outline-none shrink-0 ${
                                  f.type === '驗證狀態'
                                    ? 'border-accent/40 text-accent'
                                    : 'border-edge/60 text-ink-subtle'
                                }`}
                                value={f.type}
                                onChange={(e) => changeFieldType(f.id, e.target.value as SpecFieldType)}
                              >
                                {TYPE_OPTIONS.map((t) => (
                                  <option key={t} value={t} className="bg-panel text-ink">
                                    {t}
                                  </option>
                                ))}
                              </select>

                              {/* 刪除鈕 */}
                              {confirming ? (
                                <div className="flex items-center gap-1.5 shrink-0 text-[11px]">
                                  <button
                                    type="button"
                                    onClick={() => handleConfirmDelete(f.id)}
                                    className="text-danger font-medium hover:underline whitespace-nowrap"
                                  >
                                    {usedCount > 0 ? `清空${usedCount}案刪除` : '確認刪除'}
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setConfirmDeleteId(null)}
                                    className="text-ink-faint hover:text-ink-subtle"
                                  >
                                    取消
                                  </button>
                                </div>
                              ) : (
                                <button
                                  type="button"
                                  aria-label={`刪除欄位 ${f.label}`}
                                  onClick={() => setConfirmDeleteId(f.id)}
                                  className="text-ink-faint hover:text-danger p-1 shrink-0"
                                >
                                  <Trash2 size={13} />
                                </button>
                              )}
                            </div>

                            {/* 新分組輸入框 */}
                            {newGroupForFieldId === f.id && (
                              <div className="pl-7 flex items-center gap-1.5">
                                <input
                                  autoFocus
                                  aria-label="輸入新分組名稱"
                                  className="flex-1 bg-surface border border-accent rounded px-2 py-1 text-xs text-ink outline-none"
                                  placeholder="輸入新分組名稱（例：AML02）"
                                  value={fieldNewGroupDraft}
                                  onChange={(e) => setFieldNewGroupDraft(e.target.value)}
                                  onKeyDown={(e) => {
                                    if (e.key === 'Enter') commitFieldNewGroup(f.id);
                                    if (e.key === 'Escape') setNewGroupForFieldId(null);
                                  }}
                                />
                                <button
                                  type="button"
                                  onClick={() => commitFieldNewGroup(f.id)}
                                  className="text-xs px-2 py-1 rounded bg-accent/20 text-accent"
                                >
                                  套用
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setNewGroupForFieldId(null)}
                                  className="text-xs text-ink-faint hover:text-ink"
                                >
                                  取消
                                </button>
                              </div>
                            )}
                          </div>
                        );
                      })}

                      {/* 組內快速新增區（單筆 / 批次） */}
                      {isAddingHere && (
                        <div className="mt-2 rounded-lg border border-accent/35 bg-panel/90 p-2.5 space-y-2">
                          <div className="flex items-center justify-between gap-2">
                            <div className="flex items-center gap-1 text-[11px]">
                              <button
                                type="button"
                                onClick={() => setAddMode('single')}
                                className={`px-2 py-0.5 rounded ${
                                  addMode === 'single'
                                    ? 'bg-accent/20 text-accent font-medium'
                                    : 'text-ink-muted hover:text-ink'
                                }`}
                              >
                                單筆新增
                              </button>
                              <button
                                type="button"
                                onClick={() => setAddMode('batch')}
                                className={`px-2 py-0.5 rounded ${
                                  addMode === 'batch'
                                    ? 'bg-accent/20 text-accent font-medium'
                                    : 'text-ink-muted hover:text-ink'
                                }`}
                              >
                                批次新增
                              </button>
                            </div>
                            <button
                              type="button"
                              onClick={() => setAddingInGroupKey(null)}
                              className="text-ink-faint hover:text-ink"
                              aria-label="關閉新增區塊"
                            >
                              <X size={13} />
                            </button>
                          </div>

                          {addMode === 'single' ? (
                            <div className="flex items-center gap-1.5">
                              <input
                                autoFocus
                                aria-label={`新增到 ${group.title} 的欄位名稱`}
                                className="flex-1 min-w-0 bg-surface border border-edge rounded px-2 py-1 text-xs text-ink outline-none focus:border-accent"
                                placeholder={`新增到「${group.title}」的欄位名稱...`}
                                value={singleLabel}
                                onChange={(e) => setSingleLabel(e.target.value)}
                                onKeyDown={(e) => e.key === 'Enter' && handleSingleAdd(group.key)}
                              />
                              <select
                                aria-label="單筆新增型別"
                                value={singleType}
                                onChange={(e) => setSingleType(e.target.value as SpecFieldType)}
                                className="bg-surface border border-edge rounded px-1.5 py-1 text-xs text-ink-subtle outline-none"
                              >
                                {TYPE_OPTIONS.map((t) => (
                                  <option key={t} value={t} className="bg-panel text-ink">
                                    {t}
                                  </option>
                                ))}
                              </select>
                              <button
                                type="button"
                                disabled={!singleLabel.trim()}
                                onClick={() => handleSingleAdd(group.key)}
                                className="text-xs px-2.5 py-1 rounded bg-accent/20 border border-accent/40 text-accent hover:bg-accent/30 disabled:opacity-40 shrink-0"
                              >
                                新增
                              </button>
                            </div>
                          ) : (
                            <div className="space-y-2">
                              <div className="flex items-center gap-1.5">
                                <input
                                  aria-label="批次基底前綴"
                                  className="flex-1 min-w-0 bg-surface border border-edge rounded px-2 py-1 text-xs text-ink outline-none focus:border-accent"
                                  placeholder="前綴（選填，例：AML01 Reliability）"
                                  value={batchPrefix}
                                  onChange={(e) => setBatchPrefix(e.target.value)}
                                />
                                <select
                                  aria-label="批次新增型別"
                                  value={batchType}
                                  onChange={(e) => setBatchType(e.target.value as SpecFieldType)}
                                  className="bg-surface border border-edge rounded px-1.5 py-1 text-xs text-ink-subtle outline-none"
                                >
                                  {TYPE_OPTIONS.map((t) => (
                                    <option key={t} value={t} className="bg-panel text-ink">
                                      {t}
                                    </option>
                                  ))}
                                </select>
                              </div>
                              <textarea
                                autoFocus
                                rows={2}
                                aria-label="批次項目清單"
                                className="w-full bg-surface border border-edge rounded px-2 py-1 text-xs text-ink outline-none focus:border-accent resize-y"
                                placeholder="輸入多項名稱，以逗號或換行分隔（例：480GB, 960GB, 1920GB, 3840GB）"
                                value={batchItemsText}
                                onChange={(e) => setBatchItemsText(e.target.value)}
                              />
                              <div className="flex items-center justify-between gap-2">
                                <span className="text-[11px] text-ink-faint truncate">
                                  {parsedBatchLabels.length > 0
                                    ? `將新增 ${parsedBatchLabels.length} 欄：${parsedBatchLabels.slice(0, 2).join('、')}${
                                        parsedBatchLabels.length > 2 ? '…' : ''
                                      }`
                                    : '每行或逗號隔開建立一欄'}
                                </span>
                                <button
                                  type="button"
                                  disabled={parsedBatchLabels.length === 0}
                                  onClick={() => handleBatchAdd(group.key)}
                                  className="text-xs px-2.5 py-1 rounded bg-accent/20 border border-accent/40 text-accent hover:bg-accent/30 disabled:opacity-40 shrink-0"
                                >
                                  批次新增 ({parsedBatchLabels.length})
                                </button>
                              </div>
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  )}
                </section>
              );
            })
          )}
        </div>

        {/* 底部固定列：快速新增欄位或新分組 */}
        <div className="border-t border-edge bg-surface/60 px-4 py-3 space-y-2">
          <div className="text-[11px] font-medium text-ink-muted">新增欄位／建立新分組</div>
          <datalist id="drawer-spec-group-suggestions">
            {namedGroupKeys.map((g) => (
              <option key={g} value={g} />
            ))}
          </datalist>
          <div className="flex items-center gap-1.5 flex-wrap">
            <input
              aria-label="新規格欄位名稱"
              className="flex-1 min-w-[9rem] bg-panel border border-edge rounded-lg px-2.5 py-1.5 text-xs text-ink outline-none focus:border-accent"
              placeholder="欄位名稱（例：PCBA Approve）"
              value={footerFieldName}
              onChange={(e) => setFooterFieldName(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && handleFooterAdd()}
            />
            <input
              aria-label="新規格欄位分組"
              list="drawer-spec-group-suggestions"
              className="w-28 bg-panel border border-edge rounded-lg px-2 py-1.5 text-xs text-ink outline-none focus:border-accent"
              placeholder="分組（選填）"
              value={footerGroupName}
              onChange={(e) => setFooterGroupName(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && handleFooterAdd()}
            />
            <select
              aria-label="新規格欄位型別"
              className="bg-panel border border-edge rounded-lg px-2 py-1.5 text-xs text-ink outline-none"
              value={footerFieldType}
              onChange={(e) => setFooterFieldType(e.target.value as SpecFieldType)}
            >
              {TYPE_OPTIONS.map((t) => (
                <option key={t} value={t} className="bg-panel text-ink">
                  {t}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={handleFooterAdd}
              disabled={!footerFieldName.trim()}
              className="flex items-center gap-1 text-xs px-3 py-1.5 rounded-lg bg-accent/20 border border-accent/40 text-accent hover:bg-accent/30 disabled:opacity-40 shrink-0"
            >
              <Plus size={13} /> 新增
            </button>
          </div>
        </div>
      </aside>
    </div>
  );
}
