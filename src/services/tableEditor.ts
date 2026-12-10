// 專供 RichTextEditor 使用的 DOM 表格操作純函式：
// 透過 2D 佔位網格計算真實行列位置，正確處理從 Excel 貼上的 colspan / rowspan 合併儲存格。

const CELL_STYLE = 'border:1px solid rgb(var(--theme-edge));padding:6px 10px;vertical-align:top;';

interface CellPlacement {
  cell: HTMLTableCellElement;
  startRow: number;
  endRow: number;
  startCol: number;
  endCol: number;
}

interface TableGrid {
  rows: HTMLTableRowElement[];
  numCols: number;
  placements: Map<HTMLTableCellElement, CellPlacement>;
  grid: Array<Array<HTMLTableCellElement | null>>;
}

function buildTableGrid(table: HTMLTableElement): TableGrid {
  const rows = Array.from(table.rows);
  const grid: Array<Array<HTMLTableCellElement | null>> = rows.map(() => []);
  const placements = new Map<HTMLTableCellElement, CellPlacement>();
  let numCols = 0;

  rows.forEach((tr, rIdx) => {
    let cIdx = 0;
    const cells = Array.from(tr.cells);
    for (const cell of cells) {
      while (grid[rIdx][cIdx]) cIdx++;
      const rowSpan = Math.max(1, cell.rowSpan || 1);
      const colSpan = Math.max(1, cell.colSpan || 1);
      const endRow = Math.min(rows.length - 1, rIdx + rowSpan - 1);
      const endCol = cIdx + colSpan - 1;

      placements.set(cell, { cell, startRow: rIdx, endRow, startCol: cIdx, endCol });
      for (let r = rIdx; r <= endRow; r++) {
        for (let c = cIdx; c <= endCol; c++) {
          grid[r][c] = cell;
        }
      }
      if (endCol + 1 > numCols) numCols = endCol + 1;
      cIdx += colSpan;
    }
  });

  return { rows, numCols, placements, grid };
}

function createStyledCell(doc: Document, tag: 'td' | 'th'): HTMLTableCellElement {
  const cell = doc.createElement(tag);
  cell.setAttribute('style', CELL_STYLE);
  cell.innerHTML = '&nbsp;';
  return cell;
}

/**
 * 在指定儲存格所在列（若跨列則取最底列）的下方插入一列，回傳新列的第一個儲存格以便將游標移入。
 */
export function insertRowBelow(cell: HTMLTableCellElement): HTMLTableCellElement | null {
  const table = cell.closest('table');
  if (!table) return null;
  const { rows, numCols, placements, grid } = buildTableGrid(table);
  const info = placements.get(cell);
  if (!info) return null;

  const anchorRowIdx = info.endRow;
  const anchorTr = rows[anchorRowIdx];
  const doc = table.ownerDocument;
  const newTr = doc.createElement('tr');

  // 若有上方儲存格的 rowspan 橫跨 anchorRowIdx 到下一列，要延長其 rowspan 並跳過該欄
  const extendedCells = new Set<HTMLTableCellElement>();
  let firstNewCell: HTMLTableCellElement | null = null;

  for (let c = 0; c < Math.max(1, numCols); c++) {
    const occupying = grid[anchorRowIdx]?.[c];
    const occInfo = occupying ? placements.get(occupying) : undefined;
    if (occupying && occInfo && occInfo.endRow > anchorRowIdx) {
      if (!extendedCells.has(occupying)) {
        occupying.rowSpan = (occupying.rowSpan || 1) + 1;
        extendedCells.add(occupying);
      }
      continue;
    }
    const td = createStyledCell(doc, 'td');
    newTr.appendChild(td);
    if (!firstNewCell) firstNewCell = td;
  }

  anchorTr.parentNode?.insertBefore(newTr, anchorTr.nextSibling);
  return firstNewCell;
}

/**
 * 在指定儲存格的右側插入一欄（跨所有列；若遇到橫跨該邊界的合併欄則自動將其 colspan + 1）。
 */
export function insertColumnRight(cell: HTMLTableCellElement): HTMLTableCellElement | null {
  const table = cell.closest('table');
  if (!table) return null;
  const { rows, placements, grid } = buildTableGrid(table);
  const info = placements.get(cell);
  if (!info) return null;

  const insertAfterCol = info.endCol;
  const doc = table.ownerDocument;
  const expandedMerged = new Set<HTMLTableCellElement>();
  let targetFocusCell: HTMLTableCellElement | null = null;

  rows.forEach((tr, rIdx) => {
    const atCol = grid[rIdx]?.[insertAfterCol];
    const atInfo = atCol ? placements.get(atCol) : undefined;

    // 這個儲存格橫跨插入點左右兩側 → 直接把它的 colspan + 1
    if (atCol && atInfo && atInfo.endCol > insertAfterCol) {
      if (!expandedMerged.has(atCol)) {
        atCol.colSpan = (atCol.colSpan || 1) + 1;
        expandedMerged.add(atCol);
      }
      return;
    }

    const rowCells = Array.from(tr.cells);
    const isHeaderRow = rowCells.length > 0 && rowCells.every((c) => c.tagName.toUpperCase() === 'TH');
    const newCell = createStyledCell(doc, isHeaderRow ? 'th' : 'td');

    // 找出本列中 endCol <= insertAfterCol 的最右側實體儲存格，插在它後面
    let refCell: HTMLTableCellElement | null = null;
    for (const rc of rowCells) {
      const rcInfo = placements.get(rc);
      if (rcInfo && rcInfo.endCol <= insertAfterCol) {
        refCell = rc;
      }
    }

    if (refCell) {
      tr.insertBefore(newCell, refCell.nextSibling);
    } else {
      tr.insertBefore(newCell, tr.firstChild);
    }

    if (rIdx === info.startRow) {
      targetFocusCell = newCell;
    }
  });

  return targetFocusCell;
}

/**
 * 刪除指定儲存格所在的列；若是最後一列則移除整個表格。回傳適合移動游標的鄰近儲存格。
 */
export function deleteCurrentRow(cell: HTMLTableCellElement): HTMLTableCellElement | null {
  const table = cell.closest('table');
  if (!table) return null;
  const { rows, placements, grid } = buildTableGrid(table);
  const info = placements.get(cell);
  if (!info) return null;

  if (rows.length <= 1) {
    table.remove();
    return null;
  }

  const targetRowIdx = info.startRow;
  const targetTr = rows[targetRowIdx];
  const nextTr = rows[targetRowIdx + 1] ?? null;
  const handled = new Set<HTMLTableCellElement>();

  for (const occ of grid[targetRowIdx] ?? []) {
    if (!occ || handled.has(occ)) continue;
    handled.add(occ);
    const occInfo = placements.get(occ);
    if (!occInfo) continue;

    if (occInfo.startRow < targetRowIdx) {
      // 上方跨下來的儲存格：縮減 rowspan
      occ.rowSpan = Math.max(1, (occ.rowSpan || 1) - 1);
    } else if (occInfo.endRow > targetRowIdx && nextTr) {
      // 本列起始且跨到下一列的儲存格：搬到下一列並縮減 rowspan
      occ.rowSpan = Math.max(1, (occ.rowSpan || 1) - 1);
      // 找下一列應該插入的位置
      let insertBeforeCell: HTMLTableCellElement | null = null;
      for (const nc of Array.from(nextTr.cells)) {
        const ncInfo = placements.get(nc);
        if (ncInfo && ncInfo.startCol > occInfo.startCol) {
          insertBeforeCell = nc;
          break;
        }
      }
      nextTr.insertBefore(occ, insertBeforeCell);
    }
  }

  targetTr.remove();

  const remainingRows = Array.from(table.rows);
  if (remainingRows.length === 0) {
    table.remove();
    return null;
  }
  const fallbackRow = remainingRows[Math.min(targetRowIdx, remainingRows.length - 1)];
  return fallbackRow?.cells[0] ?? null;
}

/**
 * 刪除指定儲存格所在的欄；若遇到合併欄則將其 colspan - 1。回傳鄰近儲存格。
 */
export function deleteCurrentColumn(cell: HTMLTableCellElement): HTMLTableCellElement | null {
  const table = cell.closest('table');
  if (!table) return null;
  const { rows, numCols, placements, grid } = buildTableGrid(table);
  const info = placements.get(cell);
  if (!info) return null;

  if (numCols <= 1) {
    table.remove();
    return null;
  }

  const targetCol = info.startCol;
  const handled = new Set<HTMLTableCellElement>();

  rows.forEach((_tr, rIdx) => {
    const occ = grid[rIdx]?.[targetCol];
    if (!occ || handled.has(occ)) return;
    handled.add(occ);
    if ((occ.colSpan || 1) > 1) {
      occ.colSpan = occ.colSpan - 1;
    } else {
      occ.remove();
    }
  });

  // 清除變成空的列
  for (const tr of Array.from(table.rows)) {
    if (tr.cells.length === 0) tr.remove();
  }
  if (table.rows.length === 0) {
    table.remove();
    return null;
  }

  const fallbackRow = table.rows[Math.min(info.startRow, table.rows.length - 1)];
  if (!fallbackRow || fallbackRow.cells.length === 0) return null;
  return fallbackRow.cells[Math.min(targetCol, fallbackRow.cells.length - 1)] ?? fallbackRow.cells[0];
}

/**
 * 依序取得表格內所有實體儲存格，供 Tab / Shift+Tab 跳格使用。
 */
export function getAdjacentTableCell(
  cell: HTMLTableCellElement,
  direction: 'next' | 'prev',
): HTMLTableCellElement | null {
  const table = cell.closest('table');
  if (!table) return null;
  const allCells: HTMLTableCellElement[] = [];
  for (const tr of Array.from(table.rows)) {
    allCells.push(...Array.from(tr.cells));
  }
  const idx = allCells.indexOf(cell);
  if (idx === -1) return null;
  const nextIdx = direction === 'next' ? idx + 1 : idx - 1;
  return allCells[nextIdx] ?? null;
}

/**
 * 取得指定儲存格所在整列（含跨列／跨欄佔位）的所有實體儲存格。
 */
export function getRowCells(cell: HTMLTableCellElement): HTMLTableCellElement[] {
  const table = cell.closest('table');
  if (!table) return [];
  const { placements, grid } = buildTableGrid(table);
  const info = placements.get(cell);
  if (!info) return [];
  const seen = new Set<HTMLTableCellElement>();
  const result: HTMLTableCellElement[] = [];
  for (let r = info.startRow; r <= info.endRow; r++) {
    for (const c of grid[r] ?? []) {
      if (c && !seen.has(c)) {
        seen.add(c);
        result.push(c);
      }
    }
  }
  return result;
}

/**
 * 取得指定儲存格所在整欄（依 2D 網格真實欄位置，自動對應合併儲存格）的所有實體儲存格。
 */
export function getColumnCells(cell: HTMLTableCellElement): HTMLTableCellElement[] {
  const table = cell.closest('table');
  if (!table) return [];
  const { rows, placements, grid } = buildTableGrid(table);
  const info = placements.get(cell);
  if (!info) return [];
  const seen = new Set<HTMLTableCellElement>();
  const result: HTMLTableCellElement[] = [];
  for (let r = 0; r < rows.length; r++) {
    for (let c = info.startCol; c <= info.endCol; c++) {
      const occ = grid[r]?.[c];
      if (occ && !seen.has(occ)) {
        seen.add(occ);
        result.push(occ);
      }
    }
  }
  return result;
}

/**
 * 取得整張表格的所有實體儲存格。
 */
export function getAllTableCells(cell: HTMLTableCellElement): HTMLTableCellElement[] {
  const table = cell.closest('table');
  if (!table) return [];
  const result: HTMLTableCellElement[] = [];
  for (const tr of Array.from(table.rows)) {
    result.push(...Array.from(tr.cells));
  }
  return result;
}

/**
 * 將選取的儲存格集合轉為 Excel 可直接貼上的 Tab 分隔純文字（TSV）。
 */
export function formatCellsAsTsv(cells: HTMLTableCellElement[]): string {
  if (cells.length === 0) return '';
  const table = cells[0].closest('table');
  if (!table) {
    return cells.map((c) => (c.textContent ?? '').replace(/\u00a0/g, ' ').trim()).join('\t');
  }
  const { placements } = buildTableGrid(table);
  const byRow = new Map<number, Array<{ col: number; text: string }>>();
  for (const c of cells) {
    const info = placements.get(c);
    if (!info) continue;
    const text = (c.textContent ?? '').replace(/\u00a0/g, ' ').replace(/\r?\n/g, ' ').trim();
    const list = byRow.get(info.startRow) ?? [];
    list.push({ col: info.startCol, text });
    byRow.set(info.startRow, list);
  }
  return Array.from(byRow.entries())
    .sort((a, b) => a[0] - b[0])
    .map(([, items]) => items.sort((a, b) => a.col - b.col).map((i) => i.text).join('\t'))
    .join('\n');
}
