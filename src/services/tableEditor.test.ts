import { describe, expect, it } from 'vitest';
import {
  deleteCurrentColumn,
  deleteCurrentRow,
  getAdjacentTableCell,
  insertColumnRight,
  insertRowBelow,
} from './tableEditor';

function makeTable(html: string): HTMLTableElement {
  const div = document.createElement('div');
  div.innerHTML = html;
  return div.querySelector('table')!;
}

describe('tableEditor', () => {
  it('inserts and deletes rows and columns cleanly on standard tables', () => {
    const table = makeTable(`
      <table><tbody>
        <tr><th>A</th><th>B</th></tr>
        <tr><td>1</td><td>2</td></tr>
      </tbody></table>
    `);

    const row1Cell0 = table.rows[1].cells[0];
    const newCell = insertRowBelow(row1Cell0);
    expect(table.rows.length).toBe(3);
    expect(table.rows[2].cells.length).toBe(2);
    expect(newCell).toBe(table.rows[2].cells[0]);

    const addedColCell = insertColumnRight(table.rows[1].cells[0]);
    expect(table.rows[0].cells.length).toBe(3);
    expect(table.rows[0].cells[1].tagName).toBe('TH');
    expect(table.rows[1].cells.length).toBe(3);
    expect(addedColCell).toBe(table.rows[1].cells[1]);

    deleteCurrentColumn(table.rows[1].cells[1]);
    expect(table.rows[0].cells.length).toBe(2);
    expect(table.rows[1].cells.length).toBe(2);

    deleteCurrentRow(table.rows[2].cells[0]);
    expect(table.rows.length).toBe(2);
  });

  it('adjusts colspan safely when inserting or deleting columns under a merged header', () => {
    const table = makeTable(`
      <table><tbody>
        <tr><th>Size</th><th colspan="2">DDR Group</th></tr>
        <tr><td>4Gb</td><td>Main</td><td>Qty</td></tr>
      </tbody></table>
    `);

    // Insert column after "Main" (col 1, which sits inside colspan="2" spanning cols 1..2)
    insertColumnRight(table.rows[1].cells[1]);
    expect(table.rows[0].cells[1].colSpan).toBe(3);
    expect(table.rows[1].cells.length).toBe(4);

    // Delete that inserted column (col 2) -> colspan returns to 2
    deleteCurrentColumn(table.rows[1].cells[2]);
    expect(table.rows[0].cells[1].colSpan).toBe(2);
    expect(table.rows[1].cells.length).toBe(3);
  });

  it('navigates adjacent cells sequentially for Tab / Shift+Tab', () => {
    const table = makeTable(`
      <table><tbody>
        <tr><td>A</td><td>B</td></tr>
        <tr><td>C</td><td>D</td></tr>
      </tbody></table>
    `);

    const a = table.rows[0].cells[0];
    const b = table.rows[0].cells[1];
    const c = table.rows[1].cells[0];
    const d = table.rows[1].cells[1];

    expect(getAdjacentTableCell(a, 'next')).toBe(b);
    expect(getAdjacentTableCell(b, 'next')).toBe(c);
    expect(getAdjacentTableCell(c, 'prev')).toBe(b);
    expect(getAdjacentTableCell(d, 'next')).toBeNull();
  });
});
