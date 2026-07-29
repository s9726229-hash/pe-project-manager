# Warm-Light Theme Revision Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the dark warm-brown secondary theme with a bright cream-and-ivory warm-light theme while preserving one-click switching, legacy preferences, dense layouts, and status readability.

**Architecture:** The existing semantic neutral color system remains intact; only the second theme tokens and formal theme name change. The theme reader maps the legacy `warm-brown` storage value to `warm-light`, while the toggle persists only the new value. Status colors become semantic Tailwind aliases backed by per-theme CSS variables so danger, warning, info, and success remain readable on both dark and light surfaces.

**Tech Stack:** React 18, TypeScript 5, Vite 5, Tailwind CSS CDN configuration, Vitest 3, Testing Library, jsdom, lucide-react.

## Global Constraints

- Final supported theme values are exactly `dark` and `warm-light`.
- The storage key remains exactly `pe-pm:theme`.
- Stored `warm-brown` must read as `warm-light`; it is a legacy input, not a formal output.
- Missing, invalid, or unreadable stored values fall back to `dark`.
- Warm-light tokens are exactly `#F4F0E6`, `#FFFDF8`, `#FFFCF7`, `#F7F1E7`, `#EFE6D8`, `#E4D8C7`, `#2D251E`, `#6B5F52`, `#9A8B77`, and `#C9513A`.
- Warm-light uses `color-scheme: light`.
- Warm-light status colors are danger `#B9382A`, warning `#9A650D`, info `#2F6F7A`, and success `#2F6B50`.
- Dark theme appearance remains close to the current blue-black theme.
- Theme preference remains display-only and must not enter backup or business data.
- Existing layout, fields, information density, labels, task logic, schedule logic, and workflows do not change.
- The sidebar toggle copy is exactly `切換暖色` in dark mode and `切換深夜` in warm-light mode.
- Do not add a third theme, system-theme following, custom palette editing, new runtime dependencies, pushing, merging, or deployment.

---

## File Structure

**Modify for theme-name migration**

- `src/theme/theme.ts` — formal theme type and legacy stored-value conversion.
- `src/theme/theme.test.ts` — `warm-light` behavior and `warm-brown` migration.
- `src/theme/useTheme.ts` — toggle destination.
- `src/theme/useTheme.test.tsx` — persisted new theme value.
- `src/components/layout/ThemeToggle.tsx` — warm-light copy.
- `src/components/layout/ThemeToggle.test.tsx` — accessible destination labels.

**Modify for palette and status semantics**

- `src/styles/theme.css` — warm-light neutral tokens and per-theme status tokens.
- `index.html` — semantic `danger`, `warning`, and `success` Tailwind aliases.
- `src/views/Calendar.tsx`
- `src/views/Dashboard.tsx`
- `src/views/KnowledgeBase.tsx`
- `src/views/Settings.tsx`
- `src/views/Tasks.tsx`
- `src/views/TemplateManager.tsx`
- `src/components/cases/CaseDetail.tsx`
- `src/components/cases/CaseList.tsx`
- `src/components/documents/DocumentsTab.tsx`
- `src/components/projects/GanttView.tsx`
- `src/components/projects/MilestoneRow.tsx`
- `src/components/projects/ProjectDetail.tsx`
- `src/components/projects/ProjectList.tsx`
- `src/components/settings/StepEditor.tsx`
- `src/components/tasks/InProgressTaskList.tsx`
- `src/components/tasks/NewTaskForm.tsx`
- `src/components/tasks/TaskRow.tsx`

No data hook, service, type, scheduling, backup, or storage-service schema changes are required.

---

### Task 1: Migrate the Formal Theme Name and Toggle

**Files:**

- Modify: `src/theme/theme.test.ts`
- Modify: `src/theme/theme.ts`
- Modify: `src/theme/useTheme.test.tsx`
- Modify: `src/theme/useTheme.ts`
- Modify: `src/components/layout/ThemeToggle.test.tsx`
- Modify: `src/components/layout/ThemeToggle.tsx`

**Interfaces:**

- Produces: `type Theme = 'dark' | 'warm-light'`
- Preserves: `THEME_STORAGE_KEY = 'pe-pm:theme'`
- Changes: `readStoredTheme()` accepts legacy string `warm-brown` and returns `warm-light`.
- Changes: `toggleTheme()` toggles between `dark` and `warm-light`.
- Preserves: `applyTheme`, `getAppliedTheme`, `persistTheme`, and `initializeTheme` signatures.

- [ ] **Step 1: Change the tests first**

Update `src/theme/theme.test.ts` so the formal theme and legacy migration are explicit:

```ts
it('accepts the warm-light preference', () => {
  localStorage.setItem(THEME_STORAGE_KEY, 'warm-light');
  expect(readStoredTheme()).toBe('warm-light');
});

it('migrates the legacy warm-brown preference', () => {
  localStorage.setItem(THEME_STORAGE_KEY, 'warm-brown');
  expect(readStoredTheme()).toBe('warm-light');
});

it('applies and reads the warm-light root attribute', () => {
  applyTheme('warm-light');
  expect(document.documentElement.dataset.theme).toBe('warm-light');
  expect(getAppliedTheme()).toBe('warm-light');
});

it('initializes the stored warm-light theme before React mounts', () => {
  localStorage.setItem(THEME_STORAGE_KEY, 'warm-light');
  expect(initializeTheme()).toBe('warm-light');
  expect(document.documentElement.dataset.theme).toBe('warm-light');
});

it('does not throw when warm-light persistence is blocked', () => {
  const storage = {
    setItem: vi.fn(() => {
      throw new Error('blocked');
    }),
  };
  expect(() => persistTheme('warm-light', storage)).not.toThrow();
});
```

Update `src/theme/useTheme.test.tsx` expectations:

```tsx
expect(screen.getByRole('button', { name: 'warm-light' })).toBeTruthy();
expect(document.documentElement.dataset.theme).toBe('warm-light');
expect(localStorage.getItem(THEME_STORAGE_KEY)).toBe('warm-light');
```

Update `src/components/layout/ThemeToggle.test.tsx`:

```tsx
const button = screen.getByRole('button', { name: '切換暖色主題' });
expect(screen.getByText('切換暖色')).toBeTruthy();

await user.click(button);

expect(screen.getByRole('button', { name: '切換深夜主題' })).toBeTruthy();
```

- [ ] **Step 2: Run focused tests and confirm the expected failures**

Run:

```powershell
npm.cmd test -- src/theme/theme.test.ts src/theme/useTheme.test.tsx src/components/layout/ThemeToggle.test.tsx
```

Expected: FAIL because production code still returns and persists `warm-brown`, and the toggle still says `切換暖棕`.

- [ ] **Step 3: Implement the formal theme migration**

Update `src/theme/theme.ts`:

```ts
export type Theme = 'dark' | 'warm-light';

export const THEME_STORAGE_KEY = 'pe-pm:theme';
export const DEFAULT_THEME: Theme = 'dark';

function isTheme(value: string | null | undefined): value is Theme {
  return value === 'dark' || value === 'warm-light';
}

export function readStoredTheme(
  storage: Pick<Storage, 'getItem'> = window.localStorage,
): Theme {
  try {
    const value = storage.getItem(THEME_STORAGE_KEY);
    if (value === 'warm-brown') return 'warm-light';
    return isTheme(value) ? value : DEFAULT_THEME;
  } catch {
    return DEFAULT_THEME;
  }
}
```

Keep the existing implementations of `getAppliedTheme`, `applyTheme`, `persistTheme`, and `initializeTheme`, which now consume the revised `Theme` type.

Update `src/theme/useTheme.ts`:

```ts
const toggleTheme = useCallback(() => {
  setTheme(theme === 'dark' ? 'warm-light' : 'dark');
}, [setTheme, theme]);
```

Update `src/components/layout/ThemeToggle.tsx`:

```tsx
const isDark = theme === 'dark';
const Icon = isDark ? SunMedium : Moon;
const label = isDark ? '切換暖色' : '切換深夜';
```

- [ ] **Step 4: Run focused tests and build**

Run:

```powershell
npm.cmd test -- src/theme/theme.test.ts src/theme/useTheme.test.tsx src/components/layout/ThemeToggle.test.tsx
npm.cmd run build
```

Expected: all focused tests PASS and the production build completes.

- [ ] **Step 5: Commit the theme-name migration**

```powershell
git add src/theme/theme.ts src/theme/theme.test.ts src/theme/useTheme.ts src/theme/useTheme.test.tsx src/components/layout/ThemeToggle.tsx src/components/layout/ThemeToggle.test.tsx
git commit -m "feat: migrate warm theme to light mode"
```

---

### Task 2: Apply the Warm-Light Palette and Semantic Status Colors

**Files:**

- Modify: `src/styles/theme.css`
- Modify: `index.html`
- Modify: every view and component listed under “Modify for palette and status semantics”.

**Interfaces:**

- Consumes: Task 1 `Theme = 'dark' | 'warm-light'`.
- Produces CSS variables: `--theme-danger`, `--theme-warning`, `--theme-info`, and `--theme-success`.
- Produces Tailwind roles: `danger`, `warning`, `info`, and `success`.
- Preserves all React props, event handlers, storage structures, and business behavior.

- [ ] **Step 1: Record a failing static status-color audit**

Run:

```powershell
rg -n "warm-brown|red-|amber-|emerald-|sky-" src index.html
```

Expected: matches include the old CSS selector and concrete status utilities in 17 UI files. This is the red-state evidence for the semantic migration.

- [ ] **Step 2: Replace warm-brown tokens with warm-light tokens**

Update `src/styles/theme.css`:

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
  --theme-danger: 248 113 113;
  --theme-warning: 251 191 36;
  --theme-info: 56 189 248;
  --theme-success: 52 211 153;
}

:root[data-theme='warm-light'] {
  color-scheme: light;
  --theme-canvas: 244 240 230;
  --theme-sidebar: 255 253 248;
  --theme-panel: 255 252 247;
  --theme-surface: 247 241 231;
  --theme-raised: 239 230 216;
  --theme-edge: 228 216 199;
  --theme-ink: 45 37 30;
  --theme-ink-subtle: 107 95 82;
  --theme-ink-muted: 126 113 96;
  --theme-ink-faint: 154 139 119;
  --theme-accent: 201 81 58;
  --theme-danger: 185 56 42;
  --theme-warning: 154 101 13;
  --theme-info: 47 111 122;
  --theme-success: 47 107 80;
}
```

Keep the existing 150ms transition and reduced-motion rules unchanged.

- [ ] **Step 3: Expose semantic status colors through Tailwind**

In `index.html`, extend the existing semantic color configuration:

```js
danger: themeColor('danger'),
warning: themeColor('warning'),
info: themeColor('info'),
success: themeColor('success')
```

Keep `accent`, neutral roles, and the temporary legacy `primary` configuration unchanged unless a separate audit proves it is unused.

- [ ] **Step 4: Migrate concrete status utilities by meaning**

Across the 17 listed UI files, use the following exact semantic mapping:

```text
text-red-300/400/500/600       -> text-danger or text-danger/80
bg-red-400/500/600 with alpha  -> bg-danger with the same alpha
border-red-400/500/600 alpha   -> border-danger with the same alpha
hover:text-red-*               -> hover:text-danger/80
hover:border-red-*             -> hover:border-danger

text-amber-300/400/500         -> text-warning or text-warning/80
bg-amber-400/500 with alpha    -> bg-warning with the same alpha
border-amber-400/500 alpha     -> border-warning with the same alpha

text-emerald-300/400/500       -> text-success or text-success/80
bg-emerald-400/500 with alpha  -> bg-success with the same alpha
border-emerald-400/500 alpha   -> border-success with the same alpha
hover:border-emerald-*         -> hover:border-success

text-sky-400                   -> text-info
```

Examples:

```tsx
// Overdue/urgent
<span className="text-danger">延遲</span>
<div className="border border-danger/20 bg-danger/5" />

// Warning
<span className="text-warning">本週</span>

// Complete
<span className="bg-success/10 text-success">已完成</span>

// Informational/in progress
<span className="bg-info/15 text-info">進行中</span>
```

Do not replace fixed parallel-group marker colors such as `#10b981`, `#3b82f6`, `#f59e0b`, and `#f43f5e`; they distinguish different groups rather than task status.

- [ ] **Step 5: Run slice tests and the semantic audit**

Run:

```powershell
npm.cmd test -- src/views/Dashboard.test.tsx src/components/tasks/InProgressTaskList.test.tsx src/components/tasks/NewTaskForm.test.tsx src/components/tasks/TaskRow.test.tsx src/components/projects/ProjectList.test.tsx src/components/projects/ProjectTaskList.test.tsx src/components/settings/StepEditor.test.tsx src/services/scheduling.test.ts
rg -n "data-theme='warm-brown'|red-|amber-|emerald-|sky-" src index.html
```

Expected:

- All targeted behavior tests PASS.
- The audit returns no concrete status utility matches.
- The only remaining `warm-brown` occurrence in production source is the explicit legacy input check in `src/theme/theme.ts`.

- [ ] **Step 6: Run the production build**

Run:

```powershell
npm.cmd run build
```

Expected: TypeScript and Vite build complete successfully.

- [ ] **Step 7: Commit the palette and status migration**

```powershell
git add index.html src/styles/theme.css src/views src/components
git commit -m "refactor: apply warm light semantic palette"
```

---

### Task 3: Complete Full-Site Verification

**Files:**

- Verify only; no business-data file changes are expected.
- Modify `src/styles/theme.css` only if visual review identifies a token-level contrast issue.

**Interfaces:**

- Consumes the final theme and semantic status interfaces from Tasks 1 and 2.
- Produces a verified local branch for user review.

- [ ] **Step 1: Run the complete automated suite**

Run:

```powershell
npm.cmd test
npm.cmd run build
```

Expected: all tests PASS and the production build completes.

- [ ] **Step 2: Run final source and backup audits**

Run:

```powershell
rg -n "data-theme='warm-brown'|data-theme=\"warm-brown\"|red-|amber-|emerald-|sky-" src index.html
rg -n "pe-pm:theme|warm-light|warm-brown" src/services/backup.ts src/services/storage.ts src/types.ts
rg -n "warm-brown" src
```

Expected:

- No warm-brown CSS selector or concrete status utility remains.
- Backup, storage service, and business types contain no theme preference.
- `src/theme/theme.ts` contains exactly one `warm-brown` legacy-input migration check; tests and design documents may also mention it.

- [ ] **Step 3: Verify theme behavior locally**

At `http://127.0.0.1:3001/`:

1. Set `localStorage['pe-pm:theme'] = 'warm-brown'` and reload; the page opens in warm-light.
2. Click the sidebar control; it says `切換深夜` while warm-light is active.
3. Switch to dark; the button changes to `切換暖色`.
4. Switch back to warm-light and refresh; the preference remains warm-light.
5. Export a backup and confirm it contains no theme field.

- [ ] **Step 4: Complete visual acceptance in both themes**

Check desktop width and one narrow width:

```text
Dashboard: cream workspace, ivory panels, overdue/info/warning counts
Projects: all columns, group collapse, current stage, progress bars
Tasks: filters, urgent markers, notes, inputs, dates, status dropdowns
Calendar: today ring, task/info chips, warning milestones, completed entries
Templates: group labels, duration inputs, parallel markers
Knowledge/Notes/Documents: editor, table picker, placeholders
Settings/Search/Modals: panels, overlays, inputs, focus states
```

Acceptance criteria:

- Warm-light has no large dark-brown surfaces.
- Main text and faint metadata remain readable.
- Native date/select controls render in light mode.
- Danger, warning, info, and success are distinct on warm-light and dark.
- Returning to dark restores the current blue-black appearance.
- No field, action, or workflow is removed.
- Browser console has no errors.

- [ ] **Step 5: Record the final checkpoint**

Run:

```powershell
git status --short
git log -6 --oneline
npm.cmd test
npm.cmd run build
```

Expected: only the pre-existing unrelated untracked documents remain; the two revision commits are visible; tests and build pass. Do not merge, push, or deploy until the user finishes local visual verification and explicitly chooses an integration action.
