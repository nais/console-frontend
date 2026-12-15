# Console repository instructions

Console is a SvelteKit application using Houdini and the Nais API. Start with the affected route in [src/routes](src/routes),
its shared feature code in [src/lib/domain](src/lib/domain), and the nearest tests. See [README.md](README.md) for local setup and commands.

- Follow nearby patterns. Preserve existing user changes and avoid unrelated refactors or speculative abstractions.
- Use local fixtures or an authorized development API. Keep credentials, tenant data, and repository code out of unapproved services.

## Svelte and route state

- Use Svelte 5 runes (`$state`, `$derived`, `$props`) and callback props. Use `$props.id()` for hydration-stable label and ARIA IDs;
  preserve caller-supplied IDs.
- Compute values with `$derived` and handle input in event handlers. Reserve `$effect` for browser side effects, not state synchronization.
  Keep editable drafts separate from applied URL/query state, and prevent stale async results from replacing newer state.
- Keep server-only logic and private data on the server. Use [ChartBoundary](src/lib/chart/ChartBoundary.svelte) or
  [SectionBoundary](src/lib/ui/SectionBoundary.svelte) to isolate optional rendering, not to handle expected operation errors.

## GraphQL and Houdini

- Use Houdini for GraphQL. Put primary route queries in `.gql` files and call generated `load_*` functions from `+page.ts` or `+layout.ts`.
  Reuse loaded data on hydration. Use client queries for deliberately deferred or interaction-driven data, not primary loads in `$effect`.
- Keep queries bounded with cursor pagination or a dedicated API resolver, not an oversized `first` to fetch everything.
- [Nais API](https://github.com/nais/api) owns [schema.graphql](schema.graphql); do not hand-edit it or generated artifacts.
  `houdini generate` uses the checked-in schema. Pull intentionally from an authorized API and review the diff.
  Leave `VITE_SCHEMA_ENDPOINT` empty for routine dev/build: [Houdini](houdini.config.js) can pull and overwrite the schema at startup even with `interval: 0`.
- For polymorphic SSR data, select all needed fields in each concrete inline fragment. Select `__typename` explicitly
  when discriminating, even for variants with no other selected fields. Do not duplicate fields above a masked spread.
- Generated interface fragment types can have type-keyed properties even though runtime fields are flat; discriminate with `__typename`.
  Use generated types and [exhaustive()](src/lib/utils/houdini.ts) to narrow Houdini's non-exhaustive results.
- Check returned GraphQL errors and required payloads before reporting mutation success or closing a dialog. Preserve input on failure.
  Let normalization update the view only when it covers the affected selection; otherwise update or reload the affected connection.
  Report a failed refresh separately from a successful write so users do not retry an already-applied mutation.
- Scope asynchronous mutations and their feedback to the originating resource. Prevent stale results from affecting
  another team or route after navigation or component destruction.

## Authentication and SSR

- [The server hook](src/hooks.server.ts) authenticates every matched route before resolution except `/login`, `/isAlive`, and `/isReady`.
  Route groups are not access control; leave unmatched routes to SvelteKit's 404 handling without a session lookup.
- Preserve login redirects for unauthenticated page/data requests, 401 for protected APIs/forms without a session, and 503 for
  session-service failures. Keep protected responses and login `private, no-store`; do not share session state across requests.
- Keep the [root server load](src/routes/+layout.server.ts) dependent on the destination URL so navigation and preloads reach the hook
  before universal loads. A layout-only check is insufficient.
- Preserve the [server-only Houdini deduplication override](src/client.ts): the process-wide registry can cancel queries across SSR requests.
  Clone observer artifacts, keep browser deduplication unchanged, and update browser authentication stores only in the browser.
- The API authorizes every operation. Check `viewerCanElevate` before offering elevation, require justification, and handle expiry. Preserve RBAC checks even when elevation metadata is stale.

## UI and shared components

- Reuse the [Console UI barrel](src/lib/shadcn/ui/index.ts), [icons](src/lib/icons/index.ts), and [layout utilities](src/styles/app.css).
  Use `CollapsibleSidebar` for list filters and `.table-scroll` for wide tables; keep pagination outside the scroll area.
  Check substantial layout changes at the 375px mobile baseline without page-level horizontal overflow.
- Use [shared tokens](packages/ui/src/lib/tokens.css) and [Console tokens](src/styles/shadcn.css) for typography, spacing, radii,
  dimensions, and semantic colors. Match the property's purpose and value in mechanical replacements; do not silently round.
- Meet WCAG 2.0 AA or better in both themes. Use semantic controls, accessible names for icon-only buttons, associated form labels,
  logical headings, keyboard operation, visible focus, and sufficient contrast.
- Preserve dialog focus, dismissal, and theme-scoped portal behavior, including nested overlays. Keep the dark
  [LayerChart mappings](src/styles/layerchart.css): semantic tokens resolve in the scope where they are mapped.
- Keep shared primitives in [`@nais/ui`](packages/ui/README.md) and app behavior in Console. Use the public exports, not internal paths.
  Keep the package compatible with its Svelte peer floor and free of Console aliases, global app CSS, and app-only compiler options.
  Include a Changeset for publishable changes; see the [UI release workflow](.github/workflows/ui-release.yaml).

## Validation

- Test the observable consequence of a regression at the lowest reliable layer. Prefer extending a relevant test; skip new tests for
  mechanical changes without a new failure mode. Keep coverage at multiple layers only when they catch distinct failures.
- Use targeted Vitest tests for logic, SSR output, and simulated interactions; use Playwright for real focus, layout, hydration, or navigation.
  Run the formatter/linter and type checks relevant to the change; for documentation alone, check formatting and references.
- For auth or SSR boundary changes, run `pnpm run test:browser --project=authentication` and the relevant
  [SSR](src/client.test.ts) and [browser client](src/client.client.test.ts) tests. Verify concurrent users stay isolated,
  rejected navigation and preloads do no protected GraphQL work, and hydration reuses SSR data.
- For `@nais/ui` changes, check the package and use the [packed consumer](scripts/check-ui-package.mjs) for public API or distribution changes and the workspace
  browser fixture for real interaction, focus, or theme changes. These checks cover different contracts.
- [PR CI](.github/workflows/pr.yaml) runs the full checks. Do not repeat the full suite locally without a reason; report relevant validation gaps.

## External actions

- Commit, push, create a pull request, or communicate externally only with explicit user authorization for the action.
- Reply to or resolve review threads only when explicitly asked. Reference only changes that have been pushed.
