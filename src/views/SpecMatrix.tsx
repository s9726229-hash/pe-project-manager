import { useState } from 'react';
import { Plus } from 'lucide-react';
import type { useProjects } from '../hooks/useProjects';
import type { useSpecFields } from '../hooks/useSpecFields';
import type { usePrograms } from '../hooks/usePrograms';
import type { Program, Project, SpecFieldDef, SpecFieldType } from '../types';
import type { ProjectDetailTab } from '../components/projects/ProjectDetail';
import { DEFAULT_PROJECT_ID } from '../hooks/useProjects';

const TYPE_OPTIONS: SpecFieldType[] = ['文字', '長文字', '選項', '人員', '驗證狀態', '清單'];

// 這幾項專案本來就有欄位可以填，總表直接抓現有資料顯示，不用重複輸入一次。
// CTL 因為常常好幾個專案共用同一個值，獨立當表頭上方的分組列，其餘留在表身當一般列。
function getCtlValue(p: Project, programs: Program[]): string {
  return programs.find((pg) => pg.id === p.programId)?.name ?? '';
}

const BUILT_IN_ROWS: { label: string; nowrap?: boolean; getValue: (p: Project, programs: Program[]) => string }[] = [
  { label: 'PCB板號', nowrap: true, getValue: (p) => p.productLine },
  { label: '產品等級', nowrap: true, getValue: (p) => p.grade },
  { label: '負責窗口', nowrap: true, getValue: (p) => p.owner },
  { label: '備註', getValue: (p) => p.notes }
];

interface SpecMatrixProps {
  projectsApi: ReturnType<typeof useProjects>;
  specFieldsApi: ReturnType<typeof useSpecFields>;
  programsApi: ReturnType<typeof usePrograms>;
  onOpenProject: (id: string, tab?: ProjectDetailTab) => void;
}

function renderCellDisplay(project: Project, field: SpecFieldDef) {
  const value = project.specValues?.[field.id];

  if (field.type === '清單') {
    const list = Array.isArray(value) ? value.filter(Boolean) : [];
    if (list.length === 0) return <span className="text-ink-faint">—</span>;
    return (
      <span className="text-xs text-ink-subtle" title={list.join('\n')}>
        {list.length} 項
      </span>
    );
  }

  const str = typeof value === 'string' ? value.trim() : '';
  if (!str) return <span className="text-ink-faint">—</span>;

  if (field.type === '驗證狀態') {
    const upper = str.toUpperCase();
    if (upper.includes('PASS')) {
      return <span className="text-xs px-1.5 py-0.5 rounded bg-success/15 text-success whitespace-nowrap">{str}</span>;
    }
    if (upper.includes('FAIL') || upper.includes('NG')) {
      return <span className="text-xs px-1.5 py-0.5 rounded bg-danger/15 text-danger whitespace-nowrap">{str}</span>;
    }
    return <span className="text-xs text-ink-subtle whitespace-nowrap">{str}</span>;
  }

  return (
    <span className="text-xs text-ink-subtle block max-w-[180px] truncate" title={str}>
      {str}
    </span>
  );
}

export default function SpecMatrix({ projectsApi, specFieldsApi, programsApi, onOpenProject }: SpecMatrixProps) {
  const columns = projectsApi.projects.filter((p) => p.id !== DEFAULT_PROJECT_ID);
  const fields = specFieldsApi.fields;
  const programs = programsApi.programs;

  const [newLabel, setNewLabel] = useState('');
  const [newType, setNewType] = useState<SpecFieldType>('文字');
  const [editingCell, setEditingCell] = useState<{ projectId: string; fieldId: string } | null>(null);
  const [cellDraft, setCellDraft] = useState('');

  function handleAddRow() {
    if (!newLabel.trim()) return;
    specFieldsApi.addField(newLabel.trim(), newType);
    setNewLabel('');
  }

  function startEditCell(project: Project, field: SpecFieldDef) {
    if (field.type === '清單') {
      onOpenProject(project.id, 'SPEC');
      return;
    }
    const raw = project.specValues?.[field.id];
    setEditingCell({ projectId: project.id, fieldId: field.id });
    setCellDraft(typeof raw === 'string' ? raw : '');
  }

  function commitEditCell(project: Project, fieldId: string) {
    projectsApi.updateProject(project.id, {
      specValues: { ...(project.specValues ?? {}), [fieldId]: cellDraft },
    });
    setEditingCell(null);
  }

  return (
    <div>
      <h1 className="text-2xl font-semibold mb-1">專案總表</h1>
      <p className="text-ink-muted mb-6 text-sm">
        所有專案的規格追蹤項目一次攤開比對：點儲存格可直接編輯（清單型別與專案名稱點一下即跳到該專案的「規格」分頁）。
      </p>

      {columns.length === 0 ? (
        <p className="text-sm text-ink-faint mb-4">尚無專案。</p>
      ) : (
        <div className="max-h-[calc(100vh-14rem)] overflow-auto border border-edge rounded-xl bg-panel mb-4">
          <table className="text-sm border-collapse w-max min-w-full">
            <thead className="sticky top-0 z-20">
              <tr className="border-b border-edge bg-surface">
                <th className="sticky left-0 z-30 bg-surface border-r border-edge px-3 py-2 text-left font-medium text-ink-subtle whitespace-nowrap">
                  主控/Other (CTL)
                </th>
                {columns.map((p) => {
                  const value = getCtlValue(p, programs).trim();
                  return (
                    <th key={p.id} className="bg-surface px-3 py-2 text-left font-normal text-xs text-ink-subtle whitespace-nowrap">
                      {value || <span className="text-ink-faint">—</span>}
                    </th>
                  );
                })}
              </tr>
              <tr className="border-b border-edge bg-panel">
                <th className="sticky left-0 z-30 bg-panel border-r border-edge px-3 py-2 text-left font-medium text-ink-muted whitespace-nowrap">
                  規格項目
                </th>
                {columns.map((p) => (
                  <th key={p.id} className="bg-panel px-3 py-2 text-left font-medium whitespace-nowrap align-top">
                    <button onClick={() => onOpenProject(p.id, 'SPEC')} className="text-ink hover:text-accent transition-colors text-left block">
                      <div>{p.name}</div>
                      {p.notes?.trim() && (
                        <div className="text-[11px] font-normal text-ink-faint truncate max-w-[160px]">{p.notes.trim()}</div>
                      )}
                    </button>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {BUILT_IN_ROWS.map((row) => (
                <tr key={row.label} className="border-b border-edge bg-surface/60 hover:bg-surface transition-colors">
                  <td className="sticky left-0 z-10 bg-surface border-r border-edge px-3 py-2 font-medium text-ink-subtle whitespace-nowrap">
                    {row.label}
                  </td>
                  {columns.map((p) => {
                    const value = row.getValue(p, programs).trim();
                    return (
                      <td
                        key={p.id}
                        className={`px-3 py-2 text-xs text-ink-subtle ${row.nowrap ? 'whitespace-nowrap font-mono' : ''}`}
                      >
                        {value || <span className="text-ink-faint">—</span>}
                      </td>
                    );
                  })}
                </tr>
              ))}
              {fields.length === 0 ? (
                <tr>
                  <td colSpan={columns.length + 1} className="px-3 py-6 text-center text-ink-faint text-xs">
                    尚無確認項目，用下方表單新增第一列。
                  </td>
                </tr>
              ) : (
                fields.map((f) => {
                  const datalistId = f.type === '選項' ? `matrix-opt-${f.id}` : undefined;
                  return (
                    <tr key={f.id} className="border-b border-edge last:border-b-0 hover:bg-surface/40 transition-colors">
                      <td className="sticky left-0 z-10 bg-panel border-r border-edge px-3 py-2 font-medium text-ink whitespace-nowrap">
                        {f.label}
                        {datalistId && (
                          <datalist id={datalistId}>
                            {(f.options ?? []).map((o) => <option key={o} value={o} />)}
                          </datalist>
                        )}
                      </td>
                      {columns.map((p) => {
                        const isEditing = editingCell?.projectId === p.id && editingCell?.fieldId === f.id;
                        return (
                          <td
                            key={p.id}
                            className="px-3 py-2 cursor-pointer hover:bg-surface/60 transition-colors"
                            onClick={() => { if (!isEditing) startEditCell(p, f); }}
                          >
                            {isEditing ? (
                              <input
                                autoFocus
                                list={datalistId}
                                className="w-36 bg-surface border border-accent rounded px-1.5 py-0.5 text-xs text-ink outline-none"
                                value={cellDraft}
                                onChange={(e) => setCellDraft(e.target.value)}
                                onBlur={() => commitEditCell(p, f.id)}
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter') commitEditCell(p, f.id);
                                  if (e.key === 'Escape') setEditingCell(null);
                                }}
                                onClick={(e) => e.stopPropagation()}
                              />
                            ) : (
                              renderCellDisplay(p, f)
                            )}
                          </td>
                        );
                      })}
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      )}

      <div className="flex items-center gap-2 max-w-lg">
        <input
          className="flex-1 bg-surface rounded px-3 py-2 text-sm"
          placeholder="新確認項目名稱（例：PCBA approve）"
          value={newLabel}
          onChange={(e) => setNewLabel(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && handleAddRow()}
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
          onClick={handleAddRow}
          className="flex items-center gap-1 px-3 py-2 text-sm bg-accent text-canvas hover:bg-accent/80 rounded-lg shrink-0"
        >
          <Plus size={15} /> 新增列
        </button>
      </div>
    </div>
  );
}
