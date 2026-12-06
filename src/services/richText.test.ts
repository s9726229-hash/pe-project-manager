import { describe, expect, it } from 'vitest';
import { extractExcelTable, sanitizeRichHtml } from './richText';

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
});
