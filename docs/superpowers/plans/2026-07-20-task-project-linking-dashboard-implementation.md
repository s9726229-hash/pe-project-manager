# 任務專案關聯與進行中工作 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 讓任務可掛到進行中的專案、保留長篇目前進度／備註，並在儀表板與專案詳情可追蹤進行中工作。

**Architecture:** 保留現有 `Task.projectId` 與 `Task.notes` 作為唯一持久化欄位；新增純函式集中處理任務篩選與專案名稱。擴充既有的任務表單和列元件，而不建立第二套編輯流程；將共用的 `tasksApi` 傳入專案詳情。

**Tech Stack:** React 18、TypeScript 5、Vite 5、localStorage、Vitest。

## Global Constraints

- 日常雜項繼續使用 `default-misc-project`。
- 不遷移或改寫既有 localStorage 任務資料。
- `Task.notes` 保持選填的長文字，只在展開任務時顯示。
- 新任務選單只提供狀態為 `進行中` 的專案。
- 不破壞既有狀態、日期、急件、循環與子任務行為。

---

### Task 1: 加入可測試的任務選取工具

**Files:**
- Modify: `package.json`
- Create: `vitest.config.ts`
- Create: `src/services/taskSelectors.ts`
- Create: `src/services/taskSelectors.test.ts`

**Interfaces:**
- Consumes: `Task`、`Project` 與既有 `flattenTaskLeaves`、`getEffectiveStatus`。
- Produces: `getInProgressTaskLeaves(tasks)`、`sortTasksByDueDate(tasks)`、`getTaskProjectName(task, projects)`。

- [ ] **Step 1: 寫失敗測試**

```ts
expect(getInProgressTaskLeaves([
  { id: 'doing', projectId: 'alpha', title: 'Doing', status: '進行中' },
  { id: 'todo', projectId: 'alpha', title: 'Todo', status: '待辦' },
]).map((task) => task.id)).toEqual(['doing']);

expect(sortTasksByDueDate([
  { id: 'none', projectId: 'alpha', title: 'None' },
  { id: 'late', projectId: 'alpha', title: 'Late', dueDate: '2026-07-25' },
  { id: 'early', projectId: 'alpha', title: 'Early', dueDate: '2026-07-21' },
]).map((task) => task.id)).toEqual(['early', 'late', 'none']);

expect(getTaskProjectName(
  { id: 'lost', projectId: 'deleted', title: 'Lost' },
  []
)).toBe('未歸屬專案');
```

- [ ] **Step 2: 確認測試失敗**

新增 `"test": "vitest run"` 與 `vitest` 開發相依後執行：

```bash
npm install
npm run test -- src/services/taskSelectors.test.ts
```

Expected: FAIL，因 `taskSelectors` 尚不存在。

- [ ] **Step 3: 實作最小選取工具**

```ts
export function getInProgressTaskLeaves(tasks: Task[]): Task[] {
  return flattenTaskLeaves(tasks).filter((task) => getEffectiveStatus(task) === '進行中');
}

export function sortTasksByDueDate(tasks: Task[]): Task[] {
  return [...tasks].sort((a, b) =>
    (a.dueDate ?? '9999-99-99').localeCompare(b.dueDate ?? '9999-99-99')
  );
}

export function getTaskProjectName(task: Task, projects: Project[]): string {
  return projects.find((project) => project.id === task.projectId)?.name ?? '未歸屬專案';
}
```

- [ ] **Step 4: 驗證**

```bash
npm run test -- src/services/taskSelectors.test.ts
npm run build
```

Expected: 三個 selector 測試和正式建置均 PASS。

- [ ] **Step 5: 提交**

```bash
git add package.json package-lock.json vitest.config.ts src/services/taskSelectors.ts src/services/taskSelectors.test.ts
git commit -m "test: add task selector coverage"
```

### Task 2: 讓新增待辦可指定專案，並明確標示進度欄

**Files:**
- Modify: `src/components/tasks/NewTaskForm.tsx`
- Modify: `src/components/tasks/TaskRow.tsx`
- Modify: `src/views/Tasks.tsx`
- Test: `src/components/tasks/NewTaskForm.test.tsx`

**Interfaces:**
- Consumes: `projects: Project[]` 與既有 `onCreate`。
- Produces: 帶入所選 `projectId` 的新增任務；將既有 `Task.notes` 在介面標示為 `目前進度／備註`。

- [ ] **Step 1: 寫失敗互動測試**

```tsx
render(<NewTaskForm projects={[misc, alpha]} onCreate={onCreate} />);
await userEvent.selectOptions(screen.getByLabelText('所屬專案'), 'alpha');
await userEvent.type(screen.getByPlaceholderText('新增待辦…'), '確認 DFM 回覆');
await userEvent.click(screen.getByRole('button', { name: '新增' }));
expect(onCreate).toHaveBeenCalledWith(
  expect.objectContaining({ projectId: 'alpha', title: '確認 DFM 回覆' })
);
```

- [ ] **Step 2: 確認測試失敗**

```bash
npm run test -- src/components/tasks/NewTaskForm.test.tsx
```

Expected: FAIL，因表單沒有 `projects` prop 或 `所屬專案` 控制項。

- [ ] **Step 3: 擴充既有表單和列元件**

```tsx
const [projectId, setProjectId] = useState(DEFAULT_PROJECT_ID);

<select aria-label="所屬專案" value={projectId} onChange={(event) => setProjectId(event.target.value)}>
  <option value={DEFAULT_PROJECT_ID}>日常行政／雜項</option>
  {projects
    .filter((project) => project.id !== DEFAULT_PROJECT_ID && project.status === '進行中')
    .map((project) => <option key={project.id} value={project.id}>{project.name}</option>)}
</select>
```

`Tasks.tsx` 將 `projectsApi.projects` 傳入 `NewTaskForm`。任務列既有的備註按鈕、文字區標籤和 placeholder 改為 `目前進度／備註` 與 `記錄目前情況、阻塞點或下一步…`。

- [ ] **Step 4: 驗證**

```bash
npm run test -- src/components/tasks/NewTaskForm.test.tsx
npm run build
```

Expected: PASS。

- [ ] **Step 5: 提交**

```bash
git add src/components/tasks/NewTaskForm.tsx src/components/tasks/TaskRow.tsx src/views/Tasks.tsx src/components/tasks/NewTaskForm.test.tsx
git commit -m "feat: assign new tasks to active projects"
```

### Task 3: 在儀表板建立進行中工作區塊

**Files:**
- Create: `src/components/tasks/InProgressTaskList.tsx`
- Modify: `src/views/Dashboard.tsx`
- Test: `src/components/tasks/InProgressTaskList.test.tsx`

**Interfaces:**
- Consumes: `tasks: Task[]`、`projects: Project[]`、`onComplete(id)`。
- Produces: 只顯示進行中葉任務的列表，包含專案名稱、到期日、急件標記及完成控制項。

- [ ] **Step 1: 寫失敗列表測試**

```tsx
render(<InProgressTaskList
  tasks={[{ id: 'doing', projectId: 'alpha', title: '確認 TDR', status: '進行中', dueDate: '2026-07-21', urgent: true }]}
  projects={[alpha]}
  onComplete={onComplete}
/>);
expect(screen.getByText('確認 TDR')).toBeInTheDocument();
expect(screen.getByText('Alpha')).toBeInTheDocument();
await userEvent.click(screen.getByRole('button', { name: '完成 確認 TDR' }));
expect(onComplete).toHaveBeenCalledWith('doing');
```

- [ ] **Step 2: 確認測試失敗**

```bash
npm run test -- src/components/tasks/InProgressTaskList.test.tsx
```

Expected: FAIL，因 `InProgressTaskList` 尚不存在。

- [ ] **Step 3: 實作元件與儀表板接線**

```tsx
const inProgressTasks = sortTasksByDueDate(getInProgressTaskLeaves(tasks));

<InProgressTaskList
  tasks={inProgressTasks}
  projects={projects}
  onComplete={(id) => setStatus(id, '已完成')}
/>
```

新增 `進行中任務` KPI，數字為 `inProgressTasks.length`。保持既有到期日分組與快速新增預設雜項的行為。

- [ ] **Step 4: 驗證**

```bash
npm run test -- src/components/tasks/InProgressTaskList.test.tsx
npm run build
```

Expected: PASS。

- [ ] **Step 5: 提交**

```bash
git add src/views/Dashboard.tsx src/components/tasks/InProgressTaskList.tsx src/components/tasks/InProgressTaskList.test.tsx
git commit -m "feat: show in-progress work on dashboard"
```

### Task 4: 在專案詳情顯示關聯任務

**Files:**
- Modify: `src/App.tsx`
- Modify: `src/views/Projects.tsx`
- Modify: `src/components/projects/ProjectDetail.tsx`
- Create: `src/components/projects/ProjectTaskList.tsx`
- Test: `src/components/projects/ProjectTaskList.test.tsx`

**Interfaces:**
- Consumes: 共用 `tasksApi`、目前 `Project`、既有 `TaskRow`。
- Produces: 只顯示 `projectId === project.id` 的 `關聯任務` 區塊，並可用原本控制項編輯。

- [ ] **Step 1: 寫失敗篩選測試**

```tsx
render(<ProjectTaskList projectId="alpha" tasks={[
  { id: 'alpha-task', projectId: 'alpha', title: 'Alpha 任務', status: '進行中' },
  { id: 'beta-task', projectId: 'beta', title: 'Beta 任務', status: '進行中' },
]} />);
expect(screen.getByText('Alpha 任務')).toBeInTheDocument();
expect(screen.queryByText('Beta 任務')).not.toBeInTheDocument();
```

- [ ] **Step 2: 確認測試失敗**

```bash
npm run test -- src/components/projects/ProjectTaskList.test.tsx
```

Expected: FAIL，因 `ProjectTaskList` 尚不存在。

- [ ] **Step 3: 建立關聯任務區塊並傳遞 task API**

```tsx
const projectTasks = sortTasksByDueDate(
  flattenTaskLeaves(tasks).filter((task) => task.projectId === project.id)
);

<ProjectTaskList projectId={project.id} tasks={tasks} />
```

從 `App.tsx` 將 `tasksApi` 傳至 `Projects.tsx` 和 `ProjectDetail.tsx`。關聯任務的編輯沿用 `TaskRow`，使狀態、日期、急件與目前進度／備註都寫回同一份 localStorage 資料。

- [ ] **Step 4: 完整驗證**

```bash
npm run test
npm run build
```

Expected: PASS。

在 `http://127.0.0.1:3000` 手動建立一筆雜項、一筆專案任務；填寫長篇目前進度，將專案任務設為 `進行中`；確認其只出現在儀表板的進行中區塊與相符專案詳情。重新整理後，確認欄位與歸屬仍存在。

- [ ] **Step 5: 提交**

```bash
git add src/App.tsx src/views/Projects.tsx src/components/projects/ProjectDetail.tsx src/components/projects/ProjectTaskList.tsx src/components/projects/ProjectTaskList.test.tsx
git commit -m "feat: show linked tasks in project details"
```

## Plan self-review

- Spec coverage: Tasks 2–4 分別實作專案選擇、長篇進度說明、儀表板可見性／KPI 與專案詳情關聯。
- 資料相容：未增加持久化欄位，因此既有匯入資料不必遷移。
- 排序一致：所有新列表皆使用同一個日期排序工具，未排日期置後。
- 範圍明確排除標籤、等待狀態、提醒與資料匯出格式變更。

