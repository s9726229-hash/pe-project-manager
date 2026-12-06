import { useState } from 'react';
import { ChevronDown, ChevronUp, Plus, Trash2 } from 'lucide-react';
import type { SpecFieldType } from '../types';
import type { useSpecFields } from '../hooks/useSpecFields';

interface SpecFieldsProps {
  specFieldsApi: ReturnType<typeof useSpecFields>;
  onConvertFieldValues?: (fieldId: string, toList: boolean) => void;
  onRemoveFieldValues?: (fieldId: string) => void;
}

const TYPE_OPTIONS: SpecFieldType[] = ['文字', '長文字', '選項', '人員', '驗證狀態', '清單'];

export default function SpecFields({ specFieldsApi, onConvertFieldValues, onRemoveFieldValues }: SpecFieldsProps) {
  const { fields, addField, renameField, changeFieldType, setFieldOptions, deleteField, moveField } = specFieldsApi;

  const [newLabel, setNewLabel] = useState('');
  const [newType, setNewType] = useState<SpecFieldType>('文字');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [optionDrafts, setOptionDrafts] = useState<Record<string, string>>({});

  function handleAdd() {
    if (!newLabel.trim()) return;
    addField(newLabel.trim(), newType);
    setNewLabel('');
  }

  function handleOptionsInput(id: string, raw: string) {
    setOptionDrafts((prev) => ({ ...prev, [id]: raw }));
    const options = raw
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    setFieldOptions(id, options);
  }

  function handleTypeChange(id: string, prevType: SpecFieldType, nextType: SpecFieldType) {
    changeFieldType(id, nextType);
    if ((prevType === '清單') !== (nextType === '清單')) {
      onConvertFieldValues?.(id, nextType === '清單');
    }
  }

  function handleConfirmDelete(id: string) {
    deleteField(id);
    onRemoveFieldValues?.(id);
    setConfirmDeleteId(null);
  }

  return (
    <div className="max-w-3xl">
      <h1 className="text-2xl font-semibold mb-1">規格欄位</h1>
      <p className="text-ink-muted mb-6 text-sm">
        專案總表併入的規格資料，欄位可以自由新增/改名/改型別/排序。「選項」型別只是建議清單，仍然可以自行輸入清單以外的文字。
      </p>

      <div className="bg-panel/60 border border-edge rounded-xl overflow-hidden mb-4">
        {fields.length === 0 && (
          <p className="text-sm text-ink-faint text-center py-8">尚未新增任何規格欄位，用下方表單新增第一個。</p>
        )}
        {fields.map((f, idx) => (
          <div key={f.id} className="border-b border-edge last:border-b-0 px-4 py-3">
            <div className="flex items-center gap-2">
              <div className="flex flex-col shrink-0">
                <button
                  onClick={() => moveField(f.id, 'up')}
                  disabled={idx === 0}
                  className="text-ink-faint hover:text-ink disabled:opacity-20"
                >
                  <ChevronUp size={14} />
                </button>
                <button
                  onClick={() => moveField(f.id, 'down')}
                  disabled={idx === fields.length - 1}
                  className="text-ink-faint hover:text-ink disabled:opacity-20"
                >
                  <ChevronDown size={14} />
                </button>
              </div>

              <input
                className="flex-1 min-w-0 bg-surface rounded px-2 py-1.5 text-sm"
                value={f.label}
                onChange={(e) => renameField(f.id, e.target.value)}
              />

              <select
                className="bg-surface rounded px-2 py-1.5 text-sm shrink-0"
                value={f.type}
                onChange={(e) => handleTypeChange(f.id, f.type, e.target.value as SpecFieldType)}
              >
                {TYPE_OPTIONS.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>

              {confirmDeleteId === f.id ? (
                <div className="flex items-center gap-1 text-xs shrink-0">
                  <span className="text-ink-muted">確認刪除？</span>
                  <button onClick={() => handleConfirmDelete(f.id)} className="text-danger hover:text-danger">
                    確認
                  </button>
                  <button onClick={() => setConfirmDeleteId(null)} className="text-ink-faint hover:text-ink-subtle">
                    取消
                  </button>
                </div>
              ) : (
                <button
                  onClick={() => setConfirmDeleteId(f.id)}
                  className="text-ink-faint hover:text-danger p-1 shrink-0"
                  title="刪除欄位"
                >
                  <Trash2 size={15} />
                </button>
              )}
            </div>

            {f.type === '選項' && (
              <div className="mt-2 pl-6">
                <input
                  className="w-full bg-surface rounded px-2 py-1 text-xs"
                  placeholder="建議選項，用逗號分隔（例：BGA152, BGA154, BGA178）"
                  value={optionDrafts[f.id] ?? (f.options ?? []).join(', ')}
                  onChange={(e) => handleOptionsInput(f.id, e.target.value)}
                />
              </div>
            )}
          </div>
        ))}
      </div>

      <div className="flex items-center gap-2">
        <input
          className="flex-1 bg-surface rounded px-3 py-2 text-sm"
          placeholder="新欄位名稱"
          value={newLabel}
          onChange={(e) => setNewLabel(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && handleAdd()}
        />
        <select
          className="bg-surface rounded px-3 py-2 text-sm"
          value={newType}
          onChange={(e) => setNewType(e.target.value as SpecFieldType)}
        >
          {TYPE_OPTIONS.map((t) => (
            <option key={t} value={t}>
              {t}
            </option>
          ))}
        </select>
        <button
          onClick={handleAdd}
          className="flex items-center gap-1 px-3 py-2 text-sm bg-accent text-canvas hover:bg-accent/80 rounded-lg shrink-0"
        >
          <Plus size={15} /> 新增欄位
        </button>
      </div>
    </div>
  );
}
