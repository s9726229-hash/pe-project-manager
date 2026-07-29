# Dark and Warm-Brown Theme Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a persistent one-click switch between the existing blue-black dark theme and a complete warm-brown dark theme without changing application data, information density, or workflows.

**Architecture:** A small theme module owns validation, DOM application, and local persistence. Theme colors are exposed as semantic CSS variables and Tailwind CDN color aliases, so React components depend on roles such as canvas, panel, edge, ink, accent, and info rather than a concrete slate palette. The sidebar toggle uses a focused `useTheme` hook; theme initialization runs before React mounts to avoid a color flash.

**Tech Stack:** React 18, TypeScript 5, Vite 5, Tailwind CSS CDN configuration, Vitest 3, Testing Library, jsdom, lucide-react.

## Global Constraints

- Supported theme values are exactly `dark` and `warm-brown`.
- The storage key is exactly `pe-pm:theme`.
- Missing, invalid, or unreadable stored values fall back to `dark`.
- Theme preference is display-only and must not enter project/task/template data or backup payloads.
- The warm-brown palette uses `#18120F`, `#211814`, `#2B201B`, `#352720`, `#4A382F`, `#F2E8DD`, `#B8A597`, `#806E62`, and `#D79A62`.
- Status meaning remains stable: overdue/danger is red, warning is yellow/amber, in-progress/info is blue, complete/success is green.
- Existing layout, fields, information density, and workflows do not change.
- Theme color transitions are approximately 150ms and disabled by `prefers-reduced-motion: reduce`.
- The toggle is keyboard accessible and appears in the sidebar above the changelog entry.
- Do not add system-theme following, a warm-white theme, a color editor, cloud sync, or new runtime dependencies.

---

## File Structure

**Create**

- `src/theme/theme.ts` — theme types, validation, DOM application, persistence, and pre-render initialization.
- `src/theme/theme.test.ts` — storage and DOM behavior tests.
- `src/theme/useTheme.ts` — React state wrapper around the theme module.
- `src/theme/useTheme.test.tsx` — hook behavior and storage-failure tests.
- `src/styles/theme.css` — dark and warm-brown semantic tokens, editor colors, and reduced-motion handling.
- `src/components/layout/ThemeToggle.tsx` — accessible sidebar control.
- `src/components/layout/ThemeToggle.test.tsx` — label, icon-state, and click behavior tests.

**Modify**

- `index.html` — remove the fixed `dark` class, expose semantic Tailwind colors, and remove hard-coded editor colors.
- `src/main.tsx` — initialize theme before mounting React and import global theme styles.
- `src/components/layout/Sidebar.tsx` — render `ThemeToggle` and migrate shell colors.
- `src/App.tsx` — migrate page shell colors.
- `src/views/*.tsx` — replace concrete slate colors with semantic theme roles.
- `src/components/**/*.tsx` — replace concrete slate colors with semantic theme roles.

The existing data hooks, services, types, backup format, and storage service remain unchanged.

---

### Task 1: Theme State, Validation, and Pre-Render Initialization

**Files:**

- Create: `src/theme/theme.ts`
- Create: `src/theme/theme.test.ts`
- Modify: `src/main.tsx`

**Interfaces:**

- Produces: `type Theme = 'dark' | 'warm-brown'`
- Produces: `THEME_STORAGE_KEY: 'pe-pm:theme'`
- Produces: `DEFAULT_THEME: 'dark'`
- Produces: `readStoredTheme(storage?: Pick<Storage, 'getItem'>): Theme`
- Produces: `getAppliedTheme(root?: HTMLElement): Theme`
- Produces: `applyTheme(theme: Theme, root?: HTMLElement): void`
- Produces: `persistTheme(theme: Theme, storage?: Pick<Storage, 'setItem'>): void`
- Produces: `initializeTheme(storage?: Pick<Storage, 'getItem'>, root?: HTMLElement): Theme`
- Consumes: browser `localStorage` and `document.documentElement`; both are replaceable in tests.

- [ ] **Step 1: Write failing theme-module tests**

Create `src/theme/theme.test.ts`:

```ts
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  DEFAULT_THEME,
  THEME_STORAGE_KEY,
  applyTheme,
  getAppliedTheme,
  initializeTheme,
  persistTheme,
  readStoredTheme,
} from './theme';

describe('theme', () => {
  beforeEach(() => {
    document.documentElement.removeAttribute('data-theme');
    localStorage.clear();
  });

  it('uses dark when no preference exists', () => {
    expect(readStoredTheme()).toBe(DEFAULT_THEME);
  });

  it('accepts the warm-brown preference', () => {
    localStorage.setItem(THEME_STORAGE_KEY, 'warm-brown');
    expect(readStoredTheme()).toBe('warm-brown');
  });

  it('rejects an unknown stored value', () => {
    localStorage.setItem(THEME_STORAGE_KEY, 'sepia');
    expect(readStoredTheme()).toBe('dark');
  });

  it('falls back when storage cannot be read', () => {
    const storage = { getItem: vi.fn(() => { throw new Error('blocked'); }) };
    expect(readStoredTheme(storage)).toBe('dark');
  });

  it('applies and reads the root data attribute', () => {
    applyTheme('warm-brown');
    expect(document.documentElement.dataset.theme).toBe('warm-brown');
    expect(getAppliedTheme()).toBe('warm-brown');
  });

  it('initializes the stored theme before React mounts', () => {
    localStorage.setItem(THEME_STORAGE_KEY, 'warm-brown');
    expect(initializeTheme()).toBe('warm-brown');
    expect(document.documentElement.dataset.theme).toBe('warm-brown');
  });

  it('does not throw when persistence is blocked', () => {
    const storage = { setItem: vi.fn(() => { throw new Error('blocked'); }) };
    expect(() => persistTheme('warm-brown', storage)).not.toThrow();
  });
});
```

- [ ] **Step 2: Run the focused test and confirm the expected failure**

Run:

```powershell
npm.cmd test -- src/theme/theme.test.ts
```

Expected: FAIL because `src/theme/theme.ts` does not exist.

- [ ] **Step 3: Implement the minimal theme module**

Create `src/theme/theme.ts`:

```ts
export type Theme = 'dark' | 'warm-brown';

export const THEME_STORAGE_KEY = 'pe-pm:theme';
export const DEFAULT_THEME: Theme = 'dark';

function isTheme(value: string | null | undefined): value is Theme {
  return value === 'dark' || value === 'warm-brown';
}

export function readStoredTheme(
  storage: Pick<Storage, 'getItem'> = window.localStorage,
): Theme {
  try {
    const value = storage.getItem(THEME_STORAGE_KEY);
    return isTheme(value) ? value : DEFAULT_THEME;
  } catch {
    return DEFAULT_THEME;
  }
}

export function getAppliedTheme(
  root: HTMLElement = document.documentElement,
): Theme {
  return isTheme(root.dataset.theme) ? root.dataset.theme : DEFAULT_THEME;
}

export function applyTheme(
  theme: Theme,
  root: HTMLElement = document.documentElement,
): void {
  root.dataset.theme = theme;
}

export function persistTheme(
  theme: Theme,
  storage: Pick<Storage, 'setItem'> = window.localStorage,
): void {
  try {
    storage.setItem(THEME_STORAGE_KEY, theme);
  } catch {
    // The visual change remains active for this session.
  }
}

export function initializeTheme(
  storage: Pick<Storage, 'getItem'> = window.localStorage,
  root: HTMLElement = document.documentElement,
): Theme {
  const theme = readStoredTheme(storage);
  applyTheme(theme, root);
  return theme;
}
```

Modify `src/main.tsx` so initialization occurs before `createRoot`:

```ts
import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import { initializeTheme } from './theme/theme';

initializeTheme();

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
```

- [ ] **Step 4: Run the focused tests and TypeScript build**

Run:

```powershell
npm.cmd test -- src/theme/theme.test.ts
npm.cmd run build
```

Expected: theme tests PASS and the production build completes.

- [ ] **Step 5: Commit the theme core**

```powershell
git add src/theme/theme.ts src/theme/theme.test.ts src/main.tsx
git commit -m "feat: add persistent theme state"
```

---

### Task 2: Semantic Tokens, React Hook, and Sidebar Toggle

**Files:**

- Create: `src/styles/theme.css`
- Create: `src/theme/useTheme.ts`
- Create: `src/theme/useTheme.test.tsx`
- Create: `src/components/layout/ThemeToggle.tsx`
- Create: `src/components/layout/ThemeToggle.test.tsx`
- Modify: `index.html`
- Modify: `src/main.tsx`
- Modify: `src/components/layout/Sidebar.tsx`
- Modify: `src/App.tsx`

**Interfaces:**

- Consumes: Task 1 `Theme`, `getAppliedTheme`, `applyTheme`, and `persistTheme`.
- Produces: `useTheme(): { theme: Theme; setTheme(theme: Theme): void; toggleTheme(): void }`
- Produces: `ThemeToggle(): JSX.Element`
- Produces Tailwind roles: `canvas`, `sidebar`, `panel`, `surface`, `raised`, `edge`, `ink`, `ink-subtle`, `ink-muted`, `ink-faint`, `accent`, and `info`.

- [ ] **Step 1: Write failing hook and toggle tests**

Create `src/theme/useTheme.test.tsx`:

```tsx
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it } from 'vitest';
import { THEME_STORAGE_KEY } from './theme';
import { useTheme } from './useTheme';

function Harness() {
  const { theme, toggleTheme } = useTheme();
  return <button onClick={toggleTheme}>{theme}</button>;
}

describe('useTheme', () => {
  beforeEach(() => {
    localStorage.clear();
    document.documentElement.dataset.theme = 'dark';
  });

  it('toggles the root theme and persists the preference', async () => {
    const user = userEvent.setup();
    render(<Harness />);

    await user.click(screen.getByRole('button', { name: 'dark' }));

    expect(screen.getByRole('button', { name: 'warm-brown' })).toBeTruthy();
    expect(document.documentElement.dataset.theme).toBe('warm-brown');
    expect(localStorage.getItem(THEME_STORAGE_KEY)).toBe('warm-brown');
  });
});
```

Create `src/components/layout/ThemeToggle.test.tsx`:

```tsx
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it } from 'vitest';
import ThemeToggle from './ThemeToggle';

describe('ThemeToggle', () => {
  beforeEach(() => {
    localStorage.clear();
    document.documentElement.dataset.theme = 'dark';
  });

  it('describes the destination theme and switches it', async () => {
    const user = userEvent.setup();
    render(<ThemeToggle />);

    const button = screen.getByRole('button', { name: '切換暖棕主題' });
    expect(screen.getByText('切換暖棕')).toBeTruthy();

    await user.click(button);

    expect(screen.getByRole('button', { name: '切換深夜主題' })).toBeTruthy();
    expect(screen.getByText('切換深夜')).toBeTruthy();
  });
});
```

- [ ] **Step 2: Run the focused tests and confirm the expected failures**

Run:

```powershell
npm.cmd test -- src/theme/useTheme.test.tsx src/components/layout/ThemeToggle.test.tsx
```

Expected: FAIL because the hook and component do not exist.

- [ ] **Step 3: Add semantic theme tokens and Tailwind aliases**

Create `src/styles/theme.css`:

```css
:root,
:root[data-theme='dark'] {
  color-scheme: dark;
  --theme-canvas: 2 6 23;
  --theme-sidebar: 15 23 42;
  --theme-panel: 15 23 42;
  --theme-surface: 30 41 59;
  --theme-raised: 51 65 85;
  --theme-edge: 30 41 59;
  --theme-ink: 241 245 249;
  --theme-ink-subtle: 203 213 225;
  --theme-ink-muted: 148 163 184;
  --theme-ink-faint: 71 85 105;
  --theme-accent: 56 189 248;
  --theme-info: 14 165 233;
}

:root[data-theme='warm-brown'] {
  color-scheme: dark;
  --theme-canvas: 24 18 15;
  --theme-sidebar: 33 24 20;
  --theme-panel: 43 32 27;
  --theme-surface: 53 39 32;
  --theme-raised: 66 48 39;
  --theme-edge: 74 56 47;
  --theme-ink: 242 232 221;
  --theme-ink-subtle: 221 207 194;
  --theme-ink-muted: 184 165 151;
  --theme-ink-faint: 128 110 98;
  --theme-accent: 215 154 98;
  --theme-info: 56 189 248;
}

:root[data-theme] * {
  transition-duration: 150ms;
  transition-property: background-color, border-color, color, fill, stroke;
  transition-timing-function: ease;
}

.rich-editor {
  color: rgb(var(--theme-ink-subtle));
}

.rich-editor:empty::before {
  color: rgb(var(--theme-ink-faint));
}

.rich-editor td,
.rich-editor th {
  color: rgb(var(--theme-ink-subtle));
}

.rich-editor th {
  background: rgb(var(--theme-ink-muted) / 0.08);
}

@media (prefers-reduced-motion: reduce) {
  :root[data-theme] * {
    transition-duration: 0ms;
  }
}
```

In `index.html`, remove `class="dark"` from `<html>`, set `data-theme="dark"`, remove hard-coded rich-editor colors, and extend `tailwind.config.theme.colors` with:

```js
const themeColor = (name) => `rgb(var(--theme-${name}) / <alpha-value>)`;

tailwind.config = {
  theme: {
    extend: {
      colors: {
        canvas: themeColor('canvas'),
        sidebar: themeColor('sidebar'),
        panel: themeColor('panel'),
        surface: themeColor('surface'),
        raised: themeColor('raised'),
        edge: themeColor('edge'),
        ink: {
          DEFAULT: themeColor('ink'),
          subtle: themeColor('ink-subtle'),
          muted: themeColor('ink-muted'),
          faint: themeColor('ink-faint'),
        },
        accent: themeColor('accent'),
        info: themeColor('info'),
      },
    },
  },
};
```

Keep the existing `primary` palette temporarily for unmigrated screens. Import the stylesheet near the top of `src/main.tsx`:

```ts
import './styles/theme.css';
```

- [ ] **Step 4: Implement the hook and accessible toggle**

Create `src/theme/useTheme.ts`:

```ts
import { useCallback, useState } from 'react';
import {
  type Theme,
  applyTheme,
  getAppliedTheme,
  persistTheme,
} from './theme';

export function useTheme() {
  const [theme, setThemeState] = useState<Theme>(() => getAppliedTheme());

  const setTheme = useCallback((nextTheme: Theme) => {
    applyTheme(nextTheme);
    persistTheme(nextTheme);
    setThemeState(nextTheme);
  }, []);

  const toggleTheme = useCallback(() => {
    setTheme(theme === 'dark' ? 'warm-brown' : 'dark');
  }, [setTheme, theme]);

  return { theme, setTheme, toggleTheme };
}
```

Create `src/components/layout/ThemeToggle.tsx`:

```tsx
import { Moon, SunMedium } from 'lucide-react';
import { useTheme } from '../../theme/useTheme';

export default function ThemeToggle() {
  const { theme, toggleTheme } = useTheme();
  const isDark = theme === 'dark';
  const Icon = isDark ? SunMedium : Moon;
  const label = isDark ? '切換暖棕' : '切換深夜';

  return (
    <button
      type="button"
      onClick={toggleTheme}
      aria-label={`${label}主題`}
      className="flex w-full items-center gap-3 rounded-lg px-3 py-2 text-sm text-ink-muted transition-colors hover:bg-surface hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
    >
      <Icon size={16} aria-hidden="true" />
      <span className="flex-1 text-left">{label}</span>
    </button>
  );
}
```

Render `<ThemeToggle />` in `Sidebar.tsx` immediately above the changelog block. Migrate the app shell:

```tsx
// App.tsx
<div className="flex min-h-screen bg-canvas text-ink">

// Sidebar.tsx
<aside className="flex min-h-screen w-56 shrink-0 flex-col border-r border-edge bg-sidebar p-4">
```

Replace the sidebar shell’s `slate` classes with `surface`, `raised`, `edge`, `ink`, `ink-subtle`, `ink-muted`, and `ink-faint`; use `accent` for active navigation.

- [ ] **Step 5: Run focused tests and visually verify the shell**

Run:

```powershell
npm.cmd test -- src/theme/theme.test.ts src/theme/useTheme.test.tsx src/components/layout/ThemeToggle.test.tsx
npm.cmd run build
npm.cmd run dev -- --port 3001
```

Verify in the browser:

- The initial dark shell matches the current blue-black appearance.
- The sidebar button changes the shell to warm brown immediately.
- Refresh preserves the selected theme.
- Keyboard focus is visible on the toggle.
- Browser console contains no errors.

- [ ] **Step 6: Commit the toggle and semantic theme foundation**

```powershell
git add index.html src/main.tsx src/App.tsx src/styles/theme.css src/theme/useTheme.ts src/theme/useTheme.test.tsx src/components/layout/Sidebar.tsx src/components/layout/ThemeToggle.tsx src/components/layout/ThemeToggle.test.tsx
git commit -m "feat: add warm brown theme toggle"
```

---

### Task 3: Migrate Dashboard and Task Workflows

**Files:**

- Modify: `src/views/Dashboard.tsx`
- Modify: `src/views/Tasks.tsx`
- Modify: `src/components/tasks/InProgressTaskList.tsx`
- Modify: `src/components/tasks/NewTaskForm.tsx`
- Modify: `src/components/tasks/TaskRow.tsx`
- Modify: `src/views/Dashboard.test.tsx`
- Modify only if selectors or labels change: `src/components/tasks/InProgressTaskList.test.tsx`
- Modify only if selectors or labels change: `src/components/tasks/NewTaskForm.test.tsx`
- Modify only if selectors or labels change: `src/components/tasks/TaskRow.test.tsx`

**Interfaces:**

- Consumes semantic colors defined in Task 2.
- Produces no new data or component interface.
- Preserves task tabs, overdue classification, project-prefixed task titles, due dates, completion actions, and task notes behavior.

- [ ] **Step 1: Add a static migration guard for this slice**

Before changing the components, record the concrete-color matches:

```powershell
rg -n "slate-|bg-primary|text-primary|border-primary" src/views/Dashboard.tsx src/views/Tasks.tsx src/components/tasks
```

Expected: the command lists the concrete theme classes that must be classified.

- [ ] **Step 2: Replace concrete colors by semantic role**

Use this context-sensitive mapping:

```text
Page/card background        bg-slate-950 / bg-slate-900 -> bg-canvas / bg-panel
Nested/input background     bg-slate-800                -> bg-surface
Hover/elevated background   bg-slate-700                -> bg-raised
Card/table border           border-slate-800/700         -> border-edge
Primary text                text-slate-100/200           -> text-ink
Secondary text              text-slate-300/400           -> text-ink-subtle / text-ink-muted
Weak metadata               text-slate-500/600/700       -> text-ink-faint
Interactive selection       primary-*                   -> accent
In-progress status          primary-* used as status    -> info
```

Example dashboard panel:

```tsx
<section className="rounded-xl border border-edge bg-panel">
  <header className="border-b border-edge px-4 py-3 text-ink">
    ...
  </header>
  <p className="text-sm text-ink-muted">...</p>
</section>
```

Do not change task filtering, ordering, status labels, date calculations, or displayed columns.

- [ ] **Step 3: Run slice tests and ensure no concrete slate classes remain**

Run:

```powershell
npm.cmd test -- src/views/Dashboard.test.tsx src/components/tasks/InProgressTaskList.test.tsx src/components/tasks/NewTaskForm.test.tsx src/components/tasks/TaskRow.test.tsx
rg -n "slate-" src/views/Dashboard.tsx src/views/Tasks.tsx src/components/tasks
```

Expected: tests PASS and the final `rg` returns no matches.

- [ ] **Step 4: Browser-check task meaning in both themes**

At `http://127.0.0.1:3001/`, verify:

- Dashboard tabs still show 延遲／待辦／進行中／尚未啟動.
- Overdue in-progress tasks remain visually red/overdue, not merely blue.
- Task titles retain `主項目 - 子任務`.
- Due date remains on the same compact row.
- Task edit fields, notes, dropdowns, hover, and focus states are readable in both themes.

- [ ] **Step 5: Commit the dashboard/task migration**

```powershell
git add src/views/Dashboard.tsx src/views/Tasks.tsx src/components/tasks
git commit -m "refactor: theme dashboard and task workflows"
```

---

### Task 4: Migrate Project and Template Workflows

**Files:**

- Modify: `src/views/Projects.tsx`
- Modify: `src/views/TemplateManager.tsx`
- Modify: `src/components/projects/GanttView.tsx`
- Modify: `src/components/projects/MilestoneRow.tsx`
- Modify: `src/components/projects/NewProjectModal.tsx`
- Modify: `src/components/projects/ProjectDetail.tsx`
- Modify: `src/components/projects/ProjectList.tsx`
- Modify: `src/components/projects/ProjectTaskList.tsx`
- Modify: `src/components/projects/ScheduleTab.tsx`
- Modify: `src/components/settings/StepEditor.tsx`
- Modify only if selectors or labels change: `src/components/projects/ProjectList.test.tsx`
- Modify only if selectors or labels change: `src/components/projects/ProjectTaskList.test.tsx`
- Modify only if selectors or labels change: `src/components/settings/StepEditor.test.tsx`

**Interfaces:**

- Consumes semantic colors defined in Task 2.
- Produces no new data or component interface.
- Preserves group collapse, all project columns, progress bars, current-stage text, parallel-group scheduling, duration inputs, and calendar-day calculations.

- [ ] **Step 1: Record concrete theme classes for this slice**

Run:

```powershell
rg -n "slate-|bg-primary|text-primary|border-primary" src/views/Projects.tsx src/views/TemplateManager.tsx src/components/projects src/components/settings/StepEditor.tsx
```

Expected: the command lists every concrete class to classify.

- [ ] **Step 2: Migrate project list and detail surfaces**

Apply the Task 3 mapping according to component role. Keep status colors semantic:

```tsx
// Interactive selection
className="bg-accent/15 text-accent"

// In-progress status
className="bg-info/15 text-info"

// Neutral project surface
className="border-edge bg-panel text-ink"
```

Do not remove or truncate project name, product line, product grade, notes, status, current stage, or progress. Preserve the large-project collapse control and existing compact table geometry.

- [ ] **Step 3: Migrate template, group, duration, and schedule surfaces**

Replace neutral slate colors in `TemplateManager`, `StepEditor`, `ScheduleTab`, milestone rows, and the Gantt view. Preserve:

- Same-group steps starting together.
- Longest duration gating the next group.
- Duration measured in calendar days including Saturday and Sunday.
- Existing group-order controls and duration input size.

Use `accent` only for actions and selection; continue using blue `info` for in-progress schedule/status meaning.

- [ ] **Step 4: Run project/template tests and the concrete-color guard**

Run:

```powershell
npm.cmd test -- src/components/projects/ProjectList.test.tsx src/components/projects/ProjectTaskList.test.tsx src/components/settings/StepEditor.test.tsx src/services/scheduling.test.ts
rg -n "slate-" src/views/Projects.tsx src/views/TemplateManager.tsx src/components/projects src/components/settings/StepEditor.tsx
```

Expected: tests PASS and the final `rg` returns no matches.

- [ ] **Step 5: Browser-check dense project and template layouts in both themes**

Verify:

- Project groups still expand and collapse.
- All project-list columns remain present and aligned.
- Progress percentages and bars remain readable.
- Modal overlays, inputs, dropdowns, and focus rings use the active theme.
- Template group identifiers and duration fields are obvious and editable.
- Parallel steps and downstream dates remain unchanged after switching theme.

- [ ] **Step 6: Commit the project/template migration**

```powershell
git add src/views/Projects.tsx src/views/TemplateManager.tsx src/components/projects src/components/settings/StepEditor.tsx
git commit -m "refactor: theme project and template workflows"
```

---

### Task 5: Migrate Remaining Screens and Complete Full-Site Verification

**Files:**

- Modify: `src/views/Calendar.tsx`
- Modify: `src/views/Changelog.tsx`
- Modify: `src/views/KnowledgeBase.tsx`
- Modify: `src/views/Settings.tsx`
- Modify: `src/components/cases/CaseDetail.tsx`
- Modify: `src/components/cases/CaseList.tsx`
- Modify: `src/components/cases/NewCaseModal.tsx`
- Modify: `src/components/common/RichTextEditor.tsx`
- Modify: `src/components/documents/DocumentsTab.tsx`
- Modify: `src/components/notes/NotesTab.tsx`
- Modify: `src/components/search/SearchModal.tsx`
- Modify: `src/styles/theme.css` only if visual verification identifies a token-level contrast issue.

**Interfaces:**

- Consumes semantic colors defined in Task 2.
- Produces no new business-data interface.
- Preserves calendar navigation, knowledge content, settings backup/import/export, cases, notes, documents, search, and rich-text behavior.

- [ ] **Step 1: Migrate all remaining neutral surfaces**

Use the same semantic mapping as Task 3. For modal overlays, keep the overlay neutral and theme the dialog:

```tsx
<div className="fixed inset-0 bg-black/60">
  <section className="border border-edge bg-panel text-ink">
    ...
  </section>
</div>
```

Use `text-ink-subtle`, `text-ink-muted`, and `text-ink-faint` according to information importance. Do not change labels, content, data operations, backup shape, or search behavior.

- [ ] **Step 2: Verify the rich editor uses theme variables**

Ensure `RichTextEditor.tsx` uses theme surface, edge, text, placeholder, and focus roles. Keep table and free-text behavior unchanged. Confirm `index.html` no longer contains hard-coded rich-editor color values:

```powershell
rg -n "#cbd5e1|#475569|rgba\\(148, 163, 184" index.html src
```

Expected: no matches.

- [ ] **Step 3: Run the complete automated suite and static theme audit**

Run:

```powershell
npm.cmd test
npm.cmd run build
rg -n "bg-slate-|text-slate-|border-slate-|ring-slate-|hover:bg-slate-|hover:text-slate-" src index.html
rg -n "class=\"dark\"|data-theme=\"warm-white\"|prefers-color-scheme" index.html src
```

Expected:

- All tests PASS.
- Production build completes.
- No neutral slate utility remains.
- No fixed `class="dark"`, warm-white theme, or system-theme detection exists.

- [ ] **Step 4: Verify theme persistence and backup isolation**

In the browser:

1. Switch to 暖棕 and refresh; it remains warm brown.
2. Export a backup from Settings.
3. Confirm the backup contains no `pe-pm:theme` or `warm-brown` field.
4. Switch to 深夜.
5. Import the backup; the theme stays 深夜.
6. In DevTools, set `localStorage['pe-pm:theme'] = 'invalid'` and refresh; the theme returns to 深夜/dark without an error.

- [ ] **Step 5: Complete cross-page visual QA**

Check both themes at desktop width and one narrow width:

```text
Dashboard: tabs, counts, overdue markers, dates, task titles
Projects: group collapse, every column, current stage, progress bar
Tasks: filters, inputs, notes, status dropdowns
Calendar: day cells, selected/hover states, linked project navigation
Templates: group order, parallel markers, duration inputs, controls
Knowledge/Documents/Notes: editor, tables, placeholders, empty states
Settings: backup/export/import controls and explanatory text
Search/Modals: overlay, dialog, focus, keyboard interaction
```

Acceptance criteria:

- No blue-black neutral surface remains in warm-brown mode.
- No warm-brown neutral surface remains after switching back to dark.
- Text, borders, inputs, and disabled states remain distinguishable.
- Red/amber/blue/green status meaning is unchanged.
- No field or workflow is removed.
- Browser console contains no errors.

- [ ] **Step 6: Commit the remaining migration**

```powershell
git add src/views/Calendar.tsx src/views/Changelog.tsx src/views/KnowledgeBase.tsx src/views/Settings.tsx src/components/cases src/components/common/RichTextEditor.tsx src/components/documents src/components/notes src/components/search src/styles/theme.css index.html
git commit -m "refactor: complete dual-theme coverage"
```

- [ ] **Step 7: Record the final verification checkpoint**

Run:

```powershell
git status --short
git log -5 --oneline
npm.cmd test
npm.cmd run build
```

Expected: only pre-existing unrelated untracked files remain; all theme commits are visible; tests and build pass. Do not push or deploy until the user has completed local verification and explicitly requests publication.
