import { FileText } from 'lucide-react';
import type { Note } from '../../types';
import RichTextEditor from '../common/RichTextEditor';

interface NotesTabProps {
  note: Note | undefined;
  onSave: (content: string) => void;
}

function formatDate(iso: string): string {
  return iso.slice(0, 16).replace('T', ' ');
}

// 大白板風格：一個專案就一塊自由書寫的區域，與知識庫卡片視覺一致。
export default function NotesTab({ note, onSave }: NotesTabProps) {
  return (
    <section className="rounded-xl border border-edge bg-panel/50 overflow-hidden flex flex-col">
      <div className="flex items-center justify-between gap-2 px-4 py-2 border-b border-edge/70 bg-surface/55">
        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-ink-subtle">
          <FileText size={13} className="text-accent shrink-0" aria-hidden="true" />
          專案備忘白板
        </span>
        {note && (
          <span className="text-[11px] font-mono text-ink-faint">
            最後更新：{formatDate(note.updatedAt)}
          </span>
        )}
      </div>
      <RichTextEditor
        value={note?.content ?? ''}
        onChange={onSave}
        placeholder="這裡是這個專案的備忘白板，隨手記點什麼，也可以插入表格或貼上截圖..."
        className="min-h-[calc(100vh-20rem)]"
      />
    </section>
  );
}
