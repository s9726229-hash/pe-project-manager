// Note/KnowledgeNote 的 content 是一段 HTML（支援表格），這裡是共用的純函式：
// 純文字摘要（搜尋結果、列表預覽）、HTML 白名單淨化、插入表格、清理從 Excel 貼上的表格。

export function stripHtml(html: string): string {
  const doc = new DOMParser().parseFromString(html, 'text/html');
  return (doc.body.textContent ?? '').replace(/\s+/g, ' ').trim();
}

export function hasHtmlTable(html: string): boolean {
  return /<table[\s>]/i.test(html);
}

/**
 * 專供列表預覽用的純文字摘要：在表格儲存格與區塊結尾補空格，避免文字黏成一整串。
 */
export function extractPreviewText(html: string): string {
  if (!html) return '';
  const spaced = html.replace(/<\/(td|th|tr|p|div|li|br)\s*>/gi, '</$1> ').replace(/<br\s*\/?>/gi, ' ');
  return stripHtml(spaced);
}

const TABLE_CELL_STYLE = 'border:1px solid rgb(var(--theme-edge));padding:6px 10px;vertical-align:top;';
const TABLE_STYLE = 'border-collapse:collapse;width:100%;margin:8px 0;';

export function buildTableHtml(rows: number, cols: number): string {
  const cell = (tag: 'td' | 'th') => `<${tag} style="${TABLE_CELL_STYLE}">&nbsp;</${tag}>`;
  const headerRow = `<tr>${Array.from({ length: cols }, () => cell('th')).join('')}</tr>`;
  const bodyRows = Array.from({ length: Math.max(0, rows - 1) }, () =>
    `<tr>${Array.from({ length: cols }, () => cell('td')).join('')}</tr>`
  ).join('');
  return `<table style="${TABLE_STYLE}"><tbody>${headerRow}${bodyRows}</tbody></table><p><br></p>`;
}

const KEEP_EXCEL_TAGS = new Set(['TABLE', 'THEAD', 'TBODY', 'TR', 'TD', 'TH', 'COLGROUP', 'COL', 'BR']);

const DROP_SUBTREE_TAGS = new Set([
  'SCRIPT', 'STYLE', 'IFRAME', 'OBJECT', 'EMBED', 'NOSCRIPT', 'TEMPLATE', 'SVG', 'MATH', 'LINK', 'META', 'BASE',
]);

const ALLOWED_RICH_TAGS = new Set([
  'P', 'DIV', 'BR', 'SPAN', 'B', 'STRONG', 'I', 'EM', 'U', 'S',
  'UL', 'OL', 'LI',
  'TABLE', 'THEAD', 'TBODY', 'TR', 'TD', 'TH', 'COLGROUP', 'COL',
]);

/**
 * 淨化儲存在 Note / KnowledgeNote 裡的 HTML，僅保留純文字、基本排版與表格白名單，
 * 移除 script / iframe / 事件屬性（on*）等潛在 XSS 內容。
 */
export function sanitizeRichHtml(html: string): string {
  if (!html) return '';
  const doc = new DOMParser().parseFromString(html, 'text/html');

  doc.body.querySelectorAll([...DROP_SUBTREE_TAGS].join(',')).forEach((el) => el.remove());

  // 由深到淺（反向）處理，避免替換子節點時影響走訪順序
  const elements = [...doc.body.querySelectorAll('*')].reverse();
  for (const el of elements) {
    const tag = el.tagName.toUpperCase();
    if (!ALLOWED_RICH_TAGS.has(tag)) {
      if (el.childNodes.length > 0) {
        el.replaceWith(...el.childNodes);
      } else {
        el.remove();
      }
      continue;
    }

    const attrs = [...el.attributes];
    for (const attr of attrs) {
      const name = attr.name.toLowerCase();
      const keepSpan =
        (tag === 'TD' || tag === 'TH') &&
        (name === 'colspan' || name === 'rowspan') &&
        /^[1-9]\d*$/.test(attr.value.trim());
      if (!keepSpan) {
        el.removeAttribute(attr.name);
      }
    }

    if (tag === 'TABLE') {
      el.setAttribute('style', TABLE_STYLE);
    } else if (tag === 'TD' || tag === 'TH') {
      el.setAttribute('style', TABLE_CELL_STYLE);
    }
  }

  return doc.body.innerHTML;
}

/**
 * 從剪貼簿的 HTML（Excel 複製會帶一份）取出表格，剝掉 Excel 塞的 mso-* 樣式/class，
 * 只留基本結構，套用跟隨主題的邊框樣式。抓不到表格回傳 null（呼叫端會退回純文字貼上）。
 */
export function extractExcelTable(html: string): string | null {
  const doc = new DOMParser().parseFromString(html, 'text/html');
  const table = doc.querySelector('table');
  if (!table) return null;

  table.querySelectorAll([...DROP_SUBTREE_TAGS].join(',')).forEach((el) => el.remove());

  [...table.attributes].forEach((attr) => table.removeAttribute(attr.name));

  const elements = [...table.querySelectorAll('*')].reverse();
  for (const el of elements) {
    const tag = el.tagName.toUpperCase();
    [...el.attributes].forEach((attr) => {
      const name = attr.name.toLowerCase();
      const keepSpan =
        (tag === 'TD' || tag === 'TH') &&
        (name === 'colspan' || name === 'rowspan') &&
        /^[1-9]\d*$/.test(attr.value.trim());
      if (!keepSpan) {
        el.removeAttribute(attr.name);
      }
    });
    if (tag === 'TD' || tag === 'TH') {
      el.setAttribute('style', TABLE_CELL_STYLE);
    } else if (!KEEP_EXCEL_TAGS.has(tag)) {
      // Excel 常把每個儲存格文字包一層 <span>/<font>，不需要的標籤直接攤平成純文字
      el.replaceWith(...el.childNodes);
    }
  }
  table.setAttribute('style', TABLE_STYLE);

  return table.outerHTML;
}
