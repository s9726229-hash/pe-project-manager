import { useEffect, useRef, useState } from 'react';
import {
  AlignCenter,
  AlignLeft,
  AlignRight,
  Bold,
  Columns,
  Download,
  ImagePlus,
  Minus,
  Palette,
  Plus,
  Rows,
  Table2,
  Trash2,
  Undo2,
  X,
} from 'lucide-react';
import {
  buildImageHtml,
  buildTableHtml,
  extractExcelTable,
  normalizeSentinelColorNodes,
  RICH_COLOR_SENTINELS,
  sanitizeRichHtml,
  stripImageSrcForStorage,
  type RichTextAlign,
  type RichTextColorKey,
} from '../../services/richText';
import { getImageDataUrl, saveImageFromFile } from '../../services/imageStore';
import {
  deleteCurrentColumn,
  deleteCurrentRow,
  formatCellsAsTsv,
  getAdjacentTableCell,
  getAllTableCells,
  getColumnCells,
  getRowCells,
  insertColumnRight,
  insertRowBelow,
} from '../../services/tableEditor';

interface RichTextEditorProps {
  value: string;
  onChange: (html: string) => void;
  placeholder?: string;
  className?: string;
}

interface LightboxImage {
  id: string;
  src: string;
  alt: string;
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

const TEXT_COLOR_SWATCHES: Array<{ key: RichTextColorKey; label: string; dotClass: string }> = [
  { key: 'default', label: '預設字色（清除）', dotClass: 'bg-ink-subtle' },
  { key: 'danger', label: '紅色（警示／重要）', dotClass: 'bg-danger' },
  { key: 'warning', label: '橘黃（注意／待確認）', dotClass: 'bg-warning' },
  { key: 'success', label: '綠色（通過／OK）', dotClass: 'bg-success' },
  { key: 'accent', label: '藍色（重點標記）', dotClass: 'bg-accent' },
  { key: 'muted', label: '灰色（次要備註）', dotClass: 'bg-ink-faint' },
];

// 極簡的 contentEditable 富文字編輯器：純文字 + 表格插入／增刪列欄 + 截圖貼上／插圖（IndexedDB）+ 點圖放大 + 復原。
export default function RichTextEditor({ value, onChange, placeholder, className }: RichTextEditorProps) {
  const ref = useRef<HTMLDivElement>(null);
  const imageInputRef = useRef<HTMLInputElement>(null);
  const [showTablePicker, setShowTablePicker] = useState(false);
  const [showColorPicker, setShowColorPicker] = useState(false);
  const [rows, setRows] = useState(3);
  const [cols, setCols] = useState(3);
  const [inTable, setInTable] = useState(false);
  const [canUndo, setCanUndo] = useState(false);
  const [uploadingImage, setUploadingImage] = useState(false);
  const [imageError, setImageError] = useState<string | null>(null);
  const [lightbox, setLightbox] = useState<LightboxImage | null>(null);
  const [selectedCellCount, setSelectedCellCount] = useState(0);

  const activeCellRef = useRef<HTMLTableCellElement | null>(null);
  const selectedCellsRef = useRef<HTMLTableCellElement[]>([]);
  const undoStackRef = useRef<string[]>([]);
  const typedSinceSnapshotRef = useRef(false);
  const savedRange = useRef<Range | null>(null);
  const lastEmittedRef = useRef<string | null>(null);
  const lastSyncedHtmlRef = useRef<string>('');

  function getStorageHtml(): string {
    const raw = ref.current?.innerHTML ?? '';
    const cleanedSelection = raw.includes('rich-cell-selected')
      ? raw
          .replace(/\sclass="rich-cell-selected"/g, '')
          .replace(/\brich-cell-selected\b/g, '')
      : raw;
    return stripImageSrcForStorage(cleanedSelection);
  }

  function clearCellSelection() {
    if (selectedCellsRef.current.length === 0) return;
    for (const c of selectedCellsRef.current) {
      c.classList.remove('rich-cell-selected');
      if (c.getAttribute('class')?.trim() === '') {
        c.removeAttribute('class');
      }
    }
    selectedCellsRef.current = [];
    setSelectedCellCount(0);
  }

  function selectTableScope(mode: 'row' | 'col' | 'table') {
    const cell = findCellFromSelection() ?? activeCellRef.current;
    if (!cell || !ref.current?.contains(cell)) return;
    clearCellSelection();
    const cells =
      mode === 'row'
        ? getRowCells(cell)
        : mode === 'col'
          ? getColumnCells(cell)
          : getAllTableCells(cell);
    if (cells.length === 0) return;
    for (const c of cells) {
      c.classList.add('rich-cell-selected');
    }
    selectedCellsRef.current = cells;
    activeCellRef.current = cell;
    setSelectedCellCount(cells.length);
    setInTable(true);
    ref.current.focus();
  }

  function hydrateImagesInDom(container: HTMLElement | null) {
    if (!container) return;
    const imgs = container.querySelectorAll<HTMLImageElement>('img[data-img-id]');
    imgs.forEach((img) => {
      const id = img.getAttribute('data-img-id');
      if (!id) return;
      if (img.getAttribute('src')?.startsWith('data:image/')) return;
      void getImageDataUrl(id).then((dataUrl) => {
        if (!dataUrl || !container.contains(img)) return;
        img.src = dataUrl;
      });
    });
  }

  // 只有「外部換了一則不同的筆記或載入存檔」才淨化並覆寫 DOM，避免每次打字（onChange 回流）洗掉游標位置。
  useEffect(() => {
    if (!ref.current) return;
    if (value === lastEmittedRef.current) {
      // 此次變動來自編輯器自身剛剛送出的內容，略過覆寫 DOM 並清除標記，
      // 避免之後切換至其他筆記再切回同一則筆記時誤判為同一次回流而跳過更新。
      lastEmittedRef.current = null;
      return;
    }
    lastEmittedRef.current = null;
    const clean = sanitizeRichHtml(value || '');
    if (stripImageSrcForStorage(ref.current.innerHTML) !== clean) {
      ref.current.innerHTML = clean;
    }
    lastSyncedHtmlRef.current = stripImageSrcForStorage(ref.current.innerHTML);
    hydrateImagesInDom(ref.current);
    activeCellRef.current = null;
    selectedCellsRef.current = [];
    setSelectedCellCount(0);
    undoStackRef.current = [];
    typedSinceSnapshotRef.current = false;
    setCanUndo(false);
    setInTable(false);
    setLightbox(null);
  }, [value]);

  useEffect(() => {
    if (!lightbox) return;
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape') setLightbox(null);
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [lightbox]);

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
    const html = getStorageHtml();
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
    clearCellSelection();
    ref.current.innerHTML = prevHtml;
    hydrateImagesInDom(ref.current);
    emitChange();
    syncActiveCell();
  }

  function emitChange() {
    const storageHtml = getStorageHtml();
    lastEmittedRef.current = storageHtml;
    lastSyncedHtmlRef.current = storageHtml;
    onChange(storageHtml);
  }

  function handleBlur() {
    const storageHtml = getStorageHtml();
    if (storageHtml === lastSyncedHtmlRef.current) return;
    emitChange();
  }

  function handleInput() {
    typedSinceSnapshotRef.current = true;
    emitChange();
  }

  function restoreRangeIfValid(range: Range | null): boolean {
    const editor = ref.current;
    if (!editor || !range) return false;
    if (!editor.contains(range.commonAncestorContainer)) return false;
    const sel = window.getSelection();
    if (!sel) return false;
    sel.removeAllRanges();
    sel.addRange(range);
    return true;
  }

  function insertHtmlAtCursor(html: string) {
    const editor = ref.current;
    if (!editor) return;
    editor.focus();
    const executed =
      typeof document.execCommand === 'function' ? document.execCommand('insertHTML', false, html) : false;
    if (!executed) {
      editor.insertAdjacentHTML('beforeend', html);
    }
    emitChange();
    syncActiveCell();
  }

  async function insertImageFiles(files: Blob[], targetRange: Range | null = null) {
    const imageFiles = files.filter((f) => !f.type || f.type.startsWith('image/'));
    if (imageFiles.length === 0 || !ref.current) return;

    setUploadingImage(true);
    setImageError(null);
    try {
      pushUndoSnapshot();
      const storedList = [];
      for (const file of imageFiles) {
        const name = file instanceof File && file.name ? file.name : '貼上圖片';
        const stored = await saveImageFromFile(file, name);
        storedList.push(stored);
      }

      if (!ref.current) return;
      const html = storedList.map((s) => buildImageHtml(s.id, s.name ?? '圖片')).join('');
      const hasRange = restoreRangeIfValid(targetRange);
      if (hasRange && typeof document.execCommand === 'function') {
        ref.current.focus();
        const ok = document.execCommand('insertHTML', false, html);
        if (!ok) {
          ref.current.insertAdjacentHTML('beforeend', html);
        }
      } else {
        ref.current.insertAdjacentHTML('beforeend', html);
      }

      // 立即把剛剛儲存好的 dataUrl 掛到 DOM，免閃爍
      for (const stored of storedList) {
        const imgEl = ref.current.querySelector<HTMLImageElement>(`img[data-img-id="${stored.id}"]`);
        if (imgEl) imgEl.src = stored.dataUrl;
      }

      emitChange();
      syncActiveCell();
    } catch {
      setImageError('圖片讀取或壓縮失敗，請換一張圖片再試。');
    } finally {
      setUploadingImage(false);
    }
  }

  function runTableAction(action: (cell: HTMLTableCellElement) => HTMLTableCellElement | null) {
    const cell = findCellFromSelection() ?? activeCellRef.current;
    if (!cell || !ref.current?.contains(cell)) return;
    clearCellSelection();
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

  function handleCopy(e: React.ClipboardEvent<HTMLDivElement>) {
    if (selectedCellsRef.current.length === 0) return;
    const tsv = formatCellsAsTsv(selectedCellsRef.current);
    if (!tsv) return;
    e.preventDefault();
    e.clipboardData.setData('text/plain', tsv);
  }

  function handleKeyDown(e: React.KeyboardEvent<HTMLDivElement>) {
    if (selectedCellsRef.current.length > 0) {
      if (e.key === 'Escape') {
        e.preventDefault();
        clearCellSelection();
        return;
      }
      if (e.key === 'Delete' || e.key === 'Backspace') {
        e.preventDefault();
        pushUndoSnapshot();
        for (const cell of selectedCellsRef.current) {
          cell.innerHTML = '&nbsp;';
        }
        emitChange();
        return;
      }
    }

    // 剛做完表格／圖片異動後直接按 Ctrl+Z / Cmd+Z，優先復原該次異動；若中途已打過字，則保留原生文字復原並可點工具列「復原」鈕。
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
    // 1) 優先偵測剪貼簿圖片（Win+Shift+S 截圖、複製圖片檔等）
    const imageFiles: Blob[] = [];
    if (e.clipboardData.items) {
      for (const item of Array.from(e.clipboardData.items)) {
        if (item.kind === 'file' && item.type.startsWith('image/')) {
          const f = item.getAsFile();
          if (f) imageFiles.push(f);
        }
      }
    }
    if (imageFiles.length === 0 && e.clipboardData.files?.length) {
      for (const f of Array.from(e.clipboardData.files)) {
        if (f.type.startsWith('image/')) imageFiles.push(f);
      }
    }
    if (imageFiles.length > 0) {
      e.preventDefault();
      const sel = window.getSelection();
      const range = sel && sel.rangeCount > 0 ? sel.getRangeAt(0).cloneRange() : null;
      void insertImageFiles(imageFiles, range);
      return;
    }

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
    const droppedImages = Array.from(e.dataTransfer.files ?? []).filter((f) => f.type.startsWith('image/'));
    if (droppedImages.length > 0) {
      void insertImageFiles(droppedImages, null);
      return;
    }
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
    setShowColorPicker(false);
    setShowTablePicker((v) => !v);
  }

  function applyAlign(align: RichTextAlign) {
    const editor = ref.current;
    if (!editor) return;

    // 1) 若已使用「選整列／選整欄／選整表」，一次套用到所有選取儲存格
    if (selectedCellsRef.current.length > 0) {
      pushUndoSnapshot();
      for (const cell of selectedCellsRef.current) {
        if (editor.contains(cell)) {
          cell.setAttribute('data-align', align);
        }
      }
      emitChange();
      return;
    }

    // 2) 若滑鼠反白跨越多個儲存格，全部套用；否則套用在目前儲存格
    const sel = window.getSelection();
    if (sel && sel.rangeCount > 0 && !sel.isCollapsed) {
      const range = sel.getRangeAt(0);
      if (editor.contains(range.commonAncestorContainer)) {
        const intersectedCells = Array.from(editor.querySelectorAll<HTMLTableCellElement>('td, th')).filter((c) => {
          try {
            return range.intersectsNode(c);
          } catch {
            return false;
          }
        });
        if (intersectedCells.length > 0) {
          pushUndoSnapshot();
          for (const c of intersectedCells) {
            c.setAttribute('data-align', align);
          }
          emitChange();
          return;
        }
      }
    }

    const activeCell = findCellFromSelection() ?? activeCellRef.current;
    if (activeCell && editor.contains(activeCell)) {
      pushUndoSnapshot();
      activeCell.setAttribute('data-align', align);
      emitChange();
      return;
    }

    // 3) 一般段落文字對齊
    if (sel && sel.rangeCount > 0) {
      const node = sel.anchorNode;
      const el = node?.nodeType === Node.ELEMENT_NODE ? (node as Element) : node?.parentElement;
      const block = el?.closest('p, div');
      if (block && block !== editor && editor.contains(block)) {
        pushUndoSnapshot();
        block.setAttribute('data-align', align);
        emitChange();
        return;
      }
    }
  }

  function applyBold() {
    const editor = ref.current;
    if (!editor) return;

    if (selectedCellsRef.current.length > 0) {
      const cells = selectedCellsRef.current.filter((c) => editor.contains(c));
      if (cells.length === 0) return;
      pushUndoSnapshot();
      const nonEmpty = cells.filter((c) => (c.textContent ?? '').replace(/\u00a0/g, '').trim().length > 0);
      const allBold =
        nonEmpty.length > 0 &&
        nonEmpty.every((c) => {
          const boldText = Array.from(c.querySelectorAll('b, strong'))
            .map((el) => el.textContent ?? '')
            .join('')
            .replace(/\s+/g, '');
          const totalText = (c.textContent ?? '').replace(/\u00a0/g, '').replace(/\s+/g, '');
          return totalText.length > 0 && boldText.length >= totalText.length;
        });

      for (const c of nonEmpty) {
        if (allBold) {
          c.querySelectorAll('b, strong').forEach((el) => el.replaceWith(...el.childNodes));
        } else {
          c.querySelectorAll('b, strong').forEach((el) => el.replaceWith(...el.childNodes));
          const strong = document.createElement('strong');
          while (c.firstChild) strong.appendChild(c.firstChild);
          c.appendChild(strong);
        }
      }
      emitChange();
      return;
    }

    editor.focus();
    pushUndoSnapshot();
    if (typeof document.execCommand === 'function') {
      document.execCommand('bold', false);
    }
    emitChange();
  }

  function applyTextColor(colorKey: RichTextColorKey) {
    const editor = ref.current;
    if (!editor) return;

    if (selectedCellsRef.current.length > 0) {
      const cells = selectedCellsRef.current.filter((c) => editor.contains(c));
      if (cells.length > 0) {
        pushUndoSnapshot();
        for (const c of cells) {
          c.querySelectorAll('span[data-color]').forEach((el) => el.replaceWith(...el.childNodes));
          const text = (c.textContent ?? '').replace(/\u00a0/g, '').trim();
          if (colorKey !== 'default' && text.length > 0) {
            const span = document.createElement('span');
            span.setAttribute('data-color', colorKey);
            while (c.firstChild) span.appendChild(c.firstChild);
            c.appendChild(span);
          }
        }
        emitChange();
        setShowColorPicker(false);
        return;
      }
    }

    const sel = window.getSelection();
    const hasLiveRange =
      !!sel &&
      sel.rangeCount > 0 &&
      editor.contains(sel.getRangeAt(0).commonAncestorContainer);
    if (!hasLiveRange) {
      restoreRangeIfValid(savedRange.current);
    }
    const activeSel = window.getSelection();
    if (!activeSel || activeSel.rangeCount === 0 || activeSel.isCollapsed) {
      setShowColorPicker(false);
      return;
    }
    const range = activeSel.getRangeAt(0);
    if (!editor.contains(range.commonAncestorContainer)) {
      setShowColorPicker(false);
      return;
    }

    pushUndoSnapshot();
    const sentinel = RICH_COLOR_SENTINELS[colorKey];
    let appliedByExec = false;
    if (typeof document.execCommand === 'function') {
      try {
        document.execCommand('styleWithCSS', false, 'false');
        appliedByExec = document.execCommand('foreColor', false, sentinel.hex);
      } catch {
        appliedByExec = false;
      }
    }

    if (appliedByExec) {
      normalizeSentinelColorNodes(editor);
    } else {
      // Fallback（如無 execCommand 的測試環境）
      const fragment = range.extractContents();
      if (colorKey === 'default') {
        range.insertNode(fragment);
      } else {
        const span = document.createElement('span');
        span.setAttribute('data-color', colorKey);
        span.appendChild(fragment);
        range.insertNode(span);
      }
    }

    emitChange();
    setShowColorPicker(false);
  }

  function openImagePicker() {
    const sel = window.getSelection();
    savedRange.current = sel && sel.rangeCount > 0 ? sel.getRangeAt(0).cloneRange() : null;
    imageInputRef.current?.click();
  }

  function handleImageFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const files = Array.from(e.target.files ?? []);
    e.target.value = '';
    if (files.length === 0) return;
    void insertImageFiles(files, savedRange.current);
  }

  function confirmInsertTable() {
    restoreRangeIfValid(savedRange.current);
    pushUndoSnapshot();
    insertHtmlAtCursor(buildTableHtml(rows, cols));
    setShowTablePicker(false);
  }

  function handleEditorClick(e: React.MouseEvent<HTMLDivElement>) {
    const target = e.target as HTMLElement | null;
    if (!target || target.tagName !== 'IMG') return;
    const img = target as HTMLImageElement;
    const id = img.getAttribute('data-img-id');
    const src = img.getAttribute('src');
    if (!id || !src) return;
    setLightbox({ id, src, alt: img.getAttribute('alt') || '圖片預覽' });
  }

  function handleDeleteLightboxImage() {
    if (!lightbox || !ref.current) return;
    const imgEl = ref.current.querySelector<HTMLImageElement>(`img[data-img-id="${lightbox.id}"]`);
    if (imgEl) {
      pushUndoSnapshot();
      const parentP = imgEl.parentElement;
      imgEl.remove();
      if (parentP && parentP !== ref.current && parentP.tagName === 'P' && !parentP.textContent?.trim() && parentP.children.length === 0) {
        parentP.remove();
      }
      emitChange();
    }
    setLightbox(null);
  }

  function handleDownloadLightboxImage() {
    if (!lightbox) return;
    const a = document.createElement('a');
    a.href = lightbox.src;
    const ext = lightbox.src.startsWith('data:image/webp')
      ? 'webp'
      : lightbox.src.startsWith('data:image/jpeg')
        ? 'jpg'
        : 'png';
    const baseName = lightbox.alt.replace(/[\\/:*?"<>|]/g, '_').replace(/\.[a-z0-9]+$/i, '') || 'image';
    a.download = `${baseName}.${ext}`;
    a.click();
  }

  return (
    <div className="flex flex-col h-full">
      <div className="relative flex items-center gap-1.5 px-3 py-1.5 border-b border-edge shrink-0 flex-wrap">
        <button
          type="button"
          onMouseDown={(e) => e.preventDefault()}
          onClick={applyBold}
          title="粗體 (Ctrl+B)"
          aria-label="粗體"
          className="flex items-center justify-center text-xs text-ink-muted hover:text-ink px-1.5 py-1 rounded hover:bg-surface transition-colors"
        >
          <Bold size={13} />
        </button>

        <div className="relative">
          <button
            type="button"
            onMouseDown={(e) => {
              e.preventDefault();
              const sel = window.getSelection();
              if (sel && sel.rangeCount > 0 && ref.current?.contains(sel.getRangeAt(0).commonAncestorContainer)) {
                savedRange.current = sel.getRangeAt(0).cloneRange();
              }
            }}
            onClick={() => {
              setShowTablePicker(false);
              setShowColorPicker((v) => !v);
            }}
            title="選取文字後點擊設定字體顏色（自動適配暗色／暖白主題）"
            aria-label="字體顏色"
            aria-expanded={showColorPicker}
            className={`flex items-center gap-1 text-xs px-2 py-1 rounded transition-colors ${
              showColorPicker
                ? 'bg-accent/15 text-accent'
                : 'text-ink-muted hover:text-ink hover:bg-surface'
            }`}
          >
            <Palette size={13} />
            <span>字色</span>
          </button>

          {showColorPicker && (
            <div
              role="menu"
              aria-label="選擇字體顏色"
              className="absolute top-full left-0 mt-1 z-20 flex items-center gap-1.5 rounded-lg border border-edge bg-panel px-2.5 py-1.5 shadow-xl"
            >
              {TEXT_COLOR_SWATCHES.map((swatch) => (
                <button
                  key={swatch.key}
                  type="button"
                  title={swatch.label}
                  aria-label={swatch.label}
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => applyTextColor(swatch.key)}
                  className="flex h-6 w-6 items-center justify-center rounded-md border border-edge/80 bg-surface/60 hover:border-accent hover:scale-105 transition-all"
                >
                  <span className={`h-3.5 w-3.5 rounded-full ${swatch.dotClass}`} />
                </button>
              ))}
            </div>
          )}
        </div>

        <span className="h-3.5 w-px bg-edge mx-0.5" aria-hidden="true" />

        <div className="inline-flex items-center gap-0.5" role="group" aria-label="文字對齊">
          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => applyAlign('left')}
            title="靠左對齊"
            aria-label="靠左對齊"
            className="flex items-center justify-center text-xs text-ink-muted hover:text-ink px-1.5 py-1 rounded hover:bg-surface transition-colors"
          >
            <AlignLeft size={13} />
          </button>
          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => applyAlign('center')}
            title="置中對齊"
            aria-label="置中對齊"
            className="flex items-center justify-center text-xs text-ink-muted hover:text-ink px-1.5 py-1 rounded hover:bg-surface transition-colors"
          >
            <AlignCenter size={13} />
          </button>
          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => applyAlign('right')}
            title="靠右對齊"
            aria-label="靠右對齊"
            className="flex items-center justify-center text-xs text-ink-muted hover:text-ink px-1.5 py-1 rounded hover:bg-surface transition-colors"
          >
            <AlignRight size={13} />
          </button>
        </div>

        <span className="h-3.5 w-px bg-edge mx-0.5" aria-hidden="true" />

        <button
          type="button"
          onClick={openTablePicker}
          className="flex items-center gap-1.5 text-xs text-ink-muted hover:text-ink px-2 py-1 rounded hover:bg-surface transition-colors"
        >
          <Table2 size={13} /> 插入表格
        </button>

        <button
          type="button"
          onClick={openImagePicker}
          disabled={uploadingImage}
          title="插入圖片（也可直接 Ctrl+V 貼上截圖或拖曳圖片進來）"
          className="flex items-center gap-1.5 text-xs text-ink-muted hover:text-ink px-2 py-1 rounded hover:bg-surface disabled:opacity-50 transition-colors"
        >
          <ImagePlus size={13} />
          <span>{uploadingImage ? '圖片處理中...' : '插入圖片'}</span>
        </button>
        <input
          ref={imageInputRef}
          aria-label="選擇要插入的圖片"
          type="file"
          accept="image/*"
          multiple
          onChange={handleImageFileChange}
          className="hidden"
        />

        {inTable ? (
          <>
            <span className="h-3.5 w-px bg-edge mx-0.5" aria-hidden="true" />
            <div className="inline-flex items-center gap-1" role="group" aria-label="表格範圍選取">
              <button
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => selectTableScope('row')}
                title="選取目前整列（可一次對齊、改粗體、改字色、複製或清空）"
                className="text-xs px-2 py-1 rounded border border-edge bg-surface/60 text-ink-muted hover:border-accent/45 hover:text-accent transition-colors"
              >
                選整列
              </button>
              <button
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => selectTableScope('col')}
                title="選取目前整欄（可一次對齊、改粗體、改字色、複製或清空）"
                className="text-xs px-2 py-1 rounded border border-edge bg-surface/60 text-ink-muted hover:border-accent/45 hover:text-accent transition-colors"
              >
                選整欄
              </button>
              <button
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => selectTableScope('table')}
                title="選取整張表格"
                className="text-xs px-2 py-1 rounded border border-edge bg-surface/60 text-ink-muted hover:border-accent/45 hover:text-accent transition-colors"
              >
                選整表
              </button>
              {selectedCellCount > 0 && (
                <span className="inline-flex items-center gap-1 rounded border border-accent/35 bg-accent/10 px-1.5 py-0.5 text-[11px] font-medium text-accent">
                  已選 {selectedCellCount} 格
                  <button
                    type="button"
                    aria-label="取消格選"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={clearCellSelection}
                    className="hover:text-ink"
                  >
                    <X size={11} />
                  </button>
                </span>
              )}
            </div>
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
            {imageError ? (
              <span className="text-danger">{imageError}</span>
            ) : (
              '支援 Excel 貼上表格與 Ctrl+V 貼上截圖（點圖片可放大）'
            )}
          </span>
        )}

        {canUndo && (
          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={handleUndo}
            title="復原上一步表格或圖片異動 (Ctrl+Z)"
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
        onMouseDown={clearCellSelection}
        onMouseUp={syncActiveCell}
        onFocus={syncActiveCell}
        onClick={handleEditorClick}
        onCopy={handleCopy}
        onPaste={handlePaste}
        onDrop={handleDrop}
        onBlur={handleBlur}
        data-placeholder={placeholder}
        className={`rich-editor flex-1 outline-none overflow-auto ${className ?? ''}`}
      />

      {/* 點圖放大檢視燈箱 */}
      {lightbox && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="放大檢視圖片"
          onClick={() => setLightbox(null)}
          className="fixed inset-0 z-50 flex flex-col items-center justify-center bg-black/80 p-4 backdrop-blur-sm"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="mb-3 flex w-full max-w-4xl items-center justify-between gap-3 rounded-xl border border-edge bg-panel/95 px-4 py-2 text-xs text-ink shadow-xl"
          >
            <span className="truncate font-medium">{lightbox.alt}</span>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={handleDownloadLightboxImage}
                className="inline-flex items-center gap-1 rounded-md border border-edge bg-surface px-2.5 py-1 text-ink-subtle hover:text-ink transition-colors"
              >
                <Download size={12} aria-hidden="true" /> 下載
              </button>
              <button
                type="button"
                onClick={handleDeleteLightboxImage}
                className="inline-flex items-center gap-1 rounded-md border border-danger/35 bg-danger/10 px-2.5 py-1 text-danger hover:bg-danger/20 transition-colors"
              >
                <Trash2 size={12} aria-hidden="true" /> 從筆記移除
              </button>
              <button
                type="button"
                aria-label="關閉圖片預覽"
                onClick={() => setLightbox(null)}
                className="rounded-md p-1 text-ink-muted hover:bg-surface hover:text-ink"
              >
                <X size={15} />
              </button>
            </div>
          </div>

          <img
            src={lightbox.src}
            alt={lightbox.alt}
            onClick={(e) => e.stopPropagation()}
            className="max-h-[82vh] max-w-[92vw] rounded-lg border border-edge/60 bg-panel object-contain shadow-2xl"
          />
        </div>
      )}
    </div>
  );
}
