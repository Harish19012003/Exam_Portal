# Agent Rules & Guidelines

## 1. Universal Responsive Design (Mandatory for All Devices)

Whenever building, modifying, or styling any component, page, layout, modal, table, or form:
- **All Devices Supported**: Every UI element must adapt seamlessly across:
  - **Mobile**: 320px – 640px (smartphones)
  - **Tablet**: 641px – 1024px (iPads, tablets in portrait & landscape)
  - **Laptop & Desktop**: 1025px – 1440px
  - **Large Screens**: 1440px and above
- **No Overflow / Clipping**: Zero unwanted horizontal scrolling on the page body. Viewport boundaries must be strictly respected (`box-sizing: border-box`, `max-width: 100%`).
- **Flexible Layouts**:
  - Use modern CSS Grid with `repeat(auto-fit, minmax(...))` and Flexbox with `flex-wrap: wrap`.
  - Use fluid values (`clamp()`, `rem`, `%`) for fonts, padding, and spacing.
- **Mobile Touch Targets**: All interactive elements (buttons, toggles, icons, links, inputs) must maintain a minimum touch target of 44×44px on mobile devices.
- **Responsive Modals & Dialogs**:
  - Modals must be capped at `max-width: 92vw` and `max-height: 90vh`.
  - Content must scroll cleanly with `overflow-y: auto`.
- **Tables & Grids**:
  - Data tables must have responsive containers (`overflow-x: auto`) or adaptive card layouts so columns never clip or break layouts on small screens.
- **Media Queries Standards**:
  - Desktop-first or mobile-first with standard breakpoints:
    - `@media (max-width: 1024px)`: Tablet optimizations, collapsible sidebars.
    - `@media (max-width: 768px)`: Stacked forms, full-width buttons, compact padding.
    - `@media (max-width: 480px)`: Mobile single-column layouts, wrapped headers, touch-friendly UI.

---

## 2. Core Repository Constraints

- **MongoDB is the real database**: MongoDB via **MikroORM** is the source of truth for all persisted portal data (exams, users, settings, vendors, etc.). Do **not** treat IndexedDB, localStorage, or other browser storage as the primary database.
- **DB-agnostic layer**: Services use repositories / EntityManager only — never import the Mongo driver in domain code — so a later engine switch (e.g. Postgres) can be done via MikroORM driver/config.
- **IndexedDB / localStorage = drafts & cache only**: Use browser storage only for unsaved form drafts, optimistic UI, or offline cache. On Save / submit, write via the API and clear the draft.
- **React Query is mandatory for server data**: Every table, settings page and lookup must read API data through `@tanstack/react-query` (`useQuery` / `queryClient.fetchQuery`), with keys in `client/src/api/queryKeys.js`. Never fetch in a bare `useEffect` + `useState` — switching tabs or pages must reuse the cache (default `staleTime` 5 min) instead of calling the API again. After a mutation, update the cache with `setQueryData` or `invalidateQueries`; never leave stale data behind.
- **Do not run migrate/seed autonomously**: **NEVER** run `migrate.js` / `pnpm run db:migrate` / `db:seed` without asking the user.
- **Design Excellence**: Adhere to clean typography, dark/light theme support, smooth micro-interactions, and accessible contrast ratios.

---

## 3. File Size & Code Structure (Maintainability)

Keep modules small and single-purpose so changes stay safe:

- **Soft limits** (prefer splitting before growing further):
  - Page shells / orchestrators: **≤ ~900–1000 lines**
  - Hooks / services / pure helpers: **≤ ~400–600 lines**
  - Presentational components: **≤ ~300–500 lines**
  - CSS feature sheets: **≤ ~600–800 lines** (entry files may be short `@import` aggregators)
- **Preferred layout**:
  - `Page.jsx` = route wiring + composition only
  - `useXPage.js` / `useXOps.js` = state + mutations
  - `XPanel.jsx` / `XModal.jsx` = UI sections
  - `xHelpers.js` = pure functions (no React)
  - CSS: keep a stable entry import (e.g. `ExamsPage.css`) that `@import`s section sheets
- **When adding features**: prefer a new sibling file over appending to an already-large module.
- **Split PRs**: move code first without behavior changes; refactor logic in a follow-up if needed.
- **Public exports stay stable** when splitting (`export const ExamExplorePage`, `BulkFieldsModal`, `DynamicTable`, etc.) so callers do not churn.
