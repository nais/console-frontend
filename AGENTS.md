# AGENTS.md - Console Frontend

Guidelines for AI agents working with this project.

---

## Local Development

```bash
pnpm install
cp .env.example .env
pnpm run dev
```

### Test Users

Set in `.env`:

| User                        | Description            |
| --------------------------- | ---------------------- |
| `dev.usersen@example.com`   | Regular user with team |
| `admin.usersen@example.com` | Administrator          |

### Schema Endpoint

Houdini fetches schema from `VITE_SCHEMA_ENDPOINT`. Configure in `.env`:

```bash
# Local API
VITE_SCHEMA_ENDPOINT="http://localhost:3000/graphql"

# API via nais proxy
VITE_SCHEMA_ENDPOINT="http://localhost:4242/graphql"
```

To connect through the Nais API proxy, run `nais api proxy` on the host machine.

---

### schema.graphql

This file is auto-generated from [nais/api](https://github.com/nais/api) and must not be manually edited. Do not suggest or apply changes to `schema.graphql`.

---

## Common Commands

| Task        | Command           |
| ----------- | ----------------- |
| Run locally | `pnpm run dev`    |
| Build       | `pnpm run build`  |
| Type check  | `pnpm run check`  |
| Lint        | `pnpm run lint`   |
| Format code | `pnpm run format` |
| Run tests   | `pnpm run test`   |

---

## MCP Tools

You have access to the Svelte MCP server with Svelte 5 and SvelteKit documentation.

### list-sections

Use this FIRST to find relevant documentation sections.

### get-documentation

Fetches full documentation for specific sections. Analyze `use_cases` from list-sections to find relevant sections.

### svelte-autofixer

Analyzes Svelte code and returns issues and suggestions. **ALWAYS use this before sending Svelte code to the user.** If `svelte-autofixer` reports issues, fix all reported errors before sending code to the user. For warnings, apply fixes unless they conflict with project patterns documented in this file, in which case note the conflict to the user.

### playground-link

Generates Svelte Playground link. Ask user first, and NEVER if code was written to files in the project.

---

## CSS Variables & Design Tokens

**CRITICAL**: Only use CSS variables defined in `src/styles/shadcn.css` and `src/styles/app.css`. Never invent CSS variable names.

### Available CSS Variable Categories:

#### Spacing (use these design tokens, not arbitrary values)

- Common tokens include: `--nais-space-1`, `--nais-space-2`, `--nais-space-4`, `--nais-space-6`, `--nais-space-8`, `--nais-space-12`, `--nais-space-16`, `--nais-space-20`, `--nais-space-24`, `--nais-space-32`, `--nais-space-40`, `--nais-space-64`
- This list is not exhaustive; follow existing spacing tokens in the codebase and rely on the ESLint checks to validate new usages and unused GraphQL files

#### Typography

- All typography uses `--sh-font-*` tokens defined in `src/styles/shadcn.css`; keep exact font sizes, weights, and line heights when replacing values.
- Font sizes: `--sh-font-size-sm` (0.9rem), `--sh-font-size-base` (1rem), `--sh-font-size-lg` (1.125rem), `--sh-font-size-xl` (1.375rem).
- Font weights: `--sh-font-weight-regular` (400), `--sh-font-weight-medium` (500), `--sh-font-weight-semibold` (600), `--sh-font-weight-bold` (700).
- Line heights: `--sh-font-line-height-compact`, `--sh-font-line-height-large`, `--sh-font-line-height-heading-xsmall`, `--sh-font-line-height-heading-medium`.
- **Font family**: Use `--sh-font-family-mono` for the shared monospace stack, or `monospace` directly when a generic monospace family is intended.

Primitive radii, borders, and overlay dimensions use the shared `--radius-*`, `--sh-border-width`, and `--sh-modal-*` / `--sh-menu-*` / `--sh-popover-*` tokens in `src/styles/shadcn.css`.

#### Colors - Text

- Common tokens: `--foreground`, `--muted-foreground`, `--info`
- Semantic colors: `--destructive`, `--success`, `--warning`, `--info`
- Use the existing semantic tokens directly; search the codebase for patterns

#### Colors - Borders

- `--border`, `--warning-border`

#### Colors - Neutrals (backgrounds)

- `--card`, `--background-subtle`, `--secondary`

#### Custom Project Variables

- `--spacing-layout` (defined in app.css, uses `--nais-space-40`)

### Rules for CSS Variables:

1. **Before using ANY CSS variable**, search the codebase first for existing usage patterns. For new tokens, verify they exist in `src/styles/shadcn.css` or `src/styles/app.css` and rely on the ESLint checks for validation
2. **Never invent** CSS variable names; use only tokens defined in `src/styles/shadcn.css` or `src/styles/app.css`.
3. **For font-family**: Use the defined `--sh-font-family-mono` token for the shared stack; `monospace` is also valid when the generic family is intended.
4. **For spacing**: Use the predefined spacing scale, not arbitrary values
5. **For text color**: Prefer `--foreground` as the default text color. Only use `--muted-foreground` when explicitly asked for subdued/secondary text
6. **Run validation**: The project's ESLint configuration includes project checks for missing CSS variables and unused GraphQL files
7. **When in doubt**: Search existing `.svelte` and `.css` files for similar patterns before creating new styles
8. **Lists are non-exhaustive**: The design system has more tokens than listed here; use the ESLint checks to confirm

---

## Svelte 5 Runes

This project uses **Svelte 5 with runes mode** (enforced via `forceRunesMode: true` in Houdini config).

### Required Patterns:

- Use `$state()` for reactive state (not `let` with reactivity)
- Use `$derived()` for computed values (not `$:`)
- Use `$props.id()` for component-instance IDs referenced by labels or ARIA attributes; it stays consistent across SSR and hydration. Preserve explicitly supplied IDs when a component supports them.
- Use `{const ...}` / `{let ...}` for local presentation variables in markup (Svelte 5.56+). Wrap reactive expressions in `$derived(...)` instead of assuming a plain declaration will update; `{@const ...}` is legacy.
- Use `$inspect()` and `$inspect.trace()` for development-only reactive diagnostics, not production logging.
- Writable `$derived` values can provide temporary optimistic overrides of computed data; use them only when the source of truth will eventually update.
- Use `getAbortSignal()` from `svelte` for cancellable async work within a running derived value or effect, not as a substitute for Houdini page queries and load functions.
- Prefer typed `createContext<T>()` from `svelte` when introducing shared context between components.
- Prefer `{@attach}` for behavior owned by a DOM element, including third-party setup and cleanup. Use nested `$effect()` blocks for reactive updates that should not recreate the integration.
- Treat `$effect()` as an escape hatch for other browser-side effects such as subscriptions, timers, or external I/O
- Prefer `$derived()`/`$derived.by()` for derived state and explicit event handlers for input-driven flows like debounced search
- Do not use `$effect()` to synchronize one piece of state with another unless there is no clearer alternative
- Use `$props()` for component props with TypeScript types

### Example:

```svelte
<script lang="ts">
	let count = $state(0);
	let doubled = $derived(count * 2);
	const uid = $props.id();

	$inspect(count);

	let { data }: { data: MyType } = $props();
</script>
```

---

## Rendering Error Boundaries

Use error boundaries around independently rendered, non-critical UI when a render failure should not hide useful surrounding content. Prefer `#lib/chart/ChartBoundary.svelte` for individual charts and visualizations, and `#lib/ui/SectionBoundary.svelte` for reusable non-chart panels. Use `<svelte:boundary>` directly when a custom fallback is needed. Keep the boundary as small as the independently recoverable section, and do not wrap every component.

Expected GraphQL and application errors must continue to use explicit error handling. Boundaries handle rendering and effect errors, not event-handler failures or later asynchronous work. Keep fallback messages user-safe and provide retry only when resetting the content is useful.

`vite.config.ts` enables SvelteKit's experimental `kit.experimental.handleRenderingErrors` and Svelte's `compilerOptions.experimental.async` so async rendering errors can reach boundaries during SSR. Rendering errors pass through SvelteKit's `handleError` hook; review both experimental settings when upgrading because async mode can affect rendering and effect ordering.

For an unexpected SSR render error, a boundary can render its fallback and preserve surrounding page content while SvelteKit still returns HTTP 500 and reports the error through `handleError`.

---

## GraphQL with Houdini

This project uses **Houdini** for GraphQL, not Apollo or other clients.

### Cache Policy

The default cache policy is `CacheAndNetwork` (set in `houdini.config.js`). Do not add `@cache(policy: CacheAndNetwork)` to queries — it is redundant. Only use an explicit `@cache` directive when you need a different policy (e.g., `NetworkOnly`).

### Patterns:

- **Separate .gql files**: For page/layout queries, use `.gql` files and `load_QueryName` functions
- **Inline queries**: Use `const myQuery = graphql(\`...\`)` for component-level queries/mutations
- Access store data/errors via the `$` prefix: `$myQuery.data`, `$myQuery.errors`
- Mutations pass variables directly: `await myMutation.mutate({ id, name })`
- Check for errors: `if ($myQuery.errors) { ... }`
- Use `$myQuery.fetching` for loading states
- **Never use `$effect()` to fetch queries** — use `.gql` files with `load_QueryName` in `+page.ts` instead. The `$effect` pattern causes missing data on first navigation and an unnecessary client-side re-fetch cycle. Pass the store to child components as a prop.
  - Exception: `$effect` is acceptable for component-level queries that are intentionally deferred — i.e., queries whose data is supplementary (not required for initial page render) and are triggered by user interaction or mounted after the primary load function completes.
  - For client-only polling intervals that periodically refresh already-loaded data, use `onMount` with a returned cleanup function — not `$effect`. The interval has no reactive dependencies and should not re-run.
- **Don't `.fetch()` after mutations** — use this decision tree:
  1. If the mutation response includes `id` for all affected nodes AND the query is not a paginated connection → skip re-fetch (Houdini's normalized cache updates automatically).
  2. If the mutation response lacks `id` → re-fetch.
  3. If the query uses a paginated connection that cannot be updated incrementally → re-fetch.

### Query Design Rules:

- **Never use `first: <high_number>`** (e.g., `first: 500`, `first: 9999`) to fetch all items in a paginated connection. This is a code smell that means the API is missing a proper resolver.
- If you need an overview of all items (e.g., all applications for a team), the backend in [nais/api](https://github.com/nais/api) should expose a dedicated field or resolver that returns the full list without requiring pagination hacks.
- Do not work around missing backend capabilities by over-fetching on the frontend. Instead, flag it as a missing API feature that needs a backend change.

### Non-Exhaustive Types (Houdini 2.0)

Houdini 2.0 adds a `{ __typename: "non-exhaustive; don't match this" }` catch-all variant to every interface/union result type. This variant has **no fields** — accessing `id`, `createdAt`, etc. on it causes type errors.

Use `exhaustive()` from `#lib/utils/houdini.js` to filter the non-exhaustive catch-all from arrays:

```typescript
import { exhaustive, type Exhaustive } from '#lib/utils/houdini.js';

// Filter out non-exhaustive variants before iterating
const realNodes = exhaustive(activityLog.nodes);

// Use the Exhaustive<T> type for type aliases
type LogNode = Exhaustive<(typeof activityLog.nodes)[number]>;
```

### Interfaces and Unions in Queries

Houdini does not support interface-level field selection on SSR — fields selected at the interface level are `undefined` on full page reload. Every concrete type must have its own inline fragment with all needed fields.

> **Note:** Houdini 2.0.10 (#1742) fixed this for client-side cache reads but SSR is still broken. Retest on the next Houdini release — if SSR works, the repeated fields can be removed.

```graphql
# Wrong — shared fields at interface level are undefined on SSR
userSyncLog {
  edges {
    node {
      id
      message
      ... on UserUpdatedEntry { oldName }
    }
  }
}

# Correct — every type gets its own fragment with all fields it needs
userSyncLog {
  edges {
    node {
      ... on UserCreatedEntry { id message userName }
      ... on UserUpdatedEntry { id message oldName }
      ... on UserDeletedEntry { id message userName }
    }
  }
}
```

If a concrete type has no type-specific fields but the component discriminates on its `__typename`, add a minimal inline fragment so Houdini includes it in the generated type union:

```graphql
... on DeploymentActivityLogEntry {
  __typename
}
```

**Don't select a field both at the interface level AND in a child fragment spread** — Houdini's masking assigns ownership to the child, making the field `undefined` at the parent level:

```graphql
# Wrong — id will be undefined in the parent due to masking conflict
edges { node { id ...MyFragment } }

# Correct — let the fragment own all its fields
edges { node { ...MyFragment } }
```

### Issue Interface Conventions

- **Shared `Issue` presenters may use unmasked query nodes intentionally** — for reusable UI like issue list rows and critical issue cards, it is acceptable to consume the top-level issue node shape from the parent query instead of calling `fragment()` in the child, when the query spreads a shared issue fragment with `@mask_disable`.
- **Keep the `Issue` selection in one shared fragment** — if you use the unmasked presenter pattern above, the fields must come from a single shared `.gql` fragment (for example `IssueFragment.gql`) so the display contract stays aligned with the GraphQL selection.
- **Centralize issue-shape narrowing in one helper** — if multiple presenters need the same resource-name or resource-kind derivation, keep that logic in one small helper module instead of repeating per-component checks or using `any` casts/raw object fallbacks.

### Fragment Types on Interfaces (Houdini 2.0)

When a `fragment()` is defined on an **interface** type, Houdini generates **type-keyed nullable properties** in TypeScript, but at runtime the data is **flat** — type-specific fields sit directly on `$data`, not nested under a type key. The type-keyed properties are always `null` at runtime. This is by design.

```typescript
// Generated TS type (IssueFragment$data)
{
  teamEnvironment: { ... };     // shared interface fields (always present)
  message: string;
  severity: string;
  DeprecatedIngressIssue: { application: { name: string }; ingresses: string[] } | null;
  OpenSearchIssue: { openSearch: { name: string } } | null;
  // ... one nullable property per concrete type
}

// Actual runtime shape — fields are flat, NOT nested under type keys
{
  __typename: "DeprecatedIngressIssue";
  teamEnvironment: { ... };
  message: "...";
  severity: "WARNING";
  application: { name: "my-app" };  // directly on object, not under DeprecatedIngressIssue
  ingresses: ["..."];
}
```

#### Rules for interface fragments:

1. **Cast to `Record<string, unknown>`** to access type-specific fields, since the TS types don't match runtime shape:

   ```typescript
   const d = $data as Record<string, unknown>;
   if ('workload' in d && d.workload) {
   	return (d.workload as { name: string }).name;
   }
   ```

2. **Use `__typename` for type discrimination** when the fragment selects it (which it should):

   ```typescript
   if ($data?.__typename === 'DeprecatedIngressIssue') { ... }
   ```

3. **Do NOT use type-keyed properties** — they are always `null` at runtime:

   ```typescript
   // Wrong — always null at runtime
   if ($data.DeprecatedIngressIssue) { ... }

   // Correct — cast and check flat fields
   if ('application' in d && d.application) { ... }
   ```

### Example (.gql file for routes):

```graphql
# src/routes/+page.gql
query MyPageData {
	items {
		id
		name
	}
}
```

```typescript
// src/routes/+page.ts
import { load_MyPageData } from '$houdini';

export async function load(event) {
	return {
		...(await load_MyPageData({ event }))
	};
}
```

### Example (inline for components):

```svelte
<script lang="ts">
	import { graphql } from '$houdini';
	import GraphErrors from '#lib/ui/GraphErrors.svelte';

	const myMutation = graphql(`
		mutation UpdateItem($id: ID!, $name: String!) {
			updateItem(input: { id: $id, name: $name }) {
				item {
					id
					name
				}
			}
		}
	`);

	async function update() {
		await myMutation.mutate({ id: '123', name: 'New Name' });
		if ($myMutation.errors) {
			return; // Display errors with GraphErrors component
		}
		// Success - continue with next steps
	}
</script>

<GraphErrors errors={$myMutation.errors} />
```

---

## Component Library

Use `#lib/shadcn/ui/index.js` components, not custom implementations:

- `Button`, `Modal`, `Alert`, `Table`, `Heading`, `Badge`, `NavTabs`, etc.
- Icons: Import from `#lib/icons/index.js` (backed by `@lucide/svelte`)
- Always check existing components before creating new ones

Shared primitives are implemented in `packages/ui` and re-exported by the Console
barrel: `Alert`, `Button`, `ErrorMessage`, `Heading`, `HelpText`, `Label`, `Modal`,
`ReadMore`, `Select`, `Skeleton`, `Table` and its parts, `Tag`, `TextField`, `Theme`
and `Tooltip`. Keep these implementations free of Console import aliases and
global utility CSS. Test shared changes with the isolated package consumer and
`pnpm run test:browser ui-package`; include a minor Changeset for additive API.

Use `Popover` and `RemovableChip` from `#lib/shadcn/ui/index.js` for settings panels and removable filters. `Popover` uses a trigger snippet and handles focus, Escape, and outside-click dismissal through Bits UI.

---

## Design Guidelines

This project layers project-level design conventions on top of our `shadcn-svelte` design system in `src/lib/shadcn/ui/` and `src/styles/shadcn.css`. Always prefer design system components and tokens first; the `--surface-*` variables are project extensions that compose them.

### Layout Utility Classes

Global utility classes defined in `src/styles/app.css` for common page patterns. **Use these instead of writing per-component layout CSS:**

- `.layout-two-column` — two-column grid (`1fr 300px`) with `--spacing-layout` gap. Collapses to single column at `≤1024px` (narrow desktop) and `≤767px` (mobile).
- `.layout-sidebar` — grid with `--nais-space-24` gap, `align-content: start`. Use for the sidebar column inside `.layout-two-column`.
- `.table-scroll` — horizontal scroll wrapper for wide tables. Wrap the `<Table>` with this instead of per-component overflow CSS.
- `.detail-actions` — right-aligned flex row for action buttons above content (e.g., edit/delete buttons).
- `.loading-centered` — centered flex container (300px height) for loading spinners.
- `.settings-list` — grid-based `<dl>` for key-value pairs (`18ch` label column + `1fr` value column). Collapses to stacked layout on mobile. Bold `dt` with `--muted-foreground` color.
- `.sidebar-toggle` — hidden by default, shown as `inline-flex` at `≤1024px`. Has `margin-left: auto` to stay right-aligned. Includes a chevron indicator via `::after`.

### CollapsibleSidebar Pattern

All list pages use `CollapsibleSidebar` (`#lib/ui/CollapsibleSidebar.svelte`) to handle filter visibility across breakpoints:

- **Wide desktop (>1024px):** Filters display in the right sidebar column (`.desktop-only`).
- **Narrow desktop / tablet (≤1024px):** Sidebar collapses. A "Filters" toggle button appears in the Collection header. Clicking it opens a right-side drawer overlay (uses `Modal`).
- **Mobile (≤767px):** Same drawer behavior.

#### Usage in list pages:

```svelte
<script lang="ts">
	import CollapsibleSidebar from '#lib/ui/CollapsibleSidebar.svelte';
	import { FunnelIcon } from '#lib/icons/index.js';

	let filtersOpen = $state(false);
</script>

<div class="layout-two-column">
	<div>
		<Collection title="Items" count={items.length}>
			{#snippet actions()}
				<!-- Other action buttons (Create, Add, etc.) go FIRST -->
				<button
					type="button"
					class="sidebar-toggle"
					aria-expanded={filtersOpen}
					onclick={() => (filtersOpen = !filtersOpen)}
				>
					<FunnelIcon aria-hidden="true" style="font-size: 1rem" />
					Filters
				</button>
			{/snippet}
			<!-- list items -->
		</Collection>
	</div>
	<CollapsibleSidebar bind:open={filtersOpen}>
		<SurfaceCard title="Filters">
			<!-- filter components -->
		</SurfaceCard>
		{#snippet extras()}
			<!-- Optional: TeamActivityCard or other sidebar content -->
		{/snippet}
	</CollapsibleSidebar>
</div>
```

#### Rules:

1. **Filters button is always last** in the `{#snippet actions()}` — keeps it consistently on the far right
2. **`extras` snippet** is for content that shows in the sidebar on wide screens but below the list on narrow — never inside the drawer (e.g., TeamActivityCard)
3. **Do not use `<div class="layout-sidebar">`** for filter sidebars on list pages — use `CollapsibleSidebar` instead
4. **Container queries**: The `Collection` component's `.content` div has `container-type: inline-size`. Use `@container (max-width: 500px)` in list item components for reflow

### Surface System

Global CSS custom properties and utility classes defined in `src/styles/app.css`:

- `--surface-accent-color` — brand accent (uses `--info`), with dark mode override
- `--surface-icon-size` / `--surface-icon-glyph-size` — icon container and glyph sizing (default `2.25rem` / `1.5rem`)
- `--surface-elevated-background` / `--surface-elevated-shadow` — gradient background and layered shadow for elevated cards
- `--surface-icon-background` / `--surface-icon-shadow` — gradient fill and inset shadow for icon containers

Global utility classes:

- `.surface-icon` — rounded icon container with gradient background and shadow. Override `--surface-icon-size` locally for compact contexts (e.g., `2rem` in sidebar cards).
- `.surface-icon-timeline` — adds `position: relative; z-index: 1` so timeline connector lines render behind the icon.
- `.surface-interactive` — hoverable card/link surface with subtle border, lift-on-hover transform, and accent tint.

### SurfaceCard Component

Use `SurfaceCard` (`#lib/ui/SurfaceCard.svelte`) for **sidebar cards only**:

- Props: `title` (uppercase eyebrow label), `headerAside` (snippet), `bordered`
- Applies `--surface-elevated-background` and `--surface-elevated-shadow`
- Use for sidebar widgets, sidebar info panels, and dashboard overview panels
- **Never use in main content pane** — use `<section aria-labelledby>` + `<Heading>` instead

### Main Content Sections

For content in the main column (left side of `.layout-two-column`):

```svelte
<section aria-labelledby="my-section-heading">
	<Heading as="h2" size="small" id="my-section-heading">Section Title</Heading>
	<!-- section content -->
</section>
```

- Use `<section aria-labelledby>` for WCAG landmark navigation
- Use `<Heading>` with appropriate level (`h2` for top-level sections, `h3` for subsections)
- Separate sections with flex gap (`.main-column` with `gap: var(--nais-space-32)`)

### Tab Navigation Pattern

Use `NavTabs` from `#lib/shadcn/ui/index.js` for route-based sub-navigation:

- Define tabs as a `$derived` array of `{ value, label, href }` where `value` is the SvelteKit route ID
- Match active tab via `page.route.id`
- Give each navigation landmark an `ariaLabel`
- Hide the tab bar when the current route doesn't match any tab (`visibleTabs` pattern)
- See `src/routes/team/[team]/[env]/app/[app]/+layout.svelte` for reference

Use `Tabs`, `TabList`, `Tab`, and `TabPanel` for switching content within a page. Each tab and panel must share the same `value` so their generated IDs and ARIA relationships match.

### Timeline / Activity Log Pattern

For vertical timelines with icon nodes:

- Use `.surface-icon.surface-icon-timeline` for each icon node
- Timeline connector: `::before` pseudo-element on `.activity-item:not(:last-child)` — a 2px vertical line using `--border`
- Hide the connector on the last child and on mobile (`@media (max-width: 767px)`)
- Override `--surface-icon-size` to `2rem` in compact card contexts
- Map GraphQL `__typename` to icon components via a shared `Record<string, Component>` (see `src/lib/domain/activity/activity-log-icons.ts`)

### Dynamic Component Dispatch

When rendering type-specific content from GraphQL unions:

- Create a lookup function that maps `__typename` → Svelte component
- All variant components share a common props interface (e.g., `{ data: FragmentType }`)
- Provide a `DefaultText` fallback for unknown or new types
- See `src/lib/domain/activity/activityTextComponents.ts` for reference

### Key Rules

1. **Components first**: Use `#lib/shadcn/ui/index.js` components (`Button`, `NavTabs`, `Tabs`, `Alert`, `Tooltip`, `Table`, etc.) before building custom HTML
2. **Tokens first**: Use `--nais-space-*`, `--nais-radius-*`, and semantic tokens (`--foreground`, `--muted-foreground`, `--border`, `--card`, etc.) for spacing, colors, borders, and radii — never hardcode raw values
3. **Utility classes first**: Use the layout utility classes (`.layout-two-column`, `.table-scroll`, etc.) before writing custom layout CSS
4. **Surface variables compose tokens**: The `--surface-*` variables are project-level abstractions built from semantic tokens — do not bypass them with raw color values
5. **Icons**: Import from `#lib/icons/index.js` — never use inline SVGs
6. **Dark mode**: The surface system handles dark mode via CSS selectors on the root element; do not add separate dark-mode overrides for surface properties
7. **No hardcoded values**: Use `gap: var(--nais-space-8)` not `gap: 0.5rem`; use `border-radius: var(--nais-radius-8)` not `border-radius: 8px`; use `color: var(--foreground)` not `color: #333`

---

### CSS Architecture

Styles are organized with `@layer` ordering in `src/styles/app.css`:

```
@layer theme, base, components, utilities;
```

- `src/styles/app.css` — global variables, utility classes, surface system
- `src/styles/layerchart.css` — maps LayerChart `--color-*` variables to semantic tokens. **Must include a `.dark, .dark-theme` block** re-declaring the same mappings because semantic tokens resolve to different values inside dark-scoped elements.
- `src/styles/colors.css` — chart/visualization color palette (raw hex is acceptable here for data visualization)

#### LayerChart Dark Mode

The `layerchart.css` file has both a `:root` and a `.dark, .dark-theme` block with identical-looking declarations. **Do not remove the dark block** — CSS custom properties are scope-dependent. `var(--card)` resolves to white at `:root` but to dark navy inside `.dark`, because the design system redefines tokens at that scope level.

---

## Responsive UI / Mobile

### Breakpoints

| Breakpoint | Target                  | Behavior                                                             |
| ---------- | ----------------------- | -------------------------------------------------------------------- |
| `>1024px`  | Wide desktop            | Two-column layout, sidebar visible                                   |
| `≤1024px`  | Narrow desktop / tablet | Single column, sidebar hidden, filter drawer via toggle button       |
| `≤767px`   | Mobile                  | Single column, compact spacing, container query reflow on list items |

### Guidelines

- New pages and substantial page changes must work on narrow mobile widths, not just desktop layouts.
- Use existing responsive patterns in the codebase before inventing route-specific mobile solutions.
- List pages must use `CollapsibleSidebar` for their filter sidebar (see Design Guidelines above).
- List item components should use `@container (max-width: 500px)` for reflow, not only `@media` queries — this responds to the actual list width, not viewport width.
- For wide data tables, prefer a horizontal scroll wrapper around the desktop table before introducing a separate mobile card view.
- Keep pagination outside horizontal scroll containers.
- Avoid blanket `white-space: nowrap` and large fixed `min-width` rules across entire tables; let value-heavy columns wrap and keep only the columns that need it non-wrapping.
- If tabs overflow on narrow screens, make the tab row horizontally scrollable and keep labels on a single line.

---

## Accessibility & WCAG Compliance

This project targets **WCAG 2.0 AA compliance** as a minimum standard.

All UI changes and accessibility work must meet this level:

- **Semantic HTML**: Use proper heading hierarchy (h1-h6 in logical order), semantic elements (`<button>`, `<a>`, `<nav>`, `<main>`, etc.), and avoid div soup
- **Heading structure**:
  - The page **h1** (job/app name) is provided by the layout/PageHeader component — do not duplicate it in page content
  - Page content starts with **h2** peer headings for main sections (e.g., "Job runs", "Configuration", "Deployments")
  - Subsections within those use **h3, h4** as appropriate (e.g., "Schedule" and "Next run" under Configuration)
- **Color contrast**: Ensure 4.5:1 contrast ratio for text and 3:1 for UI components (AA standard)
- **Focus indicators**: All interactive elements must have visible focus states; don't remove or hide native focus outlines without replacing them
- **Keyboard navigation**: All functionality must be accessible via keyboard; don't trap focus
- **ARIA labels**: Use `aria-label`, `aria-labelledby`, `aria-describedby` when semantic HTML isn't sufficient; especially for icon-only buttons
- **Empty states**: Use consistent patterns (see Collection component with ListItem for list empty states). For resource tables, render empty-state text outside the table when the total count is zero.
- **Form fields**: Always associate labels with inputs; use semantic form elements
- **Icons**: Provide text alternatives; use `aria-label` for icon-only buttons
- **Link text**: Avoid "click here"; use descriptive link text that makes sense out of context

---

## Code Quality

### Test Guidelines

- Add a test only if you can name the regression it catches and its consequence. Prefer observable behavior: returned data, errors, accessible interactions, or persisted state. Do not lock down incidental markup, CSS classes, exact token values, or fixture details unless they are part of the regression.
- Put each assertion at the lowest reliable layer: Vitest for logic, server handlers, SSR output, and simulated DOM interactions; Playwright for real browser behavior such as layout, focus, native controls, and reloads. Test at both layers only when they catch different failures.
- Prefer a few representative inputs, relevant boundaries, and distinct failure paths over permutations. For example, test a menu's viewport fit at the narrowest supported width and at a breakpoint only if its layout changes there. Keep both themes for contrast or theme-specific behavior, not for theme-independent geometry.
- Do not repeat checks already enforced by types, lint, or Houdini generation. For GraphQL, test what generation cannot establish, such as a concrete fragment's SSR data, pagination behavior, or a cache update.
- Before adding tests, look for an existing test to extend or replace. When moving a regression to a more suitable layer, remove overlapping coverage in the same change.

### Before committing and pushing:

Run these checks in order (mirrors the CI pipeline in `.github/workflows/pr.yaml`):

1. `pnpm exec svelte-kit sync` — sync SvelteKit generated files
2. `pnpm run check` — Houdini generation + svelte-check (type check, `--fail-on-warnings`)
3. `pnpm run lint` — Prettier + ESLint
4. `pnpm run test -- --run` — run all tests
5. `helm lint --strict ./charts` — Helm chart validation (requires helm CLI)

All of these must pass before committing. If prettier reports issues, fix them with `pnpm run format` and include the formatting in the same commit.

CI runs `pnpm run test:browser` in a separate `Browser tests` job using the official Playwright container, with browsers and system dependencies preinstalled. Keep its image version in `.github/workflows/pr.yaml` aligned with `@playwright/test` in `package.json`. The required `Lint and check` job succeeds only when both the validation and browser jobs pass.

### File Naming:

- Components: PascalCase (e.g., `MyComponent.svelte`)
- Routes: Lowercase with brackets for params (e.g., `[team]/+page.svelte`)
- Utilities: camelCase (e.g., `formatters.ts`)
- Tests: `*.test.ts`

---

## PR Review Comments

When asked to address Copilot (or other) review comments on a PR:

1. Fetch the review comments and implement the fixes
2. Commit and push the changes — **do this before replying or resolving**
3. Reply to **each** review comment thread individually with a short summary of what was done (or why no change was needed)
4. Resolve each review thread after replying

Do not post a single top-level PR comment summarizing all fixes — reply directly on each thread instead.

---

## Security & Elevation

This project has **elevation patterns** for accessing sensitive resources (e.g., secrets):

- Check `viewerCanElevate` before showing elevation UI
- Use elevation modals with justification
- Handle expiration timers with `$effect()` (timers are browser-side effects, consistent with the runes guidance above)
- Always validate RBAC even if elevation metadata is stale

---

## Learnings

### Authentication and navigation

- Require authentication in `src/hooks.server.ts` before resolving every matched route except the explicit public route IDs `/login`, `/isAlive`, and `/isReady`. Route groups organize layouts, not access control: a new `/reports` route outside `(console)` must still require authentication. Leave unmatched routes to SvelteKit's 404 handling without a session lookup.
- Preserve the root server load's destination-URL dependency (`event.depends(event.url.href)`). Without it, SvelteKit can reuse server data and start universal GraphQL loads during client navigation without reaching the authentication hook; a layout-only authentication check is not sufficient.
- Keep authentication failures distinct from upstream failures: page/data requests redirect to login, protected APIs and form submissions return 401, and authentication-service failures return 503. Keep protected responses non-cacheable and backend authorization authoritative; do not introduce shared session caching to avoid the viewer lookup.

### Houdini SSR isolation

- Preserve the server-only deduplication override in `src/client.ts`: Houdini's process-wide in-flight registry can cancel identical paginated queries across unrelated SSR requests. Clone observer artifacts rather than mutating generated artifacts, leave browser deduplication unchanged, and keep authentication-store mutations browser-only.
- Before removing this override or changing the authentication/loading boundary, run `pnpm run test:browser --project=authentication` and the client deduplication tests. Verify concurrent users remain isolated and rejected navigation/preloading performs no protected GraphQL operations; mocked hook tests alone do not establish SvelteKit behavior.
