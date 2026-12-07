import { useEffect, useRef, useState } from 'react';
import { Columns, Minus, Plus, Rows, Table2, Undo2 } from 'lucide-react';
import { buildTableHtml, extractExcelTable, sanitizeRichHtml } from '../../services/richText';
import {
  deleteCurrentColumn,
  deleteCurrentRow,
  getAdjacentTableCell,
  insertColumnRight,
  insertRowBelow,
} from '../../services/tableEditor';

interface RichTextEditorProps {
  value: string;
  onChange: (html: string) => void;
  placeholder?: string;
  className?: string;
}

function placeCaretInCell(cell: HTMLTableCellElement) {
  const sel = window.getSelection();
  if (!sel) return;
  const range = document.createRange();
  range.selectNodeContents(cell);
  // 若儲存格只是空白佔位（&nbsp;），整格選取方便直接打字覆蓋；否則將游標放文字尾端
  const text = (cell.textContent ?? '').replace(/\u00a0/g, '').trim();
  if (text.length > 0) {
    range.collapse(false);
  }
  sel.removeAllRanges();
  sel.addRange(range);
}

const MAX_UNDO_STEPS = 20;

// 極簡的 contentEditable 富文字編輯器：純文字 + 表格插入／增刪列欄 + 復原 + 從 Excel 貼上自動轉表格。
export default function RichTextEditor({ value, onChange, placeholder, className }: RichTextEditorProps) {
  const ref = useRef<HTMLDivElement>(null);
  const [showTablePicker, setShowTablePicker] = useState(false);
  const [rows, setRows] = useState(3);
  const [cols, setCols] = useState(3);
  const [inTable, setInTable] = useState(false);
  const [canUndo, setCanUndo] = useState(false);
  const activeCellRef = useRef<HTMLTableCellElement | null>(null);
  const undoStackRef = useRef<string[]>([]);
  const typedSinceSnapshotRef = useRef(false);
  const savedRange = useRef<Range | null>(null);
  const lastEmittedRef = useRef<string | null>(null);

  // 只有「外部換了一則不同的筆記或載入存檔」才淨化並覆寫 DOM，避免每次打字（onChange 回流）洗掉游標位置。
  useEffect(() => {
    if (!ref.current) return;
    if (value === lastEmittedRef.current) return;
    const clean = sanitizeRichHtml(value || '');
    if (ref.current.innerHTML !== clean) {
      ref.current.innerHTML = clean;
    }
    activeCellRef.current = null;
    undoStackRef.current = [];
    typedSinceSnapshotRef.current = false;
    setCanUndo(false);
    setInTable(false);
  }, [value]);

  function findCellFromSelection(): HTMLTableCellElement | null {
    const editor = ref.current;
    if (!editor) return null;
    const sel = window.getSelection();
    if (!sel || sel.rangeCount === 0) return null;
    const node = sel.anchorNode;
    if (!node) return null;
    const el = node.nodeType === Node.ELEMENT_NODE ? (node as Element) : node.parentElement;
    if (!el || !editor.contains(el)) return null;
    const cell = el.closest('td, th');
    if (!cell || !editor.contains(cell)) return null;
    return cell as HTMLTableCellElement;
  }

  function syncActiveCell() {
    const cell = findCellFromSelection();
    activeCellRef.current = cell;
    setInTable(!!cell);
  }

  useEffect(() => {
    function onSelectionChange() {
      const editor = ref.current;
      if (!editor) return;
      const sel = window.getSelection();
      if (!sel || sel.rangeCount === 0) return;
      const node = sel.anchorNode;
      if (!node || !editor.contains(node)) return;
      const el = node.nodeType === Node.ELEMENT_NODE ? (node as Element) : node.parentElement;
      const cell = el?.closest('td, th');
      const validCell = cell && editor.contains(cell) ? (cell as HTMLTableCellElement) : null;
      activeCellRef.current = validCell;
      setInTable(!!validCell);
    }
    document.addEventListener('selectionchange', onSelectionChange);
    return () => document.removeEventListener('selectionchange', onSelectionChange);
  }, []);

  function pushUndoSnapshot() {
    const html = ref.current?.innerHTML ?? '';
    const stack = undoStackRef.current;
    if (stack[stack.length - 1] !== html) {
      stack.push(html);
      if (stack.length > MAX_UNDO_STEPS) stack.shift();
    }
    typedSinceSnapshotRef.current = false;
    setCanUndo(stack.length > 0);
  }

  function handleUndo() {
    const prevHtml = undoStackRef.current.pop();
    setCanUndo(undoStackRef.current.length > 0);
    typedSinceSnapshotRef.current = false;
    if (prevHtml === undefined || !ref.current) return;
    ref.current.innerHTML = prevHtml;
    emitChange();
    syncActiveCell();
  }

  function emitChange() {
    const html = ref.current?.innerHTML ?? '';
    lastEmittedRef.current = html;
    onChange(html);
  }

  function handleInput() {
    typedSinceSnapshotRef.current = true;
    emitChange();
  }

  function insertHtmlAtCursor(html: string) {
    ref.current?.focus();
    document.execCommand('insertHTML', false, html);
    emitChange();
    syncActiveCell();
  }

  function runTableAction(action: (cell: HTMLTableCellElement) => HTMLTableCellElement | null) {
    const cell = findCellFromSelection() ?? activeCellRef.current;
    if (!cell || !ref.current?.contains(cell)) return;
    pushUndoSnapshot();
    const nextCell = action(cell);
    emitChange();
    if (nextCell && ref.current.contains(nextCell)) {
      ref.current.focus();
      placeCaretInCell(nextCell);
      activeCellRef.current = nextCell;
      setInTable(true);
    } else {
      activeCellRef.current = null;
      setInTable(false);
    }
  }

  function handleKeyDown(e: React.KeyboardEvent<HTMLDivElement>) {
    // 剛做完表格操作後直接按 Ctrl+Z / Cmd+Z，優先復原該次表格異動；若中途已打過字，則保留原生文字復原並可點工具列「復原」鈕。
    if ((e.ctrlKey || e.metaKey) && !e.shiftKey && e.key.toLowerCase() === 'z') {
      if (undoStackRef.current.length > 0 && !typedSinceSnapshotRef.current) {
        e.preventDefault();
        handleUndo();
        return;
      }
    }

    if (e.key !== 'Tab') return;
    const cell = findCellFromSelection();
    if (!cell) return;

    e.preventDefault();
    if (e.shiftKey) {
      const prev = getAdjacentTableCell(cell, 'prev');
      if (prev) {
        placeCaretInCell(prev);
        activeCellRef.current = prev;
      }
      return;
    }

    const next = getAdjacentTableCell(cell, 'next');
    if (next) {
      placeCaretInCell(next);
      activeCellRef.current = next;
    } else {
      // 表格最後一格按 Tab：自動下方新增一列並跳到新列第一格
      pushUndoSnapshot();
      const newFirstCell = insertRowBelow(cell);
      emitChange();
      if (newFirstCell) {
        placeCaretInCell(newFirstCell);
        activeCellRef.current = newFirstCell;
        setInTable(true);
      }
    }
  }

  function handlePaste(e: React.ClipboardEvent<HTMLDivElement>) {
    e.preventDefault();
    const html = e.clipboardData.getData('text/html');
    if (html && /<table/i.test(html)) {
      const table = extractExcelTable(html);
      if (table) {
        pushUndoSnapshot();
        insertHtmlAtCursor(table + '<p><br></p>');
        return;
      }
    }
    // 一般貼上：只留純文字，不帶入外部網頁/文件的樣式與未淨化 HTML
    const text = e.clipboardData.getData('text/plain');
    if (text) {
      document.execCommand('insertText', false, text);
      emitChange();
    }
  }

  function handleDrop(e: React.DragEvent<HTMLDivElement>) {
    e.preventDefault();
    const text = e.dataTransfer.getData('text/plain');
    if (text) {
      ref.current?.focus();
      document.execCommand('insertText', false, text);
      emitChange();
    }
  }

  function openTablePicker() {
    const sel = window.getSelection();
    savedRange.current = sel && sel.rangeCount > 0 ? sel.getRangeAt(0).cloneRange() : null;
    setShowTablePicker(true);
  }

  function confirmInsertTable() {
    if (savedRange.current) {
      const sel = window.getSelection();
      sel?.removeAllRanges();
      sel?.addRange(savedRange.current);
    }
    pushUndoSnapshot();
    insertHtmlAtCursor(buildTableHtml(rows, cols));
    setShowTablePicker(false);
  }

  return (
    <div className="flex flex-col h-full">
      <div className="relative flex items-center gap-1.5 px-3 py-1.5 border-b border-edge shrink-0 flex-wrap">
        <button
          type="button"
          onClick={openTablePicker}
          className="flex items-center gap-1.5 text-xs text-ink-muted hover:text-ink px-2 py-1 rounded hover:bg-surface transition-colors"
        >
          <Table2 size={13} /> 插入表格
        </button>

        {inTable ? (
          <>
            <span className="h-3.5 w-px bg-edge mx-0.5" aria-hidden="true" />
            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => runTableAction(insertRowBelow)}
              title="在目前列下方新增一列"
              className="flex items-center gap-1 text-xs px-2 py-1 rounded border border-accent/30 bg-accent/10 text-accent hover:bg-accent/20 transition-colors"
            >
              <Plus size={11} />
              <Rows size={12} />
              <span>加一列</span>
            </button>
            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => runTableAction(insertColumnRight)}
              title="在目前欄右側新增一欄"
              className="flex items-center gap-1 text-xs px-2 py-1 rounded border border-accent/30 bg-accent/10 text-accent hover:bg-accent/20 transition-colors"
            >
              <Plus size={11} />
              <Columns size={12} />
              <span>加一欄</span>
            </button>
            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => runTableAction(deleteCurrentRow)}
              title="刪除目前列"
              className="flex items-center gap-1 text-xs px-2 py-1 rounded border border-edge bg-surface/60 text-ink-muted hover:border-danger/40 hover:text-danger transition-colors"
            >
              <Minus size={11} />
              <span>刪列</span>
            </button>
            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => runTableAction(deleteCurrentColumn)}
              title="刪除目前欄"
              className="flex items-center gap-1 text-xs px-2 py-1 rounded border border-edge bg-surface/60 text-ink-muted hover:border-danger/40 hover:text-danger transition-colors"
            >
              <Minus size={11} />
              <span>刪欄</span>
            </button>
            <span className="text-[11px] text-ink-faint ml-1 hidden sm:inline">
              Tab 跳格 · 最後一格按 Tab 自動加列
            </span>
          </>
        ) : (
          <span className="text-[11px] text-ink-faint">
            也可以直接從 Excel 複製貼上（點進表格即可快速增刪列／欄）
          </span>
        )}

        {canUndo && (
          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={handleUndo}
            title="復原上一步表格異動 (Ctrl+Z)"
            className="ml-auto flex items-center gap-1 text-xs px-2 py-1 rounded border border-warning/40 bg-warning/10 text-warning hover:bg-warning/20 transition-colors"
          >
            <Undo2 size={12} />
            <span>復原</span>
          </button>
        )}

        {showTablePicker && (
          <div className="absolute top-full left-2 mt-1 z-10 flex items-center gap-2 bg-surface border border-edge rounded-lg px-3 py-2 shadow-lg">
            <label className="text-xs text-ink-muted flex items-center gap-1">
              列
              <input
                type="number" min={1} max={20} value={rows}
                onChange={(e) => setRows(Math.min(20, Math.max(1, Number(e.target.value) || 1)))}
                className="w-12 bg-panel border border-edge rounded px-1 py-0.5 text-xs text-ink"
              />
            </label>
            <label className="text-xs text-ink-muted flex items-center gap-1">
              欄
              <input
                type="number" min={1} max={12} value={cols}
                onChange={(e) => setCols(Math.min(12, Math.max(1, Number(e.target.value) || 1)))}
                className="w-12 bg-panel border border-edge rounded px-1 py-0.5 text-xs text-ink"
              />
            </label>
            <button type="button" onClick={confirmInsertTable} className="text-xs bg-accent text-canvas hover:bg-accent/80 rounded px-2 py-1">
              插入
            </button>
            <button type="button" onClick={() => setShowTablePicker(false)} className="text-xs text-ink-faint hover:text-ink-subtle px-1">
              取消
            </button>
          </div>
        )}
      </div>

      <div
        ref={ref}
        contentEditable
        suppressContentEditableWarning
        onInput={handleInput}
        onKeyDown={handleKeyDown}
        onKeyUp={syncActiveCell}
        onMouseUp={syncActiveCell}
        onFocus={syncActiveCell}
        onPaste={handlePaste}
        onDrop={handleDrop}
        onBlur={emitChange}
        data-placeholder={placeholder}
        className={`rich-editor flex-1 outline-none overflow-auto ${className ?? ''}`}
      />
    </div>
  );
}
