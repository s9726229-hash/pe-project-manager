# 雙欄儀表板工作台 Implementation Plan

**Goal:** 依逾期、進行中、近期與專案風險重組儀表板，並在小螢幕改為單欄。

## Task 1: 建立工作台資料選取工具

- 在 `src/services/taskSelectors.ts` 補上逾期、近期與預覽清單的純函式。
- 先以 Vitest 覆蓋日期邊界、進行中排除與預覽上限。
- 驗證：focused test、全測試、build。

## Task 2: 重組 Dashboard

- 修改 `src/views/Dashboard.tsx`：桌面以兩欄顯示「立即處理」與「接下來」。
- 左欄完整呈現逾期與進行中；右欄呈現今天／本週與專案風險。
- 之後任務只呈現摘要與查看全部入口；手機版依序改為單欄。
- 驗證：元件測試、全測試、build、手動檢查 3001。
