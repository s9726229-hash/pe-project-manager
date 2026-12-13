import { useEffect, useRef, useState } from 'react';
import {
  ChevronDown,
  ChevronRight,
  ChevronsDownUp,
  ChevronsUpDown,
  Copy,
  Folder,
  FolderCog,
  FolderOpen,
  Plus,
  Star,
  Trash2,
} from 'lucide-react';
import type { useTemplates } from '../hooks/useTemplates';
import type { Template } from '../types';
import ListManagerDrawer from '../components/common/ListManagerDrawer';
import StepEditor, { computeTemplateSummary } from '../components/settings/StepEditor';

interface TemplateManagerProps {
  templatesApi: ReturnType<typeof useTemplates>;
}

function formatSummaryText(template: Template): string {
  const { stageCount, leafCount, totalDays } = computeTemplateSummary(template.steps);
  if (leafCount === 0) return '尚未新增步驟';
  const parts: string[] = [];
  if (stageCount > 0) parts.push(`${stageCount} 階段`);
  parts.push(`${leafCount} 項`);
  if (totalDays > 0) parts.push(`${totalDays} 天`);
  return parts.join(' · ');
}

export default function TemplateManager({ templatesApi }: TemplateManagerProps) {
  const {
    categories,
    templates,
    addCategory,
    renameCategory,
    moveCategory,
    reorderCategory,
    deleteCategory,
    addTemplate,
    duplicateTemplate,
    deleteTemplate,
    renameTemplate,
    moveTemplateCategory,
    setDefaultTemplate,
    updateTemplateSteps,
  } = templatesApi;

  const [selectedTemplateId, setSelectedTemplateId] = useState<string | null>(null);
  const [expandedCatIds, setExpandedCatIds] = useState<Set<string>>(() => new Set());
  const [managingCategories, setManagingCategories] = useState(false);
  const [confirmDeleteTemplateId, setConfirmDeleteTemplateId] = useState<string | null>(null);
  const [collapseSignal, setCollapseSignal] = useState<{ collapsed: boolean; seq: number } | undefined>(undefined);
  const [allStagesCollapsed, setAllStagesCollapsed] = useState(true);
  const nameInputRef = useRef<HTMLInputElement>(null);
  const [focusName, setFocusName] = useState(false);

  // 預設自動選中「專案階段範本」的預設範本（或任一預設／第一份範本），進來右側不再一片空白
  const defaultPick =
    templates.find((t) => t.categoryId === categories[0]?.id && t.isDefault) ??
    templates.find((t) => t.isDefault) ??
    templates[0] ??
    null;
  const activeTemplate = templates.find((t) => t.id === selectedTemplateId) ?? defaultPick;

  useEffect(() => {
    if (focusName) {
      nameInputRef.current?.select();
      setFocusName(false);
    }
  }, [focusName, selectedTemplateId]);

  useEffect(() => {
    setAllStagesCollapsed(true);
    setCollapseSignal(undefined);
    setConfirmDeleteTemplateId(null);
  }, [activeTemplate?.id]);

  const allCatsCollapsed = categories.length > 0 && categories.every((c) => !expandedCatIds.has(c.id));

  function toggleCategoryCollapse(id: string) {
    setExpandedCatIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function handleToggleAllCategories() {
    if (allCatsCollapsed) {
      setExpandedCatIds(new Set(categories.map((c) => c.id)));
    } else {
      setExpandedCatIds(new Set());
    }
  }

  function handleCreateTemplate(targetCategoryId?: string) {
    const catId = targetCategoryId ?? activeTemplate?.categoryId ?? categories[0]?.id;
    if (!catId) return;
    const id = addTemplate(catId, '新範本');
    setExpandedCatIds((prev) => {
      const next = new Set(prev);
      next.add(catId);
      return next;
    });
    setSelectedTemplateId(id);
    setFocusName(true);
  }

  function handleConfirmDeleteTemplate(id: string) {
    deleteTemplate(id);
    setConfirmDeleteTemplateId(null);
    if (selectedTemplateId === id) setSelectedTemplateId(null);
  }

  function handleToggleAllStages() {
    const next = !allStagesCollapsed;
    setAllStagesCollapsed(next);
    setCollapseSignal((prev) => ({ collapsed: next, seq: (prev?.seq ?? 0) + 1 }));
  }

  const activeSummary = activeTemplate ? computeTemplateSummary(activeTemplate.steps) : null;
  const activeHasGroups = !!activeTemplate && activeTemplate.steps.some((s) => s.subSteps && s.subSteps.length > 0);

  return (
    <div className="flex flex-col h-full">
      {/* 頂部標題與控制列（與知識庫、專案頁一致） */}
      <div className="mb-4 flex items-center justify-between gap-3 flex-wrap">
        <div className="flex items-baseline gap-2.5 flex-wrap">
          <h1 className="text-2xl font-semibold">範本管理</h1>
          <span className="text-xs text-ink-faint tabular-nums">
            {templates.length} 份 · {categories.length} 分類
          </span>
          <span className="text-xs text-ink-faint">
            · 修改範本僅套用於未來新建專案，不影響既有專案排程
          </span>
        </div>
        <div className="flex items-center gap-2.5 flex-wrap">
          <button
            type="button"
            onClick={() => setManagingCategories((v) => !v)}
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
            onClick={() => handleCreateTemplate()}
            disabled={categories.length === 0}
            className="flex items-center gap-1 text-sm bg-accent text-canvas hover:bg-accent/80 disabled:opacity-40 rounded-lg px-3 py-1.5"
          >
            <Plus size={16} /> 新增範本
          </button>
        </div>
      </div>

      {/* 右側抽屜式範本分類管理 */}
      <ListManagerDrawer
        open={managingCategories}
        onClose={() => setManagingCategories(false)}
        title="範本分類管理"
        countSummary={`${categories.length} 分類`}
        hint="拖曳可調整分類順序 · 刪除分類時可將底下範本安全移轉至其他分類"
        itemNoun="分類"
        closeAriaLabel="關閉分類管理"
        emptyMessage="目前尚未建立任何範本分類。"
        addPlaceholder="新分類名稱..."
        duplicateAddMessage="此分類名稱已存在，請輸入不同名稱。"
        items={categories.map((c) => {
          const count = templates.filter((t) => t.categoryId === c.id).length;
          return {
            id: c.id,
            name: c.name,
            count,
            countLabel: `${count} 份`,
            isEmpty: count === 0,
          };
        })}
        onAdd={(name) => { addCategory(name); }}
        onRename={renameCategory}
        onMove={moveCategory}
        onReorder={reorderCategory}
        onDelete={deleteCategory}
        reassignMode="required-if-others"
        reassignLabel={(item) => `將 ${item.count} 份範本移至`}
        emptyDeleteConfirm="確認刪除此空分類？"
        noOtherDeleteWarning={(item) => `確認刪除此分類與底下 ${item.count} 份範本？（無其他分類可移轉）`}
      />

      {/* Master-detail（左右獨立捲動，同知識庫結構） */}
      <div className="flex gap-4 flex-1 min-h-[540px] h-[calc(100vh-8.5rem)]">
        {/* 左側分類樹狀目錄 */}
        <aside className="w-72 shrink-0 flex flex-col bg-panel/60 border border-edge rounded-xl overflow-hidden">
          {categories.length > 0 && (
            <div className="flex items-center justify-between gap-2 px-3 py-2 border-b border-edge shrink-0">
              <span className="text-xs font-medium text-ink-muted">範本分類</span>
              <button
                type="button"
                onClick={handleToggleAllCategories}
                title={allCatsCollapsed ? '全部展開分類' : '全部收合分類'}
                aria-label={allCatsCollapsed ? '全部展開分類' : '全部收合分類'}
                className="flex h-6 w-6 items-center justify-center rounded-md border border-edge bg-surface text-ink-muted hover:text-ink transition-colors"
              >
                {allCatsCollapsed ? <ChevronsUpDown size={12} /> : <ChevronsDownUp size={12} />}
              </button>
            </div>
          )}
          <div className="flex-1 overflow-y-auto p-2 space-y-2.5">
            {categories.length === 0 ? (
              <p className="text-xs text-ink-faint text-center py-8 px-4">
                尚未建立分類，請點右上角「管理分類」新增。
              </p>
            ) : (
              categories.map((cat) => {
                const catTemplates = templates.filter((t) => t.categoryId === cat.id);
                const isCollapsed = !expandedCatIds.has(cat.id);
                const hasActive = !!activeTemplate && catTemplates.some((t) => t.id === activeTemplate.id);

                return (
                  <div key={cat.id} className="space-y-1">
                    {/* 主層級：分類標頭 */}
                    <div
                      className={`group/cat flex items-center gap-1 rounded-lg px-2 py-1.5 transition-colors ${
                        hasActive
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
                          {catTemplates.length}
                        </span>
                      </button>
                      <button
                        type="button"
                        aria-label={`在 ${cat.name} 新增範本`}
                        title={`在「${cat.name}」新增範本`}
                        onClick={() => handleCreateTemplate(cat.id)}
                        className="opacity-0 group-hover/cat:opacity-100 focus:opacity-100 text-ink-muted hover:text-accent p-0.5 rounded transition-opacity shrink-0"
                      >
                        <Plus size={13} />
                      </button>
                    </div>

                    {/* 次層級：縮排範本＋左側引導線 */}
                    {!isCollapsed && (
                      <div className="ml-3.5 border-l border-edge pl-2 space-y-0.5">
                        {catTemplates.length === 0 ? (
                          <p className="px-2 py-1 text-[11px] text-ink-faint/70">尚無範本</p>
                        ) : (
                          catTemplates.map((t) => {
                            const isActive = activeTemplate?.id === t.id;
                            return (
                              <button
                                key={t.id}
                                type="button"
                                onClick={() => setSelectedTemplateId(t.id)}
                                className={`w-full text-left rounded-md px-2.5 py-2 transition-colors ${
                                  isActive
                                    ? 'bg-accent/15 text-accent ring-1 ring-inset ring-accent/30'
                                    : 'text-ink-muted hover:bg-surface/70 hover:text-ink-subtle'
                                }`}
                              >
                                <div className="flex items-center gap-1.5 min-w-0">
                                  {t.isDefault && (
                                    <Star size={11} className="text-warning fill-warning shrink-0" aria-label="預設範本" />
                                  )}
                                  <span
                                    className={`text-xs truncate flex-1 ${
                                      isActive ? 'font-semibold text-accent' : 'font-normal text-ink-muted'
                                    }`}
                                  >
                                    {t.name}
                                  </span>
                                </div>
                                <div className="mt-0.5 text-[10px] font-mono text-ink-faint/80 truncate">
                                  {formatSummaryText(t)}
                                </div>
                              </button>
                            );
                          })
                        )}
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>
        </aside>

        {/* 右側範本編輯器 */}
        <div className="flex-1 min-w-0 flex flex-col bg-panel/60 border border-edge rounded-xl overflow-hidden">
          {!activeTemplate ? (
            <div className="flex-1 flex items-center justify-center text-ink-faint text-sm">
              選擇左側範本，或點右上角「新增範本」開始建立
            </div>
          ) : (
            <>
              {/* 固定頂部單列工具列 */}
              <div className="px-4 py-2.5 border-b border-edge flex items-center justify-between gap-2.5 flex-wrap shrink-0">
                <input
                  ref={nameInputRef}
                  aria-label="範本名稱"
                  className="flex-1 min-w-[10rem] bg-transparent text-base font-semibold outline-none text-ink border-b border-transparent hover:border-edge focus:border-accent transition-colors"
                  value={activeTemplate.name}
                  onChange={(e) => renameTemplate(activeTemplate.id, e.target.value)}
                />

                <div className="flex items-center gap-1.5 flex-wrap shrink-0">
                  <select
                    aria-label="範本所屬分類"
                    title="範本所屬分類"
                    value={activeTemplate.categoryId}
                    onChange={(e) => {
                      moveTemplateCategory(activeTemplate.id, e.target.value);
                      setExpandedCatIds((prev) => {
                        const next = new Set(prev);
                        next.add(e.target.value);
                        return next;
                      });
                    }}
                    className="h-7 max-w-[11rem] bg-surface border border-edge/80 rounded-md px-2 text-xs text-ink-subtle outline-none cursor-pointer hover:text-ink"
                  >
                    {categories.map((c) => (
                      <option key={c.id} value={c.id} className="bg-panel text-ink">
                        {c.name}
                      </option>
                    ))}
                  </select>

                  {activeSummary && (
                    <span className="text-[11px] font-mono text-ink-faint px-1 tabular-nums whitespace-nowrap">
                      {activeSummary.stageCount > 0 ? `${activeSummary.stageCount} 階段 · ` : ''}
                      {activeSummary.leafCount} 項
                      {activeSummary.totalDays > 0 ? ` · ${activeSummary.totalDays} 天` : ''}
                    </span>
                  )}

                  {activeHasGroups && (
                    <button
                      type="button"
                      onClick={handleToggleAllStages}
                      className="flex h-7 items-center gap-1 rounded-md border border-edge bg-surface/60 px-2 text-xs text-ink-muted hover:text-ink hover:bg-surface transition-colors shrink-0"
                    >
                      {allStagesCollapsed ? (
                        <>
                          <ChevronsUpDown size={12} aria-hidden="true" /> 全部展開
                        </>
                      ) : (
                        <>
                          <ChevronsDownUp size={12} aria-hidden="true" /> 全部收合
                        </>
                      )}
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => setDefaultTemplate(activeTemplate.categoryId, activeTemplate.id)}
                    className={`h-7 text-xs px-2.5 rounded-md border shrink-0 transition-colors ${
                      activeTemplate.isDefault
                        ? 'border-warning/40 bg-warning/15 text-warning font-medium'
                        : 'border-edge bg-surface/60 text-ink-muted hover:text-ink'
                    }`}
                  >
                    {activeTemplate.isDefault ? '✓ 預設範本' : '設為預設'}
                  </button>

                  <button
                    type="button"
                    title="複製範本"
                    aria-label="複製範本"
                    onClick={() => {
                      const clonedId = duplicateTemplate(activeTemplate.id);
                      if (clonedId) setSelectedTemplateId(clonedId);
                    }}
                    className="flex h-7 items-center gap-1 rounded-md border border-edge bg-surface/60 px-2 text-xs text-ink-muted hover:text-accent hover:border-accent/40 transition-colors shrink-0"
                  >
                    <Copy size={12} /> 複製
                  </button>

                  {confirmDeleteTemplateId === activeTemplate.id ? (
                    <div className="flex items-center gap-2 text-xs shrink-0">
                      <span className="text-danger">確認刪除？</span>
                      <button
                        type="button"
                        onClick={() => handleConfirmDeleteTemplate(activeTemplate.id)}
                        className="text-danger font-medium hover:underline"
                      >
                        確認
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteTemplateId(null)}
                        className="text-ink-faint hover:text-ink-subtle"
                      >
                        取消
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      title="刪除範本"
                      aria-label="刪除範本"
                      onClick={() => setConfirmDeleteTemplateId(activeTemplate.id)}
                      className="flex h-7 w-7 items-center justify-center rounded-md border border-edge/70 text-ink-faint hover:border-danger/40 hover:text-danger transition-colors shrink-0"
                    >
                      <Trash2 size={14} />
                    </button>
                  )}
                </div>
              </div>

              {/* 獨立捲動的步驟編輯區 */}
              <div className="flex-1 overflow-y-auto p-5">
                <StepEditor
                  key={activeTemplate.id}
                  steps={activeTemplate.steps}
                  defaultCollapsed
                  collapseSignal={collapseSignal}
                  onChange={(steps) => updateTemplateSteps(activeTemplate.id, steps)}
                />
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
