import { describe, expect, it } from 'vitest';
import {
  extractExcelTable,
  extractReferencedImageIds,
  hasHtmlImage,
  normalizeSentinelColorNodes,
  sanitizeRichHtml,
  stripImageSrcForStorage,
} from './richText';

describe('richText sanitization', () => {
  it('removes scripts, iframes, images, and inline event handlers while keeping text and safe tables', () => {
    const dirty = [
      '<p onclick="alert(1)">Hello <b>World</b></p>',
      '<script>alert("xss")</script>',
      '<img src="x" onerror="alert(2)">',
      '<iframe src="https://evil.example"></iframe>',
      '<table class="x" onclick="evil()"><tbody><tr><th colspan="2" style="color:red">Header</th></tr><tr><td>A</td><td rowspan="bad">B</td></tr></tbody></table>',
    ].join('');

    const clean = sanitizeRichHtml(dirty);

    expect(clean).not.toContain('script');
    expect(clean).not.toContain('alert');
    expect(clean).not.toContain('onerror');
    expect(clean).not.toContain('onclick');
    expect(clean).not.toContain('iframe');
    expect(clean).not.toContain('<img');
    expect(clean).toContain('Hello');
    expect(clean).toContain('<b>World</b>');
    expect(clean).toContain('colspan="2"');
    expect(clean).not.toContain('rowspan="bad"');
    expect(clean).toContain('rgb(var(--theme-edge))');
  });

  it('extracts Excel table safely without scripts or unsafe attributes', () => {
    const excelHtml = '<table border="1" onclick="x()"><tr><td class="xl65" colspan="2"><span>Cell</span><script>bad()</script></td></tr></table>';
    const result = extractExcelTable(excelHtml);

    expect(result).toBeTruthy();
    expect(result).not.toContain('script');
    expect(result).not.toContain('onclick');
    expect(result).not.toContain('xl65');
    expect(result).toContain('colspan="2"');
    expect(result).toContain('Cell');
    expect(result).toContain('rgb(var(--theme-edge))');
  });

  it('allows controlled local images with data-img-id while stripping src/events and extracting referenced IDs', () => {
    const html =
      '<p>檢查點</p><p><img data-img-id="img-1234abcd" src="data:image/png;base64,AAAA" alt="電路圖" onerror="alert(1)"></p><img src="https://evil.example/x.png">';

    const clean = sanitizeRichHtml(html);
    expect(clean).toContain('data-img-id="img-1234abcd"');
    expect(clean).toContain('alt="電路圖"');
    expect(clean).not.toContain('data:image/png');
    expect(clean).not.toContain('evil.example');
    expect(clean).not.toContain('onerror');
    expect(hasHtmlImage(clean)).toBe(true);
    expect(extractReferencedImageIds(clean)).toEqual(['img-1234abcd']);

    const stripped = stripImageSrcForStorage(
      '<p><img data-img-id="img-1234abcd" src="data:image/png;base64,BBBB" alt="測試"></p>'
    );
    expect(stripped).toContain('data-img-id="img-1234abcd"');
    expect(stripped).not.toContain('data:image/png');
  });

  it('preserves whitelisted semantic data-color spans and normalizes sentinel color nodes', () => {
    const clean = sanitizeRichHtml(
      '<p><span data-color="danger" style="color:red">警示</span><span data-color="evil">bad</span></p>'
    );
    expect(clean).toContain('<span data-color="danger">警示</span>');
    expect(clean).not.toContain('data-color="evil"');
    expect(clean).not.toContain('style=');

    const container = document.createElement('div');
    container.innerHTML = '<font color="#d10001">紅字</font><font color="#d10000">還原</font>';
    normalizeSentinelColorNodes(container);
    expect(container.innerHTML).toBe('<span data-color="danger">紅字</span>還原');
  });

  it('preserves whitelisted data-align attributes on table cells and paragraphs', () => {
    const clean = sanitizeRichHtml(
      '<p data-align="center">標題</p><table><tbody><tr><th data-align="right">A</th><td data-align="invalid">B</td></tr></tbody></table>'
    );
    expect(clean).toContain('data-align="center"');
    expect(clean).toContain('data-align="right"');
    expect(clean).not.toContain('data-align="invalid"');
  });
});
