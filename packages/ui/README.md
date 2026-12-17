# @nais/ui

Shared Svelte components and design tokens for Nais applications. The package includes primitives for forms, tables, feedback and overlays. It does not require Console or a SvelteKit runtime.

## Install and use

`@nais/ui` is published to the public Nais Google Artifact Registry, not npmjs.org. Add the scope mapping to your project's `.npmrc`. Public reads do not require a publishing token.

```ini
@nais:registry=https://europe-north1-npm.pkg.dev/nais-io/nais-public-npm/
```

```bash
pnpm add --save-exact @nais/ui
```

Svelte is a peer dependency (`^5.57.3`, meaning Svelte 5.57.3 or later within Svelte 5). Bits UI and Lucide are installed as runtime dependencies. The [package manifest](https://github.com/nais/console-frontend/blob/main/packages/ui/package.json) defines the peer range and entry points.

Import components and TypeScript types from `@nais/ui`; the [export barrel](https://github.com/nais/console-frontend/blob/main/packages/ui/src/lib/index.ts) lists the public API. The only public subpaths are `@nais/ui/tokens.css` and `@nais/ui/theme.css`.

Load the styles once in your global stylesheet, in this order. For example, in `app.css`:

```css
@layer theme, base, components, utilities;
@import '@nais/ui/tokens.css' layer(components);
@import '@nais/ui/theme.css';
```

Then in your root component, for example `App.svelte`:

```svelte
<script lang="ts">
	import { Button, Theme } from '@nais/ui';
	import './app.css';
</script>

<Theme theme="light">
	<Button href="/settings">Settings</Button>
</Theme>
```

The token sheet supplies the shared scales, colors and component dimensions. The theme sheet supplies light and dark `color-scheme` rules and shared icon styling. Use `Theme` for light and dark scopes, including nested themes.

The host owns theme preference and persistence, font loading, root sizing, box sizing, page backgrounds and layout. Supply form labels and accessible names for icon-only controls. `Select` is a native control with typed option values.

`Modal` renders a portaled dialog after mounting and keeps its content mounted when closed. `onBeforeClose` guards user dismissal, not programmatic changes to `open`. Modals can portal into their containing `Theme`; help popovers and tooltips can also stay inside a containing dialog. Test focus and theming in your host layout, especially with nested scopes.

## Maintain the package in Console

Console consumes `@nais/ui` via `workspace:*` and re-exports its primitives through the [Console UI barrel](https://github.com/nais/console-frontend/blob/main/src/lib/shadcn/ui/index.ts). Use the toolchain and dependency install from the [Console setup guide](https://github.com/nais/console-frontend#run-console-locally); package checks do not need an API. Keep package source free of Console aliases, app-only compiler flags and global app CSS. Edit the source and exported types, not `dist/`.

Console's dev command builds the package before starting Vite. When editing package sources while Vite is running, start the package watcher in a second terminal from the repository root:

```bash
pnpm --filter @nais/ui exec svelte-package --watch
```

### Validate a package change

- **Packed consumer:** `pnpm run test:package` packs the library and installs the tarball into a temporary standalone Svelte app outside the workspace. It checks types and builds client and SSR output using the minimum supported Svelte version. It needs access to the consumer's dependency registries, cleans up its temporary files, and does not publish anything.
- **Browser behavior:** After `pnpm exec playwright install chromium`, run `pnpm run test:browser ui-package`. It runs the consumer fixture in Chromium with the workspace package, without Console CSS, to check forms, styling and themed overlays. This command also starts the authentication fixture and builds Console. It does not install or test the packed tarball.

The standalone consumer has its own checked-in lockfile and Dependabot updates. From the repository root:

```bash
pnpm -C tests/package-consumer outdated
pnpm -C tests/package-consumer update --latest --lockfile-only vite @sveltejs/vite-plugin-svelte svelte-check
pnpm run test:package
```

Commit the consumer manifest and lockfile together. Keep the Svelte pin at the package's minimum supported version and update TypeScript alongside the main workspace. The packed consumer check validates the lockfile before adding the tarball to the temporary copy.

### Version and release

For a publishable package change, run `pnpm changeset` from the repository root, select `@nais/ui`, and include the generated Changeset with the change. App-only changes do not need a UI Changeset.

Use a patch release for compatible fixes and a minor release for additive API changes. While the package is on `0.x`, breaking changes also use a minor release. See the [changelog](https://github.com/nais/console-frontend/blob/main/packages/ui/CHANGELOG.md) for released changes.

The [UI release workflow](https://github.com/nais/console-frontend/blob/main/.github/workflows/ui-release.yaml) validates the packed consumer and opens or updates a draft version PR. A maintainer marks it **Ready for review** after bot updates to trigger the normal PR checks.

After the version PR merges, the workflow publishes unpublished versions using GitHub OIDC and creates the release tags. Versions are immutable; use another Changeset for further changes rather than publishing locally.
