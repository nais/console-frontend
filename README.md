# Nais Console

Console is the web interface for developers and platform administrators on the [Nais platform](https://nais.io/). Teams use it to manage workloads, resources and access, and to inspect deployments, logs, costs and vulnerabilities in their tenant.

Console uses SvelteKit, Svelte 5, TypeScript and Houdini. [Nais API](https://github.com/nais/api) provides the GraphQL contract and enforces authorization. Console handles routing, presentation and user interactions.

## Run Console locally

### Quick start: use a development tenant

1. Install and activate [mise](https://mise.jdx.dev/). From the repository root, install the Node.js and pnpm versions pinned in [`.mise.toml`](.mise.toml), then install the workspace dependencies. The root [`package.json`](package.json) also pins pnpm. If mise is not activated, prefix pnpm commands with `mise exec node pnpm --`.

   ```bash
   mise install node pnpm
   pnpm install --frozen-lockfile
   ```

2. Install the [Nais CLI](https://cli.nais.io/) on your host machine and sign in with `nais auth login --nais`. Confirm the CLI is using a development tenant you are authorized to access, not production. Then start the proxy:

   ```bash
   nais api proxy
   ```

   Leave the [proxy](https://cli.nais.io/nais_api_proxy.html) running on its default address, `localhost:4242`. It authenticates both browser and server-side API requests using your CLI identity.

3. Create `.env` only if it does not already exist:

   ```bash
   test -e .env || cp -n .env.example .env
   ```

   Set these values in `.env`:

   ```dotenv
   GRAPHQL_ENDPOINT=http://localhost:4242/graphql
   VITE_PROXY_ENDPOINT=http://localhost:4242
   VITE_API_USER_EMAIL=
   VITE_SCHEMA_ENDPOINT=
   ```

   `GRAPHQL_ENDPOINT` is used for server-side GraphQL and session checks. `VITE_PROXY_ENDPOINT` is the base URL Vite uses to forward `/graphql`, `/oauth2` and `/api/loki`. Leave `VITE_SCHEMA_ENDPOINT` empty for routine work so startup does not refresh the tracked schema.

4. Start Vite and open the URL it prints, normally on port `5173`. The dev script builds `@nais/ui` first, and SvelteKit and Houdini generate the application files they need. No separate production build is required.

   ```bash
   pnpm run dev --host 127.0.0.1
   ```

   Without the `--host` override, [Vite](vite.config.ts) listens on all IPv4 interfaces. Keep it on loopback when connected to an authenticated API proxy.

### Alternative: run a local Nais API

Install the workspace dependencies as above, then follow the [Nais API local development guide](https://github.com/nais/api#local-development) to seed and start the API. This setup assumes the local API is configured for Console's OAuth login. Use a seeded user with team membership to exercise team views.

Skip the CLI login and proxy. Create `.env` as above and point both endpoints at the local API (default port `3000`):

```dotenv
GRAPHQL_ENDPOINT=http://127.0.0.1:3000/graphql
VITE_PROXY_ENDPOINT=http://127.0.0.1:3000
VITE_API_USER_EMAIL=
VITE_SCHEMA_ENDPOINT=
```

Run `pnpm run dev --host 127.0.0.1` and sign in through Console.

If your API uses only the development `X-User-Email` header, use the CLI quick start instead. `VITE_API_USER_EMAIL` adds that header to Vite-proxied GraphQL and Loki requests, but not to the server's session check or SSR requests.

For work that does not need tenant data, use the browser fixtures below. They are not a full mock Console environment.

## Find your way around

- [`src/routes`](src/routes) contains SvelteKit pages, layouts, server actions and route queries. The [tenant activity log](<src/routes/(console)/activity-log>) is a useful example of a query, URL-derived variables and a Houdini store rendered by the page.
- [`src/lib/domain`](src/lib/domain) holds feature code shared by routes.
- For UI changes, use Svelte 5 runes and start with the [Console UI barrel](src/lib/shadcn/ui/index.ts), [layout utilities](src/styles/app.css) and [design tokens](src/styles/shadcn.css). Reusable primitives live in the [`@nais/ui` workspace package](packages/ui/README.md); keep Console-specific styles and layout in the app.

### Authentication and SSR

The [server hook](src/hooks.server.ts) authenticates every matched route except `/login`, `/isAlive` and `/isReady`. The `(console)` route group organizes layouts, not access control. The API still authorizes each operation.

Without a session, protected page requests redirect to login, while protected API requests and form submissions return 401. A session-service failure returns 503 instead. Protected responses use `private, no-store`.

Preserve the [root load's dependency on the destination URL](src/routes/+layout.server.ts) so authentication runs before universal loads during navigation and preload. The [Houdini client](src/client.ts) disables deduplication only on the server so concurrent SSR requests cannot cancel each other's operations.

### GraphQL and generated code

Put primary page queries in `.gql` files and call the generated `load_*` functions from `+page.ts` or `+layout.ts`, not from a component effect. Check returned GraphQL errors before reporting mutation success; a resolved request can still contain errors.

Select the required fields in concrete inline fragments for polymorphic SSR data. Interface fragments can have type-keyed properties in generated TypeScript even though the runtime data is flat; use `__typename` to distinguish variants.

- **Operation or fragment change:** `pnpm exec houdini generate` regenerates `.houdini/` from the checked-in [`schema.graphql`](schema.graphql) without fetching a schema. Vite generates on startup and refreshes changed operations during development; `pnpm run check` also regenerates. If SvelteKit files are missing, run `pnpm exec svelte-kit sync` first. Do not edit `.houdini/` or `.svelte-kit/` by hand.
- **API contract change:** Set `VITE_SCHEMA_ENDPOINT` to the full `/graphql` URL of the authorized API version you intend to use, then run `pnpm exec houdini pull-schema` followed by `pnpm exec houdini generate`. The pull writes `schema.graphql`; review the diff rather than editing it by hand.
- **Automatic pulls:** Both `dev` and `build` can pull and rewrite `schema.graphql` at startup if `VITE_SCHEMA_ENDPOINT` is non-empty. In [Houdini's configuration](houdini.config.js), `interval: 0` disables repeated polling, not the initial pull. Use an empty value, such as `VITE_SCHEMA_ENDPOINT= pnpm run build`, when you want to use only the checked-in schema.

## Develop and validate

Run the smallest check that covers the change. Vitest is the starting point for logic, server handlers, SSR markup and simulated DOM behavior. Use Playwright when the regression depends on a real browser or SvelteKit navigation.

On a fresh checkout, run `pnpm --filter @nais/ui build` before
running tests that import the UI package. Rebuild after changing
package sources unless the package watcher is running.
Generate Houdini code with `pnpm exec houdini generate` if the
tests depend on generated artifacts.

| Task                                  | Command                                                                                                                                                                                                |
| ------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Type-check the app and UI package     | `pnpm run check` builds and checks `@nais/ui`, generates Houdini code, then checks Console.                                                                                                            |
| Format or lint                        | `pnpm exec prettier --write <changed-files>` formats only the selected files. `pnpm run lint` checks formatting and runs ESLint across the repo, including the design-token and unused GraphQL checks. |
| Run unit and component tests          | `pnpm run test` starts Vitest in watch mode locally. Use `pnpm exec vitest run <test-file>` for a one-off run, or omit the file for the full suite.                                                    |
| Check browser interactions or layout  | After `pnpm exec playwright install chromium`, use `pnpm run test:browser <file-or-filter>`. For responsive changes, check that overflow stays within the relevant table or panel at narrow widths.    |
| Check authentication or SSR isolation | `pnpm run test:browser --project=authentication` exercises the built app with a local GraphQL/OAuth test double. Also run the affected Vitest tests.                                                   |
| Build Console                         | `pnpm run build` builds `@nais/ui` and then the production app. See the schema warning above.                                                                                                          |

By default [Playwright](playwright.config.ts) starts both fixtures, even for a filtered run. The authentication fixture builds Console first, preparing `@nais/ui` and the Houdini artifacts before the component server starts. Neither fixture needs the API proxy or a schema pull.

Set `CONSOLE_E2E_FIXTURE` to start only the fixture you need. Playwright still handles `--project`, file and title filters:

```bash
pnpm run test:browser
CONSOLE_E2E_FIXTURE=components pnpm run test:browser ui-package
CONSOLE_E2E_FIXTURE=authentication pnpm run test:browser --project=authentication
```

The component-only run builds `@nais/ui`, syncs SvelteKit and generates Houdini artifacts without building Console. Add `--list` to any of these commands to discover tests without building or starting servers.

The opt-in home hydration test uses an already-running local Console with authenticated API data and a user with team membership. `CONSOLE_E2E_URL` takes precedence over fixture selection:

```bash
CONSOLE_E2E_URL=http://127.0.0.1:5173 pnpm run test:browser home-network
```

[PR CI](.github/workflows/pr.yaml) runs the broader checks, including the isolated packed UI consumer, Helm lint and a separate browser job. For shared UI changes, see [the package validation guide](packages/ui/README.md#validate-a-package-change). Dependency build-script permissions and the release-age policy, including exceptions, are defined in [`pnpm-workspace.yaml`](pnpm-workspace.yaml).

## Feature notes

- **Activity log:** Start with the [GraphQL fragment](src/lib/domain/list-items/ActivityLogListItem.svelte) and a nearby concrete type. [Adding an activity type](docs/ActivityLog.md#how-to-add-a-new-activity-type) covers the presenter, icon and tooltip registrations.
- **Logs:** The [log explorer](src/lib/domain/logs/LogExplorer.svelte) needs an API that forwards authenticated Loki requests. Keep counts aligned with the executed query, including non-JSON lines. Preserve nanosecond pagination boundaries and report a boundary that cannot be traversed rather than skipping lines.
- **Vulnerabilities:** Console reads v0s data through the API, with no v13s fallback. Rolling back Console does not copy v0s assessments back to v13s. Use scan coverage, not finding counts, to determine scan status.

## Deployment and operations

- **Legacy deploy:** `LEGACY_DEPLOY_DISABLED` hides legacy keys and history and redirects their routes when enabled. It does not disable modern deployment metadata or activity. See the [chart wiring](charts/templates/deployment.yaml) and [root server load](src/routes/+layout.server.ts).
- **Production assets:** The [main workflow](.github/workflows/main.yaml) publishes and verifies immutable, release-specific assets before releasing the chart. Without `ASSET_BASE_URL`, Console serves its own assets. Keep [`/_app/version.json`](src/lib/stores/appVersion.ts) tenant-relative so open tabs can detect rollouts. Enable the [CDN availability probe](charts/templates/cdn-monitoring.yaml) in just one management environment with Alloy and Alertmanager. It does not replace per-release asset verification.
