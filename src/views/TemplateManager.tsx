import { useState } from 'react';
import { Copy, Plus, Star, Trash2 } from 'lucide-react';
import type { useTemplates } from '../hooks/useTemplates';
import StepEditor from '../components/settings/StepEditor';
import { estimateWidthCh } from '../services/textWidth';

interface TemplateManagerProps {
  templatesApi: ReturnType<typeof useTemplates>;
}

export default function TemplateManager({ templatesApi }: TemplateManagerProps) {
  const {
    categories, templates,
    addCategory, renameCategory, deleteCategory,
    addTemplate, duplicateTemplate, deleteTemplate,
    renameTemplate, setDefaultTemplate, updateTemplateSteps
  } = templatesApi;

  const [activeCategoryId, setActiveCategoryId] = useState<string | null>(null);
  const [selectedTemplateId, setSelectedTemplateId] = useState<string | null>(null);
  const [newCategoryName, setNewCategoryName] = useState('');
  const [newTemplateName, setNewTemplateName] = useState('');

  const catId =
    (activeCategoryId && categories.some((c) => c.id === activeCategoryId) ? activeCategoryId : null)
    ?? categories[0]?.id
    ?? null;
  const templatesInCat = templates.filter((t) => t.categoryId === catId);
  const activeTemplate = templates.find((t) => t.id === selectedTemplateId) ?? null;

  function handleAddCategory() {
    if (!newCategoryName.trim()) return;
    addCategory(newCategoryName.trim());
    setNewCategoryName('');
  }

  function handleAddTemplate() {
    if (!catId || !newTemplateName.trim()) return;
    const id = addTemplate(catId, newTemplateName.trim());
    setSelectedTemplateId(id);
    setNewTemplateName('');
  }

  function handleDelete(id: string) {
    if (!confirm('確定刪除這份範本？')) return;
    deleteTemplate(id);
    if (selectedTemplateId === id) setSelectedTemplateId(null);
  }

  return (
    <div className="flex flex-col h-full">
      <h1 className="text-2xl font-semibold mb-1">範本管理</h1>
      <p className="text-ink-muted mb-4 text-sm">分類、範本、步驟都可以自由新增/編輯，資料存在瀏覽器本機。</p>

      {/* Category chips */}
      <section className="mb-4">
        <div className="flex flex-wrap items-center gap-2">
          {categories.map((c) => (
            <div
              key={c.id}
              className={`group flex items-center gap-2 pl-3 pr-2 py-1.5 rounded-full text-sm cursor-pointer border ${
                catId === c.id
                  ? 'bg-accent/20 text-accent border-accent/40'
                  : 'text-ink-subtle border-edge hover:bg-surface'
              }`}
              onClick={() => { setActiveCategoryId(c.id); setSelectedTemplateId(null); }}
            >
              <input
                className="bg-transparent outline-none"
                style={{ width: `${estimateWidthCh(c.name)}ch` }}
                value={c.name}
                onClick={(e) => e.stopPropagation()}
                onChange={(e) => renameCategory(c.id, e.target.value)}
              />
              <button
                className="opacity-0 group-hover:opacity-100 text-ink-faint hover:text-danger"
                onClick={(e) => {
                  e.stopPropagation();
                  if (confirm(`刪除分類「${c.name}」？底下的範本也會一併刪除。`)) {
                    deleteCategory(c.id);
                    if (activeCategoryId === c.id) {
                      setActiveCategoryId(null);
                      setSelectedTemplateId(null);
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

      {/* Master-detail */}
      <div className="flex gap-4 flex-1" style={{ minHeight: '500px' }}>
        {/* Left: template list */}
        <div className="w-60 shrink-0 flex flex-col bg-panel/60 border border-edge rounded-xl overflow-hidden">
          <div className="flex items-center justify-between px-3 py-2 border-b border-edge">
            <span className="text-xs font-semibold text-ink-muted">範本</span>
          </div>
          <div className="flex-1 overflow-y-auto">
            {templatesInCat.length === 0 && (
              <p className="text-xs text-ink-faint text-center mt-6 px-3">還沒有範本，點下方 + 新增</p>
            )}
            {templatesInCat.map((t) => {
              const isActive = selectedTemplateId === t.id;
              return (
                <button
                  key={t.id}
                  onClick={() => setSelectedTemplateId(t.id)}
                  className={`w-full text-left px-3 py-3 border-b border-edge hover:bg-surface transition-colors ${
                    isActive ? 'bg-surface border-l-2 border-l-accent' : ''
                  }`}
                >
                  <div className="flex items-center gap-1.5">
                    {t.isDefault && <Star size={11} className="text-warning fill-warning shrink-0" />}
                    <span className="text-sm text-ink truncate">{t.name}</span>
                  </div>
                  <div className="text-xs text-ink-faint mt-0.5">{t.steps.length} 個步驟</div>
                </button>
              );
            })}
          </div>
          {/* Add template */}
          <div className="border-t border-edge px-3 py-2 flex items-center gap-1">
            <input
              className="flex-1 bg-surface rounded px-2 py-1 text-xs disabled:opacity-40"
              placeholder="新範本名稱"
              value={newTemplateName}
              disabled={!catId}
              onChange={(e) => setNewTemplateName(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && handleAddTemplate()}
            />
            <button
              onClick={handleAddTemplate}
              disabled={!catId}
              className="text-accent hover:text-accent/80 p-1 disabled:opacity-40 shrink-0"
            >
              <Plus size={15} />
            </button>
          </div>
        </div>

        {/* Right: editor */}
        <div className="flex-1 overflow-y-auto bg-panel/60 border border-edge rounded-xl p-4">
          {!activeTemplate ? (
            <div className="h-full flex items-center justify-center text-ink-faint text-sm">選擇或新增一份範本</div>
          ) : (
            <>
              {/* Toolbar */}
              <div className="flex items-center gap-3 mb-5">
                <input
                  className="flex-1 max-w-sm bg-surface rounded px-2 py-1.5 text-base font-semibold outline-none"
                  value={activeTemplate.name}
                  onChange={(e) => renameTemplate(activeTemplate.id, e.target.value)}
                />
                <button
                  onClick={() => setDefaultTemplate(activeTemplate.categoryId, activeTemplate.id)}
                  className={`text-xs px-3 py-1.5 rounded-lg border shrink-0 ${
                    activeTemplate.isDefault
                      ? 'border-warning text-warning'
                      : 'border-edge text-ink-muted hover:border-accent/40'
                  }`}
                >
                  {activeTemplate.isDefault ? '✓ 預設範本' : '設為預設'}
                </button>
                <button
                  title="複製範本"
                  onClick={() => {
                    const clonedId = duplicateTemplate(activeTemplate.id);
                    if (clonedId) setSelectedTemplateId(clonedId);
                  }}
                  className="text-ink-muted hover:text-accent/80 p-1.5"
                >
                  <Copy size={15} />
                </button>
                <button
                  title="刪除範本"
                  onClick={() => handleDelete(activeTemplate.id)}
                  className="text-ink-muted hover:text-danger p-1.5"
                >
                  <Trash2 size={15} />
                </button>
              </div>

              <StepEditor
                steps={activeTemplate.steps}
                onChange={(steps) => updateTemplateSteps(activeTemplate.id, steps)}
              />
            </>
          )}
        </div>
      </div>
    </div>
  );
}
