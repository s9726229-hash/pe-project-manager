interface ChangelogEntry {
  version: string;
  date: string;
  items: string[];
}

const CHANGELOG: ChangelogEntry[] = [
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
