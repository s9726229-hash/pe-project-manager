// 資料模型定義，對應 REQUIREMENTS.md 的規格。
// 階段 0 先建立型別骨架，實際的 CRUD／儲存邏輯留到階段 1（範本系統）之後陸續實作。

export type ProjectStatus = '進行中' | '暫停' | '取消' | '已完成';

// 大專案：純粹分組用的輕量實體，不套範本、不記錄自己的日期。
// 小專案（Project）可以選填掛在某個 Program 底下，也可以完全不掛（單獨專案）。
// 用名稱識別就夠用，不需要另外的代號欄位。
export interface Program {
  id: string;
  name: string;
}

export interface Project {
  id: string;
  name: string;
  productLine: string;
  grade: string; // 產品等級，例如商規/工規/DC，自由文字不限定選項
  startDate: string;
  appliedTemplateId: string;
  status: ProjectStatus;
  owner: string;
  notes: string;
  milestones: Milestone[];
  programId?: string;
  // 專案總表併入的規格資料，key 對應 SpecFieldDef.id；清單型別存字串陣列，其餘存字串。
  specValues?: Record<string, string | string[]>;
}

// 專案總表分頁（Excel 工作表模式）：每個分頁各自管理一套規格欄位，上方共用同一批專案。
export interface SpecSheet {
  id: string;
  name: string;
}

// 規格欄位是使用者自訂的（比照範本管理），精簡為兩種：
// - 文字：通用單／多行純文字（料號、封裝、備註等）
// - 驗證狀態：支援下拉／按鈕選取狀態燈（待測 / Ongoing / PASS / FAIL / N/A）並可附掛單號或備註
export type SpecFieldType = '文字' | '驗證狀態';

export interface SpecFieldDef {
  id: string;
  label: string;
  type: SpecFieldType;
  order: number;
  group?: string;
  sheetId?: string;
}

export interface ChecklistItem {
  id: string;
  label: string;
  done: boolean;
}

export interface Milestone {
  id: string;
  name: string;
  groupOrder: number;
  // plannedStartDate/plannedDate 只有葉節點（沒有 subMilestones）才有意義，
  // 由日曆天數排程演算法計算出來；plannedDate 是這個項目的目標完成日。
  plannedStartDate?: string;
  plannedDate?: string;
  // 手動改結束時間時，會反推存成這個葉節點的工期，讓整條時程可以重新往下順推。
  durationDays?: number;
  actualDate?: string;
  owner?: string;
  status?: '待辦' | '進行中' | '已完成' | '不適用';
  checklistItems?: ChecklistItem[];
  subMilestones?: Milestone[];
}

export type TaskStatus = '待辦' | '進行中' | '已完成';
export type TaskHorizon = 'short' | 'long';
export type TaskWaitingOn = 'me' | 'other';

export interface TaskPostponeEntry {
  oldDate: string;
  newDate: string;
  reason?: string;
}

export interface Task {
  id: string;
  projectId: string;
  title: string;
  notes?: string;
  /** @deprecated 歷史欄位（保留相容舊備份，介面已停用） */
  followUpDate?: string;
  blocker?: string;
  dueDate?: string;
  status?: TaskStatus;
  urgent?: boolean;
  horizon?: TaskHorizon;
  waitingOn?: TaskWaitingOn;
  source?: string;
  recordedDate?: string;
  externalRef?: string;
  postponeHistory?: TaskPostponeEntry[];
  completedAt?: string;
  subTasks?: Task[];
}

export interface Note {
  id: string;
  projectId: string;
  content: string;
  createdAt: string;
  updatedAt: string;
}

export interface TemplateCategory {
  id: string;
  name: string;
}

export interface TemplateStep {
  id: string;
  name: string;
  groupOrder: number;
  durationDays?: number;
  checklistItems?: string[];
  subSteps?: TemplateStep[];
}

export interface Template {
  id: string;
  categoryId: string;
  name: string;
  isDefault?: boolean;
  steps: TemplateStep[];
}

export interface KnowledgeCategory {
  id: string;
  name: string;
}

export interface KnowledgeNote {
  id: string;
  categoryId: string;
  title?: string;
  content: string;
  pinned?: boolean;
  createdAt: string;
  updatedAt: string;
}

export type SampleAllocationKind =
  | 'PCBA QUAL'
  | 'Reliability'
  | 'Thermal shock'
  | '安規'
  | 'FAE'
  | '借出'
  | '轉帳他人'
  | '報廢'
  | '其他'
  // 舊版相容
  | 'PCBA Qual'
  | '環測'
  | '送PCBA Qual'
  | '入庫'
  | '送環測'
  | '送產工'
  | '送FAE'
  | '其他送測'
  | '耗損報廢';

export type SampleVerificationStatus = '待測' | 'Ongoing' | 'PASS' | 'FAIL' | 'N/A';

export interface SampleAllocation {
  id: string;
  kind: SampleAllocationKind;
  qty: number;
  recipient: string;
  date: string;
  dueReturnDate?: string;
  returnedAt?: string;
  ticketNo?: string;
  testItem?: string;
  verificationStatus?: SampleVerificationStatus;
  specFieldId?: string;
  note?: string;
}

export interface SampleLot {
  id: string;
  projectId?: string;
  pcbNo: string;
  bomPartNo: string;
  requisitionNo: string;
  capacity: string;
  vendor: string;
  totalQty: number;
  onAccount: boolean;
  note: string;
  allocations: SampleAllocation[];
  createdAt: string;
  updatedAt: string;
}
