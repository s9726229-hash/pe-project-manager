interface ChangelogEntry {
  version: string;
  date: string;
  items: string[];
}

const CHANGELOG: ChangelogEntry[] = [
  {
    version: 'v1.9',
    date: '2026-12-08',
    items: [
      '範本管理改版：對齊知識庫左側分類樹狀目錄（自動選中預設範本、顯示階段數／子步驟數與預估總工期、左右獨立捲動）、右上新增「管理分類」（排序／刪除安全移轉範本）與行內二次確認刪除',
      '步驟編輯器瘦身：收斂每列常駐的 checklist 為右側精簡檢核圖示鈕（整體高度縮減逾 30%）、階段卡片改左側色條並顯示工期摘要、支援全部收合／展開與範本換分類',
      '行事曆滿版佈局：9:3 滿版視窗高度均分週列（日格可顯示至 5 筆）、右側拉滿整合「當日詳情＋本月排程一覽＋底部固定快速記待辦」',
      '設定頁優化：改為雙欄平衡佈局，補齊 6 項資料統計與本機 localStorage 空間用量條、新增外觀主題直接切換、自動備份狀態徽章與「立即留存快照」按鈕',
    ]
  },
  {
    version: 'v1.8',
    date: '2026-12-08',
    items: [
      '專案列表與詳情重整：對齊待辦頁篩選結構（關鍵字搜尋＋全部／進行中／有風險／已完成頁籤、已完成預設收合）、列級逾期與過期 MP 警示、移除空白刪除欄、詳情頂部進度摘要與分頁計數、側邊欄點「專案」可退回列表',
      '排程與規格瘦身：移除少用的甘特圖與單項負責人輸入框，階段卡片對齊待辦樣式（左側狀態色條、階段內已完成項目預設折疊、檢核清單收斂為精簡圖示鈕、全數完成保留不適用狀態）、規格分頁改雙欄分組排版、專案任務支援已完成折疊與同主控平台任務',
      '專案總表（SpecMatrix）升級：預設顯示進行中專案、新增狀態頁籤／主控篩選／搜尋／隱藏空白列、合併相鄰主控表頭、規格項目支援自訂與自動前綴分組收合（如 AML01/02）、修復多行儲存格編輯改用 textarea 並自動標示 PASS/OK/Ongoing/FAIL/NA 狀態色',
      '側邊欄精簡：將「規格欄位」整合進專案總表右上角「管理欄位」面板，並以分隔線區隔日常工作與管理設定',
      '知識庫改版（左側樹狀目錄）：移除頂部兩排分類膠囊，改為左側可折疊分類樹（清晰主次層級＋引導線）＋常用置頂區＋跨分類即時搜尋＋右上「管理分類」（排序／刪除安全移轉筆記）＋編輯器一鍵換分類與 6 秒刪除復原提示',
      '富文字表格操作升級：點進表格自動顯示「加一列／加一欄／刪列／刪欄」工具列（支援合併儲存格）、Tab 跳格與最後一格自動加列，並內建 20 步表格復原（按鈕＋Ctrl+Z）',
      '行事曆改版：改為左月曆＋右當日詳情面板，納入待辦預計完成日與下次追蹤日、新增類型／專案篩選與預設隱藏已完成、逾期項目統一顯紅、月曆顯示專案簡稱前綴，並可在右側快速新增該日待辦',
    ]
  },
  {
    version: 'v1.7',
    date: '2026-12-07',
    items: [
      '全域版面優化：修正寬表撐出瀏覽器橫捲軸（min-w-0）、側邊欄支援一鍵收合為圖示窄欄',
      '專案總表（SpecMatrix）升級：移除重複機種列、專案欄頭顯示客戶備註、固定頂部表頭與左欄雙向凍結、PCB板號不折行',
      '專案列表與詳情調整：欄寬比例最佳化（產品等級表頭不直排、詳情 PCB板號完整顯示）、新增預計 MP 日與前期遺留項提示',
      '里程碑新增「不適用 (N/A)」狀態，不拉低完成率、不誤判風險',
      '任務支援綁定「主控/Other（平台級）」、顯示「順延 N 次」紀錄徽章、修正延遲標籤折行與收斂卡片視覺高度',
      '跨頁統一專案識別名稱（主控 · 機種 (備註)），同名專案一眼辨識',
      '儀表板重整：精簡頂部狀態條、7:5 左右比例、雙層任務卡（顯露備註摘要＋預設前 8 筆可展開）、統一狀態下拉選單、單行快速記待辦、風險卡補進度條與預計 MP 日',
      '待辦事項優化：父任務預設折疊已完成子任務、行內直接顯露備註／受阻／追蹤日摘要、修正群組計數僅算未完成項目、全部視圖預設收合已完成區塊、新增關鍵字即時篩選並統一父任務操作列按鈕樣式',
    ]
  },
  {
    version: 'v1.6',
    date: '2026-12-07',
    items: [
      '全面時區修正（台灣本地日期工具），修正 Dashboard 本週範圍與凌晨跨日快照問題',
      '備份系統加固：匯入前格式驗證＋摘要確認＋自動留存今日快照、還原清舊 key、備份納入主題與欄寬',
      '資料與安全性強化：刪專案自動移轉任務至日常行政/雜項、全域搜尋排除虛擬專案、RichText HTML 白名單淨化',
      '精簡移除無入口歷史殘留模組（案件／文件），並維持舊版備份 JSON 向下相容',
      '核心流程補齊：專案可改狀態與啟動日（選擇性順推排程）、主控/Other 管理面板、專案內直接新增任務、甘特圖日期刻度與今日線、專案總表行內編輯與直跳規格分頁',
      '待辦頁新增專案篩選與歸屬調整、Dashboard 納入未設期限任務與快速啟動、行事曆支援展開全部與回到今天、全域搜尋擴充至規格／主控／里程碑／備註',
      '暖色亮主題表格框線／固定欄／並行色對比修復、統一術語、CI 部署前自動跑測試',
    ]
  },
  {
    version: 'v1.5',
    date: '2026-08-09',
    items: [
      '規格欄位系統（自訂欄位＋型別：文字/長文字/選項/人員/驗證狀態/清單）',
      '專案總表：跨專案規格比對，主控(CTL)/機種/PCB板號/備註固定列＋可自訂確認項目列',
      '專案命名欄位調整：小專案名稱→機種、產品線→PCB板號、大專案→主控/Other',
    ]
  },
  {
    version: 'v1.4',
    date: '2026-08-01',
    items: [
      '個人專案與待辦工作台版面優化',
    ]
  },
  {
    version: 'v1.3',
    date: '2026-07-29',
    items: [
      '雙主題色彩系統（暗色／暖色），主題設定可持久保存',
      'Dashboard、專案、範本、待辦全面套用主題色彩',
    ]
  },
  {
    version: 'v1.2',
    date: '2026-07-20',
    items: [
      '待辦事項篩選、Dashboard 待辦與進行中工作重整',
      '範本群組改為依日曆天數排程',
      '專案刪除連動清除案件／備忘／文件',
      '新增自動化測試涵蓋',
    ]
  },
  {
    version: 'v1.1',
    date: '2026-07-17',
    items: [
      'Dashboard 專案卡片可收合分組、1/3-2/3 版面',
      '專案列表新增備註欄、可拖曳調整欄寬',
      '設定新增自動備份（資料夾＋每日快照）',
      '備忘事項／知識庫支援表格（插入＋從 Excel 貼上）',
    ]
  },
  {
    version: 'v1.0',
    date: '2026-07-11',
    items: [
      '範本管理獨立頁面（master-detail 佈局）',
      '設定頁簡化為資料備份',
      '版本記錄獨立頁面',
      '專案排程 / 待辦採容器視覺（深色 header + divider row）',
    ]
  },
  {
    version: 'v0.9',
    date: '2026-07-11',
    items: [
      'StepEditor：groupOrder 改動自動重排並行',
      '群組折疊 ▼ 與並行括線 ⇉',
      '知識庫 master-detail 版面放大',
      '待辦備注欄（MessageSquare 圖示展開 textarea）',
      '子任務同步設定日期',
    ]
  },
  {
    version: 'v0.8',
    date: '2026-07-11',
    items: [
      '全局搜尋 ⌃K（專案 / 任務 / 案件 / 備注 / 知識庫）',
      'JSON 備份匯出 / 匯入還原',
      '標準 NPI 流程範本（42 項，6 階段：Kickoff / Design / EVT / DVT / PVT / MP）',
    ]
  },
  {
    version: 'v0.7',
    date: '2026-07',
    items: [
      'Dashboard 大/小專案卡片分組、進行中任務列表',
      '行事曆月視圖（含排程里程碑顯示）',
    ]
  },
  {
    version: 'v0.6',
    date: '2026-07',
    items: [
      '專案備忘事項（白板 textarea，單一整頁輸入）',
      '全域知識庫（分類 + 筆記 CRUD）',
    ]
  },
  {
    version: 'v0.5',
    date: '2026-07',
    items: [
      '案件管理（Issue / ECN / 替代料 CRUD）',
      '套用範本至專案、案件追蹤狀態',
    ]
  },
  {
    version: 'v0.4',
    date: '2026-07',
    items: [
      '待辦事項（跨專案、急件標記、順延記錄）',
      'Dashboard 待辦事項小工具',
    ]
  },
  {
    version: 'v0.3',
    date: '2026-07',
    items: [
      '專案核心：CRUD、工作日自動排程、里程碑管理',
      '大專案（Program）分組',
    ]
  },
  {
    version: 'v0.2',
    date: '2026-07',
    items: [
      '範本系統：分類、步驟、子步驟、checklist',
      'ECN / 替代料預設範本',
    ]
  },
  {
    version: 'v0.1',
    date: '2026-07',
    items: [
      '初始架構（Vite + React 18 + TypeScript + Tailwind CSS）',
      'localStorage 資料層（pe-pm: key prefix）',
    ]
  },
];

export default function Changelog() {
  return (
    <div className="max-w-2xl">
      <h1 className="text-2xl font-semibold mb-6">版本記錄</h1>

      <div className="relative">
        {/* 垂直時間線 */}
        <div className="absolute left-[3.25rem] top-0 bottom-0 w-px bg-surface" />

        <div className="space-y-8">
          {CHANGELOG.map((entry, idx) => (
            <div key={entry.version} className="flex gap-6">
              {/* 版本號 + 時間軸節點 */}
              <div className="flex flex-col items-end w-10 shrink-0 pt-0.5">
                <span className="text-xs font-mono font-bold text-accent whitespace-nowrap">
                  {entry.version}
                </span>
              </div>

              {/* 節點圓點 */}
              <div className="shrink-0 mt-1.5 relative z-10">
                <div className={`w-2.5 h-2.5 rounded-full border-2 ${idx === 0 ? 'bg-accent border-accent' : 'bg-panel border-edge'}`} />
              </div>

              {/* 內容卡片 */}
              <div className="flex-1 pb-2">
                <div className="text-xs text-ink-faint mb-2 font-mono">{entry.date}</div>
                <div className="bg-panel border border-edge rounded-lg px-4 py-3 space-y-1.5">
                  {entry.items.map((item, i) => (
                    <div key={i} className="flex items-start gap-2 text-sm text-ink-subtle">
                      <span className="text-ink-faint mt-0.5 shrink-0">·</span>
                      <span>{item}</span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
