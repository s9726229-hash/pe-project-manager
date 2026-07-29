import { Plus } from 'lucide-react';
import type { Case } from '../../types';
import { computeCaseProgress, getCurrentStepNames, isCaseDone } from '../../services/caseUtils';

interface CaseListProps {
  cases: Case[];
  onOpen: (id: string) => void;
  onNewCase: () => void;
}

export default function CaseList({ cases, onOpen, onNewCase }: CaseListProps) {
  return (
    <div>
      <div className="flex items-center justify-between mb-4">
        <h2 className="text-sm font-semibold text-ink-subtle">問題/ECN/替代料案件</h2>
        <button
          onClick={onNewCase}
          className="flex items-center gap-1 text-sm bg-accent text-canvas hover:bg-accent/80 rounded-lg px-3 py-1.5"
        >
          <Plus size={16} /> 新增案件
        </button>
      </div>

      {cases.length === 0 && <p className="text-ink-faint text-sm">還沒有案件。</p>}

      {cases.length > 0 && (
        <div className="border border-edge rounded-xl overflow-hidden">
          <table className="w-full text-sm">
            <thead className="bg-panel text-ink-muted text-xs">
              <tr>
                <th className="text-left px-4 py-2">案件名稱</th>
                <th className="text-left px-4 py-2">類型</th>
                <th className="text-left px-4 py-2">開案日期</th>
                <th className="text-left px-4 py-2">目前卡在</th>
                <th className="text-left px-4 py-2">進度%</th>
                <th className="text-left px-4 py-2">狀態</th>
              </tr>
            </thead>
            <tbody>
              {cases.map((c) => {
                const done = isCaseDone(c);
                const currentSteps = getCurrentStepNames(c);
                return (
                  <tr key={c.id} className="border-t border-edge hover:bg-panel/60 cursor-pointer" onClick={() => onOpen(c.id)}>
                    <td className="px-4 py-3 font-medium">{c.name}</td>
                    <td className="px-4 py-3 text-ink-muted">{c.caseTypeLabel}</td>
                    <td className="px-4 py-3 text-ink-muted">{c.openDate}</td>
                    <td className="px-4 py-3 text-ink-muted">{done ? '—' : currentSteps.join('、') || '—'}</td>
                    <td className="px-4 py-3 text-ink-muted">{computeCaseProgress(c)}%</td>
                    <td className="px-4 py-3">
                      <span className={`text-xs px-2 py-0.5 rounded ${done ? 'text-emerald-400 bg-emerald-400/10' : 'text-amber-400 bg-amber-400/10'}`}>
                        {done ? '已結案' : '未結案'}
                      </span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
