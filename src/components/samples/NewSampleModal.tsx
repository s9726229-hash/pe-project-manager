import { useEffect, useState } from 'react';
import { Package, X } from 'lucide-react';
import type { Program, Project } from '../../types';
import type { NewSampleLotInput } from '../../hooks/useSamples';
import { DEFAULT_PROJECT_ID } from '../../hooks/useProjects';
import { formatProjectFullLabel } from '../../services/projectUtils';

interface NewSampleModalProps {
  open: boolean;
  projects: Project[];
  programs: Program[];
  onClose: () => void;
  onCreate: (input: NewSampleLotInput) => void;
}

const CAPACITY_PRESETS = ['512GB', '1TB', '2TB', '4TB', '8TB'];
const VENDOR_PRESETS = ['健鼎', '燿華', 'AML01', 'AML02'];

export default function NewSampleModal({
  open,
  projects,
  programs,
  onClose,
  onCreate,
}: NewSampleModalProps) {
  const [projectId, setProjectId] = useState('');
  const [pcbNo, setPcbNo] = useState('');
  const [bomPartNo, setBomPartNo] = useState('');
  const [requisitionNo, setRequisitionNo] = useState('');
  const [capacity, setCapacity] = useState('');
  const [vendor, setVendor] = useState('');
  const [totalQty, setTotalQty] = useState('5');
  const [onAccount, setOnAccount] = useState(true);
  const [note, setNote] = useState('');

  useEffect(() => {
    if (!open) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') onClose();
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const selectableProjects = projects.filter((p) => p.id !== DEFAULT_PROJECT_ID);

  function handleSelectProject(nextId: string) {
    setProjectId(nextId);
    const picked = selectableProjects.find((p) => p.id === nextId);
    if (picked?.productLine?.trim() && !pcbNo.trim()) {
      setPcbNo(picked.productLine.trim());
    }
  }

  const canSubmit =
    Boolean(requisitionNo.trim() || bomPartNo.trim() || projectId || pcbNo.trim()) && Number(totalQty) > 0;

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!canSubmit) return;
    onCreate({
      projectId: projectId || undefined,
      pcbNo: pcbNo.trim(),
      bomPartNo: bomPartNo.trim(),
      requisitionNo: requisitionNo.trim(),
      capacity: capacity.trim(),
      vendor: vendor.trim(),
      totalQty: Math.max(1, Math.floor(Number(totalQty) || 1)),
      onAccount,
      note: note.trim(),
    });
    setProjectId('');
    setPcbNo('');
    setBomPartNo('');
    setRequisitionNo('');
    setCapacity('');
    setVendor('');
    setTotalQty('5');
    setOnAccount(true);
    setNote('');
    onClose();
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4" role="dialog" aria-modal="true" aria-label="新增樣品批次">
      <div className="fixed inset-0 bg-black/45" onClick={onClose} aria-hidden="true" />

      <form
        onSubmit={handleSubmit}
        className="relative z-10 w-full max-w-lg rounded-xl border border-edge bg-panel shadow-2xl overflow-hidden"
      >
        <div className="flex items-center justify-between gap-2 border-b border-edge px-5 py-3.5">
          <div className="flex items-center gap-2">
            <Package size={16} className="text-accent shrink-0" aria-hidden="true" />
            <h2 className="text-sm font-semibold text-ink">新增樣品批次</h2>
          </div>
          <button
            type="button"
            aria-label="關閉新增樣品視窗"
            onClick={onClose}
            className="p-1 rounded text-ink-faint hover:text-ink transition-colors"
          >
            <X size={16} />
          </button>
        </div>

        <div className="p-5 space-y-4 max-h-[75vh] overflow-y-auto">
          {/* 領料單號 (RC) ＋ BOM 料號（核心識別） */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1">
              <label className="text-[11px] font-medium text-ink-faint block">領料單號 (RC)</label>
              <input
                aria-label="新樣品領料單號"
                value={requisitionNo}
                onChange={(e) => setRequisitionNo(e.target.value)}
                placeholder="例：RC2612001"
                className="w-full h-8 bg-surface border border-edge rounded-lg px-2.5 font-mono text-xs text-ink outline-none focus:border-accent"
              />
            </div>
            <div className="space-y-1">
              <label className="text-[11px] font-medium text-ink-faint block">BOM 料號</label>
              <input
                aria-label="新樣品BOM料號"
                value={bomPartNo}
                onChange={(e) => setBomPartNo(e.target.value)}
                placeholder="例：18-Q280000000"
                className="w-full h-8 bg-surface border border-edge rounded-lg px-2.5 font-mono text-xs text-ink outline-none focus:border-accent"
              />
            </div>
          </div>

          {/* 歸屬專案（選填，對應專案總表用） ＋ PCB 板號 */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1">
              <label className="text-[11px] font-medium text-ink-faint block">對應專案（選填，同步總表用）</label>
              <select
                aria-label="新樣品歸屬專案"
                value={projectId}
                onChange={(e) => handleSelectProject(e.target.value)}
                className="w-full h-8 bg-surface border border-edge rounded-lg px-2 text-xs text-ink outline-none focus:border-accent"
              >
                <option value="" className="bg-panel text-ink">不綁定專案</option>
                {selectableProjects.map((p) => (
                  <option key={p.id} value={p.id} className="bg-panel text-ink">
                    {formatProjectFullLabel(p, programs)}
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-1">
              <label className="text-[11px] font-medium text-ink-faint block">PCB 板號</label>
              <input
                aria-label="新樣品PCB板號"
                value={pcbNo}
                onChange={(e) => setPcbNo(e.target.value)}
                placeholder="選專案自動帶入，或手動輸入"
                className="w-full h-8 bg-surface border border-edge rounded-lg px-2.5 font-mono text-xs text-ink outline-none focus:border-accent"
              />
            </div>
          </div>

          {/* 容量／組態 ＋ 板廠／來源 */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <label className="text-[11px] font-medium text-ink-faint block">容量 / 組態</label>
              <input
                aria-label="新樣品容量"
                value={capacity}
                onChange={(e) => setCapacity(e.target.value)}
                placeholder="例：1TB"
                className="w-full h-8 bg-surface border border-edge rounded-lg px-2.5 text-xs text-ink outline-none focus:border-accent"
              />
              <div className="flex flex-wrap gap-1">
                {CAPACITY_PRESETS.map((cap) => (
                  <button
                    key={cap}
                    type="button"
                    onClick={() => setCapacity(cap)}
                    className={`rounded px-1.5 py-0.5 text-[10px] border transition-colors ${
                      capacity === cap
                        ? 'border-accent/50 bg-accent/15 text-accent font-medium'
                        : 'border-edge/70 bg-surface/50 text-ink-faint hover:text-ink'
                    }`}
                  >
                    {cap}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="text-[11px] font-medium text-ink-faint block">板廠 / 來源 / 版本</label>
              <input
                aria-label="新樣品板廠"
                value={vendor}
                onChange={(e) => setVendor(e.target.value)}
                placeholder="例：健鼎 / 燿華 / AML01"
                className="w-full h-8 bg-surface border border-edge rounded-lg px-2.5 text-xs text-ink outline-none focus:border-accent"
              />
              <div className="flex flex-wrap gap-1">
                {VENDOR_PRESETS.map((v) => (
                  <button
                    key={v}
                    type="button"
                    onClick={() => setVendor(v)}
                    className={`rounded px-1.5 py-0.5 text-[10px] border transition-colors ${
                      vendor === v
                        ? 'border-accent/50 bg-accent/15 text-accent font-medium'
                        : 'border-edge/70 bg-surface/50 text-ink-faint hover:text-ink'
                    }`}
                  >
                    {v}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* 總數量 ＋ 掛帳狀態 */}
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1">
              <label className="text-[11px] font-medium text-ink-faint block">領料總數（顆）</label>
              <input
                type="number"
                min={1}
                aria-label="新樣品領料總數"
                value={totalQty}
                onChange={(e) => setTotalQty(e.target.value)}
                className="w-full h-8 bg-surface border border-edge rounded-lg px-2.5 font-mono text-xs text-ink outline-none focus:border-accent"
              />
            </div>

            <div className="space-y-1">
              <label className="text-[11px] font-medium text-ink-faint block">掛帳狀態</label>
              <div className="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  aria-pressed={onAccount}
                  onClick={() => setOnAccount(true)}
                  className={`h-8 rounded-lg border text-xs transition-colors ${
                    onAccount
                      ? 'border-warning/45 bg-warning/15 text-warning font-medium'
                      : 'border-edge bg-surface/50 text-ink-muted hover:text-ink'
                  }`}
                >
                  有掛帳
                </button>
                <button
                  type="button"
                  aria-pressed={!onAccount}
                  onClick={() => setOnAccount(false)}
                  className={`h-8 rounded-lg border text-xs transition-colors ${
                    !onAccount
                      ? 'border-accent/45 bg-accent/15 text-accent font-medium'
                      : 'border-edge bg-surface/50 text-ink-muted hover:text-ink'
                  }`}
                >
                  無掛帳
                </button>
              </div>
            </div>
          </div>

          {/* 備註 */}
          <div className="space-y-1">
            <label className="text-[11px] font-medium text-ink-faint block">備註（選填）</label>
            <textarea
              aria-label="新樣品備註"
              rows={2}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="顆粒批號、特殊韌體、借用注意事項..."
              className="w-full bg-surface border border-edge rounded-lg px-2.5 py-1.5 text-xs text-ink outline-none focus:border-accent resize-y"
            />
          </div>
        </div>

        <div className="flex items-center justify-end gap-2 border-t border-edge bg-surface/40 px-5 py-3">
          <button
            type="button"
            onClick={onClose}
            className="h-8 px-3 rounded-lg border border-edge bg-surface text-xs text-ink-muted hover:text-ink transition-colors"
          >
            取消
          </button>
          <button
            type="submit"
            disabled={!canSubmit}
            className="h-8 px-4 rounded-lg bg-accent text-canvas text-xs font-medium hover:bg-accent/85 disabled:opacity-40 transition-colors"
          >
            建立樣品批次
          </button>
        </div>
      </form>
    </div>
  );
}
