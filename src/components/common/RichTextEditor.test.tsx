import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import RichTextEditor from './RichTextEditor';
import { clearImageMemoryCache, putImageRecord } from '../../services/imageStore';

describe('RichTextEditor', () => {
  afterEach(cleanup);

  it('syncs DOM properly when switching value A -> B -> A after emitting A', () => {
    const onChange = vi.fn();
    const { container, rerender } = render(<RichTextEditor value="<p>Note A</p>" onChange={onChange} />);

    const editor = container.querySelector('.rich-editor') as HTMLDivElement;
    expect(editor.innerHTML).toBe('<p>Note A</p>');

    // Simulate user editing Note A
    editor.innerHTML = '<p>Note A edited</p>';
    fireEvent.input(editor);
    expect(onChange).toHaveBeenCalledWith('<p>Note A edited</p>');

    // Parent passes edited value back (same instance)
    rerender(<RichTextEditor value="<p>Note A edited</p>" onChange={onChange} />);
    expect(editor.innerHTML).toBe('<p>Note A edited</p>');

    // Switch to Note B
    rerender(<RichTextEditor value="<p>Note B</p>" onChange={onChange} />);
    expect(editor.innerHTML).toBe('<p>Note B</p>');

    // Switch back to Note A -> must restore Note A content instead of staying on Note B
    rerender(<RichTextEditor value="<p>Note A edited</p>" onChange={onChange} />);
    expect(editor.innerHTML).toBe('<p>Note A edited</p>');
  });

  it('does not call onChange on blur when content was not modified', () => {
    const onChange = vi.fn();
    const { container } = render(<RichTextEditor value="<p>Read only check</p>" onChange={onChange} />);

    const editor = container.querySelector('.rich-editor') as HTMLDivElement;
    fireEvent.focus(editor);
    fireEvent.blur(editor);

    expect(onChange).not.toHaveBeenCalled();
  });

  it('hydrates local images from imageStore, opens lightbox on click, and removes image cleanly without emitting base64', async () => {
    clearImageMemoryCache();
    await putImageRecord({
      id: 'img-test-01',
      dataUrl: 'data:image/png;base64,iVBORw0KGgo=',
      name: 'sample.png',
      mimeType: 'image/png',
      bytes: 12,
      createdAt: '2026-12-10T00:00:00.000Z',
    });

    const onChange = vi.fn();
    const { container } = render(
      <RichTextEditor
        value='<p>說明</p><p><img data-img-id="img-test-01" alt="sample.png"></p>'
        onChange={onChange}
      />
    );

    const img = container.querySelector('img[data-img-id="img-test-01"]') as HTMLImageElement;
    expect(img).toBeTruthy();

    await waitFor(() => {
      expect(img.getAttribute('src')).toBe('data:image/png;base64,iVBORw0KGgo=');
    });

    // Blur without edits must not emit base64 or trigger onChange
    fireEvent.blur(container.querySelector('.rich-editor') as HTMLDivElement);
    expect(onChange).not.toHaveBeenCalled();

    // Clicking image opens Lightbox preview
    fireEvent.click(img);
    expect(screen.getByRole('dialog', { name: '放大檢視圖片' })).toBeTruthy();

    // Removing image from Lightbox updates content and emits storage-safe HTML
    fireEvent.click(screen.getByRole('button', { name: /從筆記移除/ }));
    expect(screen.queryByRole('dialog', { name: '放大檢視圖片' })).toBeNull();
    expect(onChange).toHaveBeenCalled();
    const emitted = onChange.mock.calls[onChange.mock.calls.length - 1][0] as string;
    expect(emitted).not.toContain('img-test-01');
    expect(emitted).not.toContain('data:image/');
  });

  it('applies semantic font color to selected text via toolbar color picker', () => {
    const onChange = vi.fn();
    const { container } = render(<RichTextEditor value="<p>重要提醒</p>" onChange={onChange} />);

    const p = container.querySelector('.rich-editor p') as HTMLParagraphElement;
    const textNode = p.firstChild as Text;
    const range = document.createRange();
    range.setStart(textNode, 0);
    range.setEnd(textNode, 2);
    const sel = window.getSelection();
    sel?.removeAllRanges();
    sel?.addRange(range);

    fireEvent.click(screen.getByRole('button', { name: '字體顏色' }));
    fireEvent.click(screen.getByRole('button', { name: '紅色（警示／重要）' }));

    expect(onChange).toHaveBeenCalled();
    const emitted = onChange.mock.calls[onChange.mock.calls.length - 1][0] as string;
    expect(emitted).toContain('data-color="danger"');
    expect(emitted).toContain('重要');
  });

  it('supports selecting a full column or row to batch-align and bold cells without storing selection classes', () => {
    const onChange = vi.fn();
    const { container } = render(
      <RichTextEditor
        value="<table><tbody><tr><td>M.2</td><td>SNDK</td></tr><tr><td>512GB</td><td>6</td></tr></tbody></table>"
        onChange={onChange}
      />
    );

    const secondColFirstCell = container.querySelectorAll('td')[1] as HTMLTableCellElement;
    const range = document.createRange();
    range.selectNodeContents(secondColFirstCell);
    range.collapse(true);
    const sel = window.getSelection();
    sel?.removeAllRanges();
    sel?.addRange(range);
    fireEvent.mouseUp(container.querySelector('.rich-editor') as HTMLDivElement);

    // 選整欄 → 應標記「已選 2 格」，套用置中對齊與粗體
    fireEvent.click(screen.getByRole('button', { name: '選整欄' }));
    expect(screen.getByText('已選 2 格')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: '置中對齊' }));
    fireEvent.click(screen.getByRole('button', { name: '粗體' }));

    const emitted = onChange.mock.calls[onChange.mock.calls.length - 1][0] as string;
    expect(emitted).not.toContain('rich-cell-selected');
    expect((emitted.match(/data-align="center"/g) ?? []).length).toBe(2);
    expect(emitted).toContain('<strong>SNDK</strong>');
    expect(emitted).toContain('<strong>6</strong>');
  });
});
