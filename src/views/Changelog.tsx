import { useState } from 'react';
import { Bug, ChevronDown, ChevronRight, Sparkles, Wrench } from 'lucide-react';

type ChangeKind = 'feat' | 'improve' | 'fix';

interface ChangelogItem {
  kind: ChangeKind;
  area: string;
  text: string;
}

interface ChangelogEntry {
  version: string;
  date: string;
  headline: string;
  items: ChangelogItem[];
}

const KIND_META: Record<ChangeKind, { label: string; style: string }> = {
  feat: { label: '新功能', style: 'text-accent bg-accent/10 border-accent/30' },
  improve: { label: '優化', style: 'text-info bg-info/10 border-info/30' },
  fix: { label: '修正', style: 'text-warning bg-warning/10 border-warning/30' },
};

function renderKindIcon(kind: ChangeKind) {
  switch (kind) {
    case 'feat':
      return <Sparkles size={11} className="shrink-0" aria-hidden="true" />;
    case 'improve':
      return <Wrench size={11} className="shrink-0" aria-hidden="true" />;
    case 'fix':
      return <Bug size={11} className="shrink-0" aria-hidden="true" />;
  }
}

const CHANGELOG: ChangelogEntry[] = [
  {
    version: 'v1.21',
    date: '2026-12-21',
    headline: '樣品流向與總表快選升級、詳情分區速覽與專案總表打磨',
    items: [
      { kind: 'feat', area: '樣品流向', text: '「環測」更名為 Reliability、「PCBA Qual」統一大寫為 PCBA QUAL（舊資料自動歸併顯示）；僅 PCBA QUAL／Reliability／Thermal shock 顯示測試單號（建議填寫），送測類別「單位／對象」改為選填並補上克制的必填標示' },
      { kind: 'feat', area: '總表快選', text: '樣品詳情新增與編輯流向支援「一鍵快選同步專案總表」，自動依送測類別、SSD 企業級／標準容量等效（如 2TB↔1920GB）與同批次分組優先推薦欄位，未綁定專案時可直接原地選取' },
      { kind: 'improve', area: '樣品詳情', text: '批次基本資料改為精簡摘要卡（點「編輯資料」再展開），流向清單清楚分隔為「送測中」、「借出／移出」與虛線下方的「已歸還」；新增表單改展開於紀錄上方並於送出後自動收合' },
      { kind: 'improve', area: '新增樣品／驗證', text: '新增樣品批次改為三段分層並補齊企業級容量快捷鈕（480GB–7680GB）；驗證進度移除重複篩選膠囊列、去重總表分組前綴與冗餘對象文字，並排除非送測的「其他」雜項' },
      { kind: 'improve', area: '專案總表', text: '驗證狀態格統一為單行「[狀態燈] 單號」排版；「隱藏空白列」改為一併隱藏僅含 N/A 的列；編輯儲存格自動捲入視野、補上取消鈕與舊格式狀態去重；管理欄位抽屜對齊欄寬並新增快速搜尋' },
      { kind: 'improve', area: '暖色主題', text: '大幅強化暖色亮白主題的進行中／待辦／已完成／逾期等狀態色票與淡底徽章彩度，並將全站「待辦」徽章統一為清晰藍色識別' },
    ],
  },
  {
    version: 'v1.20',
    date: '2026-12-14',
    headline: '樣品驗證進度彙整視圖上線：跨案追蹤送測單、原地改狀態與總表自動同步',
    items: [
      { kind: 'feat', area: '樣品／驗證', text: '側邊欄導覽統一更新為「儀表板」與「樣品／驗證」；頁內頂部新增「樣品帳務 ｜ 驗證進度」雙分頁切換，以既有送測流向為單一來源彙整所有測試單號、測項、來源 RC 與預計歸還日' },
      { kind: 'feat', area: '驗證進度', text: '提供 4 張驗證 KPI 快篩卡（總送測／進行中待測／FAIL／PASS 與通過率）、狀態快篩，預設以「依驗證項目」分組並可切換依專案／依日期' },
      { kind: 'feat', area: '原地操作', text: '列表直接支援原地修改驗證狀態（同步自動寫回專案總表並閃示「✓ 已同步」）與一鍵切換「歸還／已歸還」（含超額歸還防呆）' },
      { kind: 'improve', area: '詳情聯動', text: '點選驗證進度任一送測列即可開啟該批樣品詳情抽屜，並自動展開對應的送測紀錄以便深入編修' },
    ],
  },
  {
    version: 'v1.19',
    date: '2026-12-14',
    headline: '待辦原地改專案／到期日、排程階段篩選與暖色對比打磨',
    items: [
      { kind: 'feat', area: '待辦事項', text: '列表列支援直接修改「專案／主控」下拉選單與「到期日」（含子任務與專案內任務分頁），免點進抽屜即可快速調整並自動保留順延紀錄' },
      { kind: 'improve', area: '待辦新增', text: '新增待辦表單送出後自動將到期日重置回今天，避免補記過去日期後誤建逾期任務' },
      { kind: 'feat', area: '專案排程', text: '排程進度工具列新增「全部階段／僅未完成／僅逾期」快篩，範本管理與專案進度補上清楚語意提示' },
      { kind: 'improve', area: '介面打磨', text: '操作說明補齊「樣品管理」卡片；Dashboard 0 值改柔和中性色並補齊單位與跨年 MP 年份；調深暖色亮白琥珀色對比，新增同名專案加溫和提醒' },
    ],
  },
  {
    version: 'v1.18',
    date: '2026-12-13',
    headline: '樣品超額防呆、刪除專案影響預覽與備份新鮮度安全網',
    items: [
      { kind: 'fix', area: '樣品管理', text: '在手顆數改為保留真實餘額（不再將負數夾為 0）；新增／修改流向或取消歸還超額時直接阻擋並顯示可用上限，超額批次於清單與抽屜顯紅標記「超額異常」' },
      { kind: 'improve', area: '專案管理', text: '刪除專案確認框帶出專案名稱並逐項列出受影響的任務、綁定樣品、備忘、規格與排程筆數，刪除前自動留存今日快照供反悔' },
      { kind: 'feat', area: '備份／快照', text: '匯出備份檔自動寫入版本與匯出時間 Metadata 並於匯入預覽顯示；每日快照按「還原」時展開現況 vs. 快照筆數差異對照預覽' },
      { kind: 'feat', area: '側邊欄提醒', text: '僅在空間達 75%、自動備份授權失效或逾 7 天未備份時於「設定」旁亮低調提示點，設定頁頂部同步顯示最近備份時間' },
    ],
  },
  {
    version: 'v1.17',
    date: '2026-12-13',
    headline: '選擇性匯入／匯出模板包 ＆ 行事曆月／週視圖與抽屜式詳情升級',
    items: [
      { kind: 'feat', area: '設定／還原', text: '匯入 JSON 備份檔預覽時可逐項勾選要還原的模組（範本、總表欄位、專案與備忘、待辦、樣品、知識庫與圖片），未勾選的本機資料保留不覆蓋' },
      { kind: 'feat', area: '模板包', text: '新增一鍵「匯出模板包」（僅含範本與總表欄位，不含個人專案與待辦）、「自訂匯出」與匯入預覽「僅匯入模板」快速預設' },
      { kind: 'improve', area: '資料一致', text: '局部匯入前維持自動留存今日快照防呆；跨模組局部還原自動修復任務／樣品的專案歸屬並同步維護圖片庫' },
      { kind: 'feat', area: '行事曆', text: '新增「月視圖／週視圖」切換（週視圖採 7 欄滿高日程卡片），月曆強化週末淡底區隔、事件左側色條與清晰類型燈' },
      { kind: 'improve', area: '行事曆面板', text: '右側當日面板升級為新版抽屜風格，支援當日待辦一鍵切換狀態、+3天／+1週 快捷順延，點擊任務即可滑出任務詳情抽屜完整編修' },
    ],
  },
  {
    version: 'v1.16',
    date: '2026-12-11',
    headline: '範本管理與專案排程支援第 3 層子步驟樹狀展開',
    items: [
      { kind: 'feat', area: '範本管理', text: '步驟右側新增「↳ 新增子步驟」，父步驟套用與待辦子項目一致的 [v] 展開箭頭、子項數膠囊、彙總工期與內凹 └ 樹狀連線' },
      { kind: 'feat', area: '專案排程', text: '個別專案「排程進度」頁同步支援第 3 層父子步驟，父步驟自動彙整狀態、子項完成比與日期區間，並提供一鍵「全完成」' },
      { kind: 'improve', area: '排程互動', text: '一般步驟一鍵轉父步驟時自動承接原工期；刪除最後一個子步驟時自動安全退回一般步驟' },
    ],
  },
  {
    version: 'v1.15',
    date: '2026-12-11',
    headline: '樣品管理模組上線：RC／BOM 帳務追蹤與專案總表自動同步',
    items: [
      { kind: 'feat', area: '樣品管理', text: '新增獨立「樣品管理」頁，以領料單號 (RC) 與 BOM 料號為主視覺管理手邊樣品批次、容量／板廠、領料總數與即時在手／外借／送測／移出顆數' },
      { kind: 'feat', area: '樣品流向', text: '支援 PCBA Qual／環測／Thermal shock／安規／FAE／借出／轉帳他人／報廢／其他 9 種流向，全數移出時掛帳自動判讀為「已銷帳」' },
      { kind: 'feat', area: '專案總表同步', text: '送測紀錄綁定任一總表欄位後，更新驗證狀態或確認測試單號即非破壞性自動同步（只列驗證狀態與測試單號，改寫單號原地取代）' },
      { kind: 'improve', area: '詳情抽屜', text: '右側滿高樣品詳情抽屜支援即時自動儲存，既有流向紀錄預設折疊、點擊展開可完整修改所有欄位，歸還燈號統一為「已歸還亮綠勾」' },
      { kind: 'feat', area: '搜尋／備份', text: '全域搜尋 Ctrl+K 納入樣品批次與測試單號；備份還原與設定頁選擇性清除同步整合樣品資料' },
    ],
  },
  {
    version: 'v1.14',
    date: '2026-12-11',
    headline: '儀表板簡化、專案頁重構、表格對齊與選擇性清資料',
    items: [
      { kind: 'improve', area: '儀表板', text: '大幅精簡待辦列表欄位（點列直開右側詳情抽屜），右欄補上「進行中專案近況」並吸頂消除空白' },
      { kind: 'improve', area: '專案頁', text: '升級 5 欄固定網格與 4 張統計卡（30 天內 MP 可快篩），新增右側「專案快覽」抽屜免跳頁快改狀態' },
      { kind: 'improve', area: '個別專案', text: '改為 2 行精簡標頭＋右側「編輯資料」抽屜；專案任務分頁改用新版對齊表與詳情抽屜（淘汰舊版 TaskRow）' },
      { kind: 'improve', area: '排程／範本', text: '移除置中並行橫幅與彩虹色，改用固定網格＋左側主題色並行括號軌；範本管理與知識庫分類預設全收合並將標頭壓縮為單列' },
      { kind: 'improve', area: '待辦／行事曆', text: '全站移除「下次追蹤日」回歸單一到期日模型；待辦標題支援 2 行顯示、放寬專案欄寬並釐清已完成子項計數' },
      { kind: 'feat', area: '知識庫', text: '編輯器新增靠左／置中／靠右對齊、強化雙主題粗體對比，並支援一鍵「選整列／選整欄／選整表」批次改格式與複製貼回 Excel' },
      { kind: 'improve', area: '專案總表／規格', text: '總表表頭機種名支援 2 行顯示；個別專案規格分頁全空白分組預設折疊並提供「僅看已填」濾鏡' },
      { kind: 'feat', area: '設定頁', text: '新增依模組勾選的「清除本機資料」功能，自動維護孤兒任務關聯並同步清理未引用圖片庫' },
    ],
  },
  {
    version: 'v1.13',
    date: '2026-12-10',
    headline: '專案總表自訂分頁、知識庫圖片與字色',
    items: [
      { kind: 'feat', area: '專案總表', text: '新增工作表式「自訂分頁」，可自由開新分頁管理不同類別的獨立欄位' },
      { kind: 'improve', area: '專案總表', text: '強化頂部（含 PCB 板號與等級）與左側雙向凍結、保留分組折疊與十字高亮' },
      { kind: 'feat', area: '專案總表', text: '新增整組一鍵轉型別、5 顆彩色狀態鈕、全欄位一鍵「設為 N/A」自動轉圖示，與匯出 CSV' },
      { kind: 'improve', area: '專案總表', text: '主控改橫排快切膠囊，新增「篩選測項」與「僅看進行中/異常」濾鏡' },
      { kind: 'feat', area: '知識庫', text: '支援 Ctrl+V 貼上截圖、上傳／拖曳插圖與點圖放大；圖片自動壓縮存 IndexedDB 並隨備份打包' },
      { kind: 'feat', area: '知識庫', text: '編輯器新增「粗體」與雙主題高對比「字體顏色」色盤' },
      { kind: 'feat', area: '待辦事項', text: '匯入 MD 支援公司 AI「每日異動（Delta）」格式與無編號比對，設定頁新增一鍵複製 AI 規格' },
      { kind: 'fix', area: '知識庫／主題', text: '修復切換置頂筆記時內容卡住的異常，並消除切換深色／暖色主題時的頓挫感' },
    ],
  },
  {
    version: 'v1.12',
    date: '2026-12-09',
    headline: '待辦精簡對齊清單、詳情抽屜與高對比主題',
    items: [
      { kind: 'improve', area: '待辦事項', text: '改為 7 欄固定對齊清單，點一下滑出右側詳情抽屜（支援 +3天／+1週 快捷順延）' },
      { kind: 'feat', area: '待辦事項', text: '新增「依時間 ↔ 依主控」分組切換、過期追蹤日自動浮出提醒與區塊收合' },
      { kind: 'improve', area: '外觀主題', text: '暖色亮白主色改為暖靛藍區隔逾期紅燈；暗色模式同步提升框線與文字對比' },
    ],
  },
  {
    version: 'v1.11',
    date: '2026-12-09',
    headline: '管理抽屜全面統一、驗證狀態燈與操作說明',
    items: [
      { kind: 'improve', area: '專案總表', text: '同名分組自動整合、精簡重複前綴；規格型別收斂為「文字」與「驗證狀態」' },
      { kind: 'improve', area: '管理面板', text: '總表欄位、主控、知識庫與範本分類全面升級為右側滿高抽屜，支援拖曳排序與批次新增' },
      { kind: 'feat', area: '側邊欄', text: '新增「操作說明」頁，整理工作流、各模組重點與常用快捷鍵' },
    ],
  },
  {
    version: 'v1.10',
    date: '2026-12-08',
    headline: '待辦球權／週期分類與工作備忘 MD 匯入',
    items: [
      { kind: 'feat', area: '待辦事項', text: '新增「待我處理 ↔ 等對方」球權與「短期／長期」分類，頁籤改為 6 組常用視角' },
      { kind: 'feat', area: '待辦事項', text: '右上角新增「匯入 MD」，自動解析工作備忘並推薦歸屬專案、增量同步不重複' },
      { kind: 'improve', area: '首頁／搜尋', text: 'Dashboard 同步改用球權分類；全域搜尋 Ctrl+K 支援搜編號與來源' },
    ],
  },
  {
    version: 'v1.9',
    date: '2026-12-08',
    headline: '範本樹狀目錄、滿版行事曆與設定頁重整',
    items: [
      { kind: 'improve', area: '範本管理', text: '改為左側分類樹狀目錄與精簡步驟卡片，支援安全移轉刪除分類' },
      { kind: 'improve', area: '行事曆', text: '改為 9:3 滿版佈局，右側整合當日詳情、本月排程與底部快速記待辦' },
      { kind: 'improve', area: '設定頁', text: '改為雙欄佈局，顯示本機空間用量條、主題切換與「立即留存快照」按鈕' },
    ],
  },
  {
    version: 'v1.8',
    date: '2026-12-08',
    headline: '專案、總表、知識庫與行事曆全面改版',
    items: [
      { kind: 'improve', area: '專案頁', text: '新增狀態頁籤、逾期警示與精簡階段卡片，移除少用的甘特圖' },
      { kind: 'improve', area: '知識庫', text: '改為左側分類樹＋常用置頂＋跨分類即時搜尋，刪除提供 6 秒復原提示' },
      { kind: 'feat', area: '表格編輯', text: '點進表格顯示增刪列／欄工具列、Tab 跳格自動加列，內建 20 步復原' },
      { kind: 'improve', area: '行事曆', text: '改為左月曆＋右當日詳情，納入追蹤日並可在右側直接新增待辦' },
    ],
  },
  {
    version: 'v1.7',
    date: '2026-12-07',
    headline: '首頁工作台重整、N/A 里程碑與平台任務',
    items: [
      { kind: 'improve', area: '全域版面', text: '側邊欄支援一鍵收合窄欄，修正寬表撐出橫向捲軸問題' },
      { kind: 'feat', area: '排程／待辦', text: '里程碑支援「不適用 (N/A)」，任務可綁定主控平台並顯示順延次數' },
      { kind: 'improve', area: '儀表板', text: '重整為 7:5 雙欄佈局，加入單行快速記待辦與風險專案進度條' },
    ],
  },
  {
    version: 'v1.6',
    date: '2026-12-07',
    headline: '本地時區修正、備份防呆與核心流程補強',
    items: [
      { kind: 'fix', area: '日期與備份', text: '改用台灣本地日期避免跨日誤差；匯入備份前先驗證、顯示摘要並自動存快照' },
      { kind: 'improve', area: '安全性', text: '刪除專案自動將任務移轉至雜項；富文字加入 HTML 白名單淨化' },
      { kind: 'feat', area: '核心流程', text: '專案支援改啟動日順推排程；全域搜尋擴充至規格、主控與里程碑' },
    ],
  },
  {
    version: 'v1.5',
    date: '2026-08-09',
    headline: '專案總表（SpecMatrix）與自訂規格欄位',
    items: [
      { kind: 'feat', area: '專案總表', text: '新增跨專案規格比對總表與自訂欄位系統' },
      { kind: 'improve', area: '專案命名', text: '欄位用語調整為「主控/Other」、「機種」、「PCB板號」' },
    ],
  },
  {
    version: 'v1.3 – v1.4',
    date: '2026-08-01',
    headline: '雙主題色彩系統與工作台版面優化',
    items: [
      { kind: 'feat', area: '外觀主題', text: '導入暗色／暖色雙主題色彩系統並自動記住偏好' },
      { kind: 'improve', area: '工作台', text: '調整專案與待辦頁面版面層次' },
    ],
  },
  {
    version: 'v1.1 – v1.2',
    date: '2026-07-20',
    headline: '雙層自動備份、表格貼上與日曆天排程',
    items: [
      { kind: 'feat', area: '自動備份', text: '新增本機備份資料夾與每日快照雙層保護' },
      { kind: 'feat', area: '筆記表格', text: '知識庫與專案備忘支援插入表格及從 Excel 直接貼上' },
      { kind: 'improve', area: '排程計算', text: '範本改以日曆天數計算，並建立自動化測試保護' },
    ],
  },
  {
    version: 'v0.1 – v1.0',
    date: '2026-07-11',
    headline: '初代版本建置完成',
    items: [
      { kind: 'feat', area: '核心功能', text: '完成專案排程、範本引擎、跨專案待辦、行事曆、知識庫、全域搜尋 Ctrl+K 與 JSON 備份' },
    ],
  },
];

const RECENT_VISIBLE_COUNT = 6;

export default function Changelog() {
  const [filterKind, setFilterKind] = useState<'all' | ChangeKind>('all');
  const [showOlder, setShowOlder] = useState(false);

  const filteredEntries = CHANGELOG.map((entry) => ({
    ...entry,
    items: filterKind === 'all' ? entry.items : entry.items.filter((item) => item.kind === filterKind),
  })).filter((entry) => entry.items.length > 0);

  const visibleEntries =
    showOlder || filterKind !== 'all'
      ? filteredEntries
      : filteredEntries.slice(0, RECENT_VISIBLE_COUNT);
  const hiddenCount = filteredEntries.length - visibleEntries.length;

  return (
    <div className="max-w-3xl">
      <div className="mb-6 flex items-center justify-between gap-3 flex-wrap">
        <div>
          <h1 className="text-2xl font-semibold">版本記錄</h1>
          <p className="text-xs text-ink-faint mt-1">
            現行版本 <span className="font-mono text-accent font-semibold">{CHANGELOG[0].version}</span> · 精簡白話整理每次更新重點
          </p>
        </div>

        <div className="flex items-center gap-1 rounded-lg border border-edge bg-surface p-0.5 text-xs" role="group" aria-label="篩選更新類型">
          {(
            [
              ['all', '全部'],
              ['feat', '新功能'],
              ['improve', '優化'],
              ['fix', '修正'],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setFilterKind(id)}
              className={`rounded-md px-2.5 py-1 transition-colors ${
                filterKind === id
                  ? 'bg-panel text-ink font-medium shadow-xs'
                  : 'text-ink-muted hover:text-ink'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      <div className="relative">
        {/* 垂直時間線 */}
        <div className="absolute left-[4.35rem] top-2 bottom-2 w-px bg-edge/70" aria-hidden="true" />

        <div className="space-y-6">
          {visibleEntries.map((entry) => {
            const isLatest = entry.version === CHANGELOG[0].version;
            return (
              <div key={entry.version} className="flex gap-5">
                {/* 版本號 */}
                <div className="flex flex-col items-end w-14 shrink-0 pt-1">
                  <span
                    className={`text-xs font-mono font-bold whitespace-nowrap ${
                      isLatest ? 'text-accent' : 'text-ink-subtle'
                    }`}
                  >
                    {entry.version}
                  </span>
                  <span className="text-[10px] font-mono text-ink-faint mt-0.5 whitespace-nowrap">
                    {entry.date}
                  </span>
                </div>

                {/* 節點圓點 */}
                <div className="shrink-0 mt-2 relative z-10">
                  <div
                    className={`w-2.5 h-2.5 rounded-full border-2 ${
                      isLatest ? 'bg-accent border-accent ring-4 ring-accent/15' : 'bg-panel border-edge'
                    }`}
                  />
                </div>

                {/* 內容卡片 */}
                <div className="flex-1 min-w-0">
                  <div className="bg-panel/80 border border-edge rounded-xl overflow-hidden">
                    <div className="flex items-center justify-between gap-2 px-4 py-2.5 border-b border-edge/60 bg-surface/40">
                      <h2 className="text-sm font-semibold text-ink">{entry.headline}</h2>
                      {isLatest && (
                        <span className="rounded-full border border-accent/40 bg-accent/15 px-2 py-0.5 text-[10px] font-medium text-accent shrink-0">
                          目前版本
                        </span>
                      )}
                    </div>

                    <ul className="divide-y divide-edge/40 px-4 py-1.5">
                      {entry.items.map((item, i) => {
                        const meta = KIND_META[item.kind];
                        return (
                          <li key={i} className="flex items-start gap-2.5 py-2 text-xs leading-relaxed">
                            <span
                              className={`mt-0.5 inline-flex items-center gap-1 rounded border px-1.5 py-0.5 text-[10px] font-medium shrink-0 whitespace-nowrap ${meta.style}`}
                            >
                              {renderKindIcon(item.kind)}
                              {meta.label}
                            </span>
                            <div className="min-w-0 text-ink-subtle">
                              <span className="font-semibold text-ink mr-1.5">{item.area}</span>
                              <span>{item.text}</span>
                            </div>
                          </li>
                        );
                      })}
                    </ul>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {hiddenCount > 0 && (
        <div className="mt-6 pl-[5.5rem]">
          <button
            type="button"
            onClick={() => setShowOlder(true)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-edge bg-surface/70 px-3 py-1.5 text-xs text-ink-muted hover:text-ink transition-colors"
          >
            <ChevronRight size={13} aria-hidden="true" />
            顯示較早的 {hiddenCount} 個版本（v0.1 – v1.7）
          </button>
        </div>
      )}

      {showOlder && filterKind === 'all' && filteredEntries.length > RECENT_VISIBLE_COUNT && (
        <div className="mt-6 pl-[5.5rem]">
          <button
            type="button"
            onClick={() => setShowOlder(false)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-edge bg-surface/70 px-3 py-1.5 text-xs text-ink-muted hover:text-ink transition-colors"
          >
            <ChevronDown size={13} aria-hidden="true" />
            收合較早版本
          </button>
        </div>
      )}
    </div>
  );
}
