# Console code review

See [AGENTS.md](../AGENTS.md) for repository guidance. Check these criteria when reviewing changes:

- Use Svelte 5 runes and callback props. Derive values rather than synchronizing state with effects.
- Use Houdini for GraphQL. Load primary route data from `.gql` documents via generated `load_*` functions, not effects. Allow intentional deferred queries.
- Use bounded pagination, not an oversized `first`. Do not hand-edit `schema.graphql` or generated files.
- For polymorphic SSR data, select needed fields in concrete inline fragments and explicitly select `__typename` when discriminating.
- Check resolved GraphQL mutation results before success feedback or closing dialogs. Distinguish failed writes from failed refreshes.
- Keep server-hook authentication for all matched routes except `/login`, `/isAlive`, and `/isReady`; preserve API authorization and non-cacheable protected responses.
- Preserve destination-URL authentication for navigation and preloads. Disable Houdini deduplication only in SSR and keep auth-store writes browser-only.
- Reuse shared UI and tokens. Preserve accessible names, form labels, heading order, keyboard focus, and contrast in both themes.
- Protect observable regressions at the lowest reliable test layer; use real browser coverage for authentication and SSR navigation changes.
