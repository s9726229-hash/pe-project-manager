import {
  ArrowRight,
  BookOpen,
  CalendarDays,
  CheckSquare,
  FileStack,
  FolderKanban,
  HelpCircle,
  Keyboard,
  LayoutDashboard,
  Package,
  Settings as SettingsIcon,
  ShieldCheck,
  Table,
} from 'lucide-react';
import type { ViewState } from '../App';

interface UserGuideProps {
  onNavigate: (view: ViewState) => void;
}

interface GuideCard {
  view: ViewState;
  title: string;
  subtitle: string;
  icon: typeof LayoutDashboard;
  bullets: string[];
}

const QUICK_FLOW = [
  { step: '1', title: '建主控與專案', desc: '套用 NPI 範本自動排出里程碑日期' },
  { step: '2', title: '專案總表對照', desc: '分組管理欄位＋下拉標記驗證狀態燈' },
  { step: '3', title: '待辦分球權', desc: '切分待我處理／等對方與短／長期' },
  { step: '4', title: '定期備份資料', desc: '單機儲存，設定自動備份或匯出 JSON' },
];

const GUIDE_CARDS: GuideCard[] = [
  {
    view: 'DASHBOARD',
    title: '儀表板',
    subtitle: '每日開工總覽',
    icon: LayoutDashboard,
    bullets: [
      '左側「立即處理」依延遲／待我處理／進行中／等對方分頁，支援單行快速記待辦。',
      '右側彙整進行中專案進度條、風險警示與預計 MP 日，點擊直接進入詳情。',
    ],
  },
  {
    view: 'PROJECTS',
    title: '專案管理',
    subtitle: '主控群組與 NPI 排程',
    icon: FolderKanban,
    bullets: [
      '右上「管理主控/Other」右側抽屜可拖曳排順序（同步專案總表欄序），刪除時可合併至其他主控。',
      '專案詳情含排程進度（支援標記「不適用 N/A」不計風險）、任務、備忘與規格四個分頁。',
    ],
  },
  {
    view: 'SPEC_MATRIX',
    title: '專案總表',
    subtitle: '跨專案規格與驗證狀態',
    icon: Table,
    bullets: [
      '點儲存格直接編輯：型別分「文字」（純多行）與「驗證狀態」（下拉選 待測 / Ongoing / PASS / FAIL / N/A，並可附掛單號／備註）。',
      '右上「管理欄位」右側抽屜支援分組卡片、跨組拖曳排序、整組改名／複製與批次新增；同名分組自動整合顯示。',
    ],
  },
  {
    view: 'SAMPLES',
    title: '樣品／驗證',
    subtitle: 'RC／BOM 帳務與驗證進度彙整',
    icon: Package,
    bullets: [
      '「樣品帳務」以 RC 領料單號與 BOM 料號管理批次樣品，自動即時計算在手／外借／送測／移出顆數，超額分配自動阻擋並標示異常。',
      '「驗證進度」以驗證項目為主軸彙整所有送測單，支援依驗證項目／專案／日期分組、原地改驗證狀態（自動同步專案總表）與一鍵歸還切換。',
    ],
  },
  {
    view: 'TASKS',
    title: '待辦事項',
    subtitle: '球權切換與 MD 匯入',
    icon: CheckSquare,
    bullets: [
      '支援「待我處理 ↔ 等對方」球權、「短期 / 長期」週期、子任務、順延紀錄與列表內直接換專案歸屬。',
      '右上「匯入 MD」可貼上或上傳工作備忘四象限表格，自動推薦專案歸屬並增量更新。',
    ],
  },
  {
    view: 'CALENDAR',
    title: '行事曆',
    subtitle: '跨專案里程碑與待辦日曆',
    icon: CalendarDays,
    bullets: [
      '支援「月視圖／週視圖」切換，整合專案預計里程碑與待辦到期日，以左側色條與類型燈區分並自動標紅逾期項目。',
      '右側抽屜風格面板支援當日待辦一鍵改狀態、+3天／+1週 順延、點開任務詳情抽屜與底部快速新增當日待辦。',
    ],
  },
  {
    view: 'KNOWLEDGE_BASE',
    title: '知識庫',
    subtitle: 'SOP、驗證條件與對照表',
    icon: BookOpen,
    bullets: [
      '左側分類樹＋常用置頂＋跨分類即時搜尋；右上「管理分類」抽屜支援拖曳排序與刪除時安全移轉筆記。',
      '內文支援從 Excel 直接貼上表格，點進表格自動顯示增刪列欄工具列（支援 20 步復原）。',
    ],
  },
  {
    view: 'TEMPLATE_MANAGER',
    title: '範本管理',
    subtitle: '自訂 NPI 階段與並行工期',
    icon: FileStack,
    bullets: [
      '排程採日曆天數計算，同 groupOrder 的子步驟並行推進；套用後各專案仍可自由增刪項目。',
      '右上「管理分類」抽屜可拖曳調整分類順序，刪除分類時自動移轉底下範本。',
    ],
  },
  {
    view: 'SETTINGS',
    title: '設定與備份',
    subtitle: '本機儲存、快照與主題',
    icon: SettingsIcon,
    bullets: [
      '全部資料存在瀏覽器本機（無需登入／不傳送至外部伺服器），支援完整備份、一鍵「匯出模板包」與自訂模組匯出。',
      '匯入還原可預覽並勾選指定模組（含「僅匯入模板」預設），未勾選資料保留不動，且匯入前自動保留今日快照供反悔。',
    ],
  },
];

const SHORTCUTS = [
  { keys: 'Ctrl + K', desc: '開啟全域搜尋（可搜專案、板號、任務 #編號、來源、規格與知識庫）' },
  { keys: 'Ctrl + Enter', desc: '儲存專案總表多行儲存格編輯' },
  { keys: 'Esc', desc: '關閉右側管理抽屜、搜尋視窗或取消儲存格編輯' },
  { keys: '拖曳握把', desc: '管理欄位／主控／分類抽屜內直接拖曳排序，規格欄位可跨組拖曳換組' },
];

export default function UserGuide({ onNavigate }: UserGuideProps) {
  return (
    <div className="max-w-5xl space-y-6">
      {/* 標題區 */}
      <div className="flex items-start justify-between gap-4 flex-wrap">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <HelpCircle size={20} className="text-accent shrink-0" aria-hidden="true" />
            <h1 className="text-2xl font-semibold">操作說明</h1>
          </div>
          <p className="text-xs text-ink-muted">
            PE Project Manager 為 NPI 單機工作台，以下整理日常使用流程與各模組核心操作。
          </p>
        </div>
        <div className="flex items-center gap-1.5 text-xs text-ink-subtle bg-panel border border-edge rounded-lg px-3 py-1.5">
          <ShieldCheck size={14} className="text-success shrink-0" aria-hidden="true" />
          <span>資料僅存於本機瀏覽器 · 支援 JSON 備份還原</span>
        </div>
      </div>

      {/* 四步驟快速上手 */}
      <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        {QUICK_FLOW.map((item) => (
          <div key={item.step} className="rounded-xl border border-edge bg-panel/70 px-3.5 py-3 space-y-1">
            <div className="flex items-center gap-2">
              <span className="inline-flex h-5 w-5 items-center justify-center rounded-full bg-accent/20 text-accent text-xs font-semibold tabular-nums">
                {item.step}
              </span>
              <span className="text-sm font-medium text-ink">{item.title}</span>
            </div>
            <p className="text-xs text-ink-muted leading-relaxed pl-7">{item.desc}</p>
          </div>
        ))}
      </section>

      {/* 各模組操作重點 */}
      <section className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
        {GUIDE_CARDS.map(({ view, title, subtitle, icon: Icon, bullets }) => (
          <div
            key={view}
            className="rounded-xl border border-edge bg-panel/60 p-4 flex flex-col justify-between gap-3"
          >
            <div className="space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <Icon size={16} className="text-accent shrink-0" aria-hidden="true" />
                  <h2 className="text-sm font-semibold text-ink">{title}</h2>
                  <span className="text-xs text-ink-faint truncate">{subtitle}</span>
                </div>
                <button
                  type="button"
                  onClick={() => onNavigate(view)}
                  className="inline-flex items-center gap-1 text-xs text-accent hover:underline shrink-0"
                >
                  前往 <ArrowRight size={12} />
                </button>
              </div>
              <ul className="space-y-1.5 text-xs text-ink-subtle leading-relaxed">
                {bullets.map((line, idx) => (
                  <li key={idx} className="flex items-start gap-2">
                    <span className="text-ink-faint mt-0.5">•</span>
                    <span>{line}</span>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        ))}
      </section>

      {/* 快捷鍵與操作技巧 */}
      <section className="rounded-xl border border-edge bg-panel/60 p-4 space-y-3">
        <div className="flex items-center gap-2">
          <Keyboard size={15} className="text-accent shrink-0" aria-hidden="true" />
          <h2 className="text-sm font-semibold text-ink">快捷鍵與小技巧</h2>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          {SHORTCUTS.map((item) => (
            <div
              key={item.keys}
              className="flex items-start gap-2.5 rounded-lg bg-surface/55 border border-edge/60 px-3 py-2 text-xs"
            >
              <kbd className="px-1.5 py-0.5 rounded bg-panel border border-edge text-[11px] font-mono text-accent whitespace-nowrap shrink-0">
                {item.keys}
              </kbd>
              <span className="text-ink-subtle leading-snug">{item.desc}</span>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
