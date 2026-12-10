// Note/KnowledgeNote 的 content 是一段 HTML（支援表格），這裡是共用的純函式：
// 純文字摘要（搜尋結果、列表預覽）、HTML 白名單淨化、插入表格、清理從 Excel 貼上的表格。

export function stripHtml(html: string): string {
  const doc = new DOMParser().parseFromString(html, 'text/html');
  return (doc.body.textContent ?? '').replace(/\s+/g, ' ').trim();
}

export function hasHtmlTable(html: string): boolean {
  return /<table[\s>]/i.test(html);
}

export function hasHtmlImage(html: string): boolean {
  return /<img\b[^>]*data-img-id=/i.test(html);
}

const SAFE_IMAGE_ID_RE = /^[a-zA-Z0-9_-]{4,80}$/;

export type RichTextColorKey = 'danger' | 'warning' | 'success' | 'accent' | 'muted' | 'default';
export type RichTextAlign = 'left' | 'center' | 'right';

export const ALLOWED_RICH_TEXT_COLORS = new Set<string>([
  'danger',
  'warning',
  'success',
  'accent',
  'muted',
  'default',
]);

export const ALLOWED_RICH_TEXT_ALIGNS = new Set<string>(['left', 'center', 'right']);

// 使用專屬 sentinel 色碼讓瀏覽器 execCommand('foreColor') 處理跨節點／跨表格選取，
// 再立即轉為語意化 <span data-color="...">，確保暗色與暖白雙主題都維持高對比。
export const RICH_COLOR_SENTINELS: Record<RichTextColorKey, { hex: string; rgb: string }> = {
  danger: { hex: '#d10001', rgb: 'rgb(209, 0, 1)' },
  warning: { hex: '#d10002', rgb: 'rgb(209, 0, 2)' },
  success: { hex: '#d10003', rgb: 'rgb(209, 0, 3)' },
  accent: { hex: '#d10004', rgb: 'rgb(209, 0, 4)' },
  muted: { hex: '#d10005', rgb: 'rgb(209, 0, 5)' },
  default: { hex: '#d10000', rgb: 'rgb(209, 0, 0)' },
};

function matchSentinelColor(raw: string | null | undefined): RichTextColorKey | null {
  if (!raw) return null;
  const norm = raw.trim().toLowerCase().replace(/\s+/g, '');
  for (const [key, spec] of Object.entries(RICH_COLOR_SENTINELS) as Array<
    [RichTextColorKey, { hex: string; rgb: string }]
  >) {
    if (norm === spec.hex || norm === spec.rgb.replace(/\s+/g, '')) {
      return key;
    }
  }
  return null;
}

/**
 * 將 execCommand('foreColor') 產出的 <font color="..."> 或 <span style="color: ...">
 * 轉換為語意化 <span data-color="...">；若選為 default 且外層無套色則直接攤平移除。
 */
export function normalizeSentinelColorNodes(container: HTMLElement): void {
  const candidates = [...container.querySelectorAll('font[color], span[style]')].reverse();
  for (const el of candidates) {
    const colorAttr = el.tagName.toUpperCase() === 'FONT'
      ? el.getAttribute('color')
      : (el as HTMLElement).style?.color;
    const key = matchSentinelColor(colorAttr);
    if (!key) continue;

    if (key === 'default') {
      const hasColoredAncestor = !!el.parentElement?.closest('[data-color]:not([data-color="default"])');
      if (!hasColoredAncestor) {
        el.replaceWith(...el.childNodes);
        continue;
      }
    }

    const span = container.ownerDocument.createElement('span');
    span.setAttribute('data-color', key);
    while (el.firstChild) {
      span.appendChild(el.firstChild);
    }
    el.replaceWith(span);
  }
}

export function extractReferencedImageIds(html: string): string[] {
  if (!html || !html.includes('data-img-id')) return [];
  const doc = new DOMParser().parseFromString(html, 'text/html');
  const ids = new Set<string>();
  doc.body.querySelectorAll('img[data-img-id]').forEach((img) => {
    const id = img.getAttribute('data-img-id')?.trim();
    if (id && SAFE_IMAGE_ID_RE.test(id)) ids.add(id);
  });
  return Array.from(ids);
}

export function buildImageHtml(id: string, alt = '圖片'): string {
  const safeAlt = alt.replace(/[&"<>]/g, (ch) =>
    ch === '&' ? '&amp;' : ch === '"' ? '&quot;' : ch === '<' ? '&lt;' : '&gt;'
  );
  return `<p><img data-img-id="${id}" alt="${safeAlt}"></p><p><br></p>`;
}

/**
 * 將編輯器 DOM 的 HTML 轉成寫入 localStorage 用的輕量格式：
 * 移除 img[data-img-id] 的 src（base64 留在 IndexedDB），避免 localStorage 膨脹。
 */
export function stripImageSrcForStorage(html: string): string {
  if (!html || !html.includes('<img')) return html;
  const doc = new DOMParser().parseFromString(html, 'text/html');
  doc.body.querySelectorAll('img').forEach((img) => {
    const id = img.getAttribute('data-img-id')?.trim();
    if (!id || !SAFE_IMAGE_ID_RE.test(id)) {
      img.remove();
      return;
    }
    const alt = img.getAttribute('alt')?.trim().slice(0, 120) ?? '';
    [...img.attributes].forEach((attr) => img.removeAttribute(attr.name));
    img.setAttribute('data-img-id', id);
    if (alt) img.setAttribute('alt', alt);
  });
  return doc.body.innerHTML;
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
  'IMG',
]);

/**
 * 淨化儲存在 Note / KnowledgeNote 裡的 HTML，僅保留純文字、基本排版、表格與受控本機圖片白名單，
 * 移除 script / iframe / 外部未授權圖片 / 事件屬性（on*）等潛在 XSS 內容。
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

    if (tag === 'IMG') {
      const imgId = el.getAttribute('data-img-id')?.trim();
      if (!imgId || !SAFE_IMAGE_ID_RE.test(imgId)) {
        el.remove();
        continue;
      }
      const alt = el.getAttribute('alt')?.trim().slice(0, 120) ?? '';
      [...el.attributes].forEach((attr) => el.removeAttribute(attr.name));
      el.setAttribute('data-img-id', imgId);
      if (alt) el.setAttribute('alt', alt);
      continue;
    }

    const attrs = [...el.attributes];
    for (const attr of attrs) {
      const name = attr.name.toLowerCase();
      const keepSpan =
        (tag === 'TD' || tag === 'TH') &&
        (name === 'colspan' || name === 'rowspan') &&
        /^[1-9]\d*$/.test(attr.value.trim());
      const keepColor =
        tag === 'SPAN' &&
        name === 'data-color' &&
        ALLOWED_RICH_TEXT_COLORS.has(attr.value.trim());
      const keepAlign =
        (tag === 'TD' || tag === 'TH' || tag === 'P' || tag === 'DIV') &&
        name === 'data-align' &&
        ALLOWED_RICH_TEXT_ALIGNS.has(attr.value.trim());
      if (!keepSpan && !keepColor && !keepAlign) {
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
