import { useState } from 'react';
import { Plus } from 'lucide-react';
import type { useProjects } from '../hooks/useProjects';
import type { useSpecFields } from '../hooks/useSpecFields';
import type { usePrograms } from '../hooks/usePrograms';
import type { Program, Project, SpecFieldDef, SpecFieldType } from '../types';
import { DEFAULT_PROJECT_ID } from '../hooks/useProjects';

const TYPE_OPTIONS: SpecFieldType[] = ['文字', '長文字', '選項', '人員', '驗證狀態', '清單'];

// 這幾項專案本來就有欄位可以填，總表直接抓現有資料顯示，不用重複輸入一次。
// CTL 因為常常好幾個專案共用同一個值，獨立當表頭上方的分組列，其餘留在表身當一般列。
function getCtlValue(p: Project, programs: Program[]): string {
  return programs.find((pg) => pg.id === p.programId)?.name ?? '';
}

const BUILT_IN_ROWS: { label: string; getValue: (p: Project, programs: Program[]) => string }[] = [
  { label: '機種', getValue: (p) => p.name },
  { label: 'PCB板號', getValue: (p) => p.productLine },
  { label: '備註', getValue: (p) => p.notes }
];

interface SpecMatrixProps {
  projectsApi: ReturnType<typeof useProjects>;
  specFieldsApi: ReturnType<typeof useSpecFields>;
  programsApi: ReturnType<typeof usePrograms>;
  onOpenProject: (id: string) => void;
}

function renderCell(project: Project, field: SpecFieldDef) {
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

  function handleAddRow() {
    if (!newLabel.trim()) return;
    specFieldsApi.addField(newLabel.trim(), newType);
    setNewLabel('');
  }

  return (
    <div>
      <h1 className="text-2xl font-semibold mb-1">專案總表</h1>
      <p className="text-ink-muted mb-6 text-sm">
        所有專案的規格追蹤項目一次攤開比對，點專案名稱可以跳過去（進去後切到「規格」分頁即可編輯）。想到新的確認項目就直接在下方新增一列。
      </p>

      {columns.length === 0 ? (
        <p className="text-sm text-ink-faint mb-4">尚無專案。</p>
      ) : (
        <div className="overflow-x-auto border border-edge rounded-xl bg-panel/60 mb-4">
          <table className="text-sm border-collapse">
            <thead>
              <tr className="border-b border-edge bg-surface/40">
                <th className="sticky left-0 z-10 bg-surface/40 px-3 py-2 text-left font-medium text-ink-subtle whitespace-nowrap">
                  主控/Other (CTL)
                </th>
                {columns.map((p) => {
                  const value = getCtlValue(p, programs).trim();
                  return (
                    <th key={p.id} className="px-3 py-2 text-left font-normal text-xs text-ink-subtle whitespace-nowrap">
                      {value || <span className="text-ink-faint">—</span>}
                    </th>
                  );
                })}
              </tr>
              <tr className="border-b border-edge">
                <th className="sticky left-0 z-10 bg-panel px-3 py-2 text-left font-medium text-ink-muted whitespace-nowrap">
                  規格項目
                </th>
                {columns.map((p) => (
                  <th key={p.id} className="px-3 py-2 text-left font-medium whitespace-nowrap">
                    <button onClick={() => onOpenProject(p.id)} className="text-ink hover:text-accent transition-colors">
                      {p.name}
                    </button>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {BUILT_IN_ROWS.map((row) => (
                <tr key={row.label} className="border-b border-edge bg-surface/40 hover:bg-surface transition-colors">
                  <td className="sticky left-0 z-10 bg-surface/40 px-3 py-2 font-medium text-ink-subtle whitespace-nowrap">
                    {row.label}
                  </td>
                  {columns.map((p) => {
                    const value = row.getValue(p, programs).trim();
                    return (
                      <td key={p.id} className="px-3 py-2 text-xs text-ink-subtle">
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
                fields.map((f) => (
                  <tr key={f.id} className="border-b border-edge last:border-b-0 hover:bg-surface transition-colors">
                    <td className="sticky left-0 z-10 bg-panel px-3 py-2 font-medium text-ink whitespace-nowrap">
                      {f.label}
                    </td>
                    {columns.map((p) => (
                      <td key={p.id} className="px-3 py-2">
                        {renderCell(p, f)}
                      </td>
                    ))}
                  </tr>
                ))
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
