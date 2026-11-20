# Deferred CSS token references

The initial exact-value migration added no CSS variables. Subsequent approved sizing changes and semantic variables are recorded below. Remaining literals are either pending a shared design decision or explicitly retained as component layout constraints.

Typography needs typography tokens, radii need radius tokens, and control/layout dimensions need appropriate sizing tokens. A numerically equal token from an unrelated category is not a suitable replacement. Radius aliases that mix `rem` and `px` are not exact `rem` substitutes at every root font size.

Remaining: **18 literal occurrences**: 9 reviewed layout constraints and 9 explicitly deferred references. Canonical definitions in `src/styles/shadcn.css` and `src/styles/app.css` are excluded.

The exact-match ESLint rule prevents regressions for existing spacing, typography, and radius token values. It does not substitute spacing tokens for dimensions or reject the retained literals below. References describe this migration and may need updating as source lines move.

## Approved decisions

- Filter counts: **11px to 13px**, using `--sh-font-size-xs` in [AlertsFacets.svelte](../src/lib/domain/alerts/AlertsFacets.svelte#L172) and [IssuesFacets.svelte](../src/lib/domain/issues/IssuesFacets.svelte#L221), matching the existing activity filter counts.
- Severity dots: **11.2px to 12px**, using `--sh-font-size-micro` in [IssueListItem.svelte](../src/lib/domain/list-items/IssueListItem.svelte#L383) and `--ax-space-12` for both dimensions of [CriticalIndicator.svelte](../src/lib/ui/CriticalIndicator.svelte#L2).
- Code text: **14.4px to 14px**, using `--ax-font-size-small` in the [PromQL editor](../src/lib/domain/monitoring/CodeBlockPromQL.svelte#L64), [bulk suppression dialog](../src/lib/domain/vulnerability/BulkSuppressCVE.svelte#L220), [finding suppression dialog](../src/lib/domain/vulnerability/SuppressFinding.svelte#L400), and [CVE details](../src/routes/vulnerabilities/[cve]/+page.svelte#L576).
- Default collection headings: **17px to 18px**, using `--ax-font-size-large` in [Collection.svelte](../src/lib/ui/Collection.svelte#L123). Compact headings remain 15px.
- Compact status icons: **17.6px to 18px**, using `--ax-font-size-large` for the glyphs in [CriticalIssueRow.svelte](../src/lib/domain/issues/CriticalIssueRow.svelte#L208) and [WorkloadVulnerabilitySummary.svelte](../src/lib/domain/vulnerability/WorkloadVulnerabilitySummary.svelte#L249). Their 32px containers remain unchanged.
- Utility icons: **19.2px to 18px**, using `--ax-font-size-large` for the [favorites drag handle](../src/lib/domain/list-items/FavoritesListItem.svelte#L202) and both [Unleash readiness icons](../src/routes/team/[team]/unleash/+page.svelte#L537).
- Resource-label glyphs: **20px to 18px** normally and **24px to 22px** with descriptions in [IconLabel.svelte](../src/lib/ui/IconLabel.svelte#L136), using `--ax-font-size-large` / `--ax-font-size-xlarge`. The [network-policy target override](../src/lib/domain/resources/NetworkPolicy.svelte#L266) also uses 18px; compact glyphs remain 14px.
- Page titles: **24px to 28px**, using `--sh-font-size-title` for the [shared header](../src/lib/ui/PageHeader.svelte#L191), [home title](../src/routes/+page.svelte#L186), and [vulnerability title](<../src/routes/vulnerabilities/(single)/+layout.svelte#L75>).
- Metric figures: shared [`--metric-value-font-size`](../src/styles/app.css#L14), **28px desktop / 22px compact**, for [team summaries](../src/lib/domain/team/TeamSummary.svelte#L332), [vulnerability risk scores](../src/lib/domain/vulnerability/VulnerabilitySummary.svelte#L278), and [utilization costs](../src/routes/team/[team]/[env]/app/[app]/utilization/+page.svelte#L806). Compact means width at most 767px or height at most 500px.
- Secret-dialog lock: removed the explicit 24px font-size override in [ViewSecretModal.svelte](../src/routes/team/[team]/[env]/secret/[secret]/ViewSecretModal.svelte#L75); the icon uses its default sizing.
- SBOM status glyphs: **20px to 22px**, using `--ax-font-size-xlarge` as the [SbomStatusIcon.svelte](../src/lib/domain/vulnerability/SbomStatusIcon.svelte#L21) default. Both [workload-table usages](../src/lib/domain/vulnerability/WorkloadsWithVulnerabilities.svelte#L655) now inherit that default; the processing loader stays unchanged.
- Persistence glyphs: **32px to 28px**, using `--sh-font-size-title` in [PersistenceItem.svelte](../src/lib/domain/persistence/PersistenceItem.svelte#L43). Their 32px containers remain unchanged.
- Compact corner radii: **4.8px to 5px**, using `--radius-xs` for [team-picker initials](../src/routes/PageHeader.svelte#L612) and [keyboard hints](../src/styles/shadcn.css#L514); the [utilization cost figure](../src/routes/team/[team]/[env]/app/[app]/utilization/+page.svelte#L807) uses `--radius-sm`, **6px at a 16px root**. These aliases follow the design system's mixed `rem`/`px` scaling rather than the original pure-rem scaling.
- Global search gaps: **5.6px to 6px**, using `--ax-space-6` for the [keyboard helpers](../src/lib/domain/search/Search.svelte#L413), [filter chips](../src/lib/domain/search/Search.svelte#L484), [suggestion buttons](../src/lib/domain/search/Suggestions.svelte#L108), and [hints](../src/lib/domain/search/Suggestions.svelte#L135). [Suggestions panel rows](../src/lib/domain/search/Suggestions.svelte#L64) use `--ax-space-10`, **10.4px to 10px**.
- Search controls and shortcut-hint padding: [filter chips](../src/lib/domain/search/Search.svelte#L486) use `--ax-space-2` / `--ax-space-8`, **2.4px / 7.2px to 2px / 8px**. Vertical padding uses `--ax-space-4`, **3.2px to 4px**, for [suggestion hints](../src/lib/domain/search/Suggestions.svelte#L136); `--ax-space-8`, **7.2px to 8px**, for [result rows](../src/lib/domain/search/Search.svelte#L521); and `--ax-space-2`, **1.6px to 2px**, for [shared keyboard keycaps](../src/styles/shadcn.css#L506). Other padding is unchanged.
- Activity-log code chips: **1.6px / 4.8px to 2px / 4px** vertical/horizontal padding, using `--ax-space-2` / `--ax-space-4` in the [Application](../src/lib/domain/activity/shared/texts/ApplicationUpdatedActivityLogEntryText.svelte#L79), [Job](../src/lib/domain/activity/shared/texts/JobUpdatedActivityLogEntryText.svelte#L79), [Kubernetes resource](../src/lib/domain/activity/shared/texts/GenericKubernetesResourceActivityLogEntryText.svelte#L63), [Kafka](../src/lib/domain/activity/shared/texts/KafkaTopicUpdatedActivityLogEntryText.svelte#L55), [OpenSearch](../src/lib/domain/activity/shared/texts/OpenSearchUpdatedActivityLogEntryText.svelte#L78), and [Valkey](../src/lib/domain/activity/shared/texts/ValkeyUpdatedActivityLogEntryText.svelte#L78) presenters. Fonts and colors are unchanged.
- Filter padding: [clickable rows](../src/styles/app.css#L216) use `--ax-space-6`, **4.8px to 6px** vertically; [count badges](../src/styles/app.css#L287) use `--ax-space-1`, **0.8px to 1px** vertically. Horizontal padding is unchanged. Checkbox dimensions remain pending; spacing tokens were rejected for those dimensions.
- Header/menu spacing: normalized the [team-switcher button](../src/routes/PageHeader.svelte#L476), [team-menu search](../src/routes/PageHeader.svelte#L557), [menu container](../src/routes/PageHeader.svelte#L580), [menu items](../src/routes/PageHeader.svelte#L589), [menu footer](../src/routes/PageHeader.svelte#L662), [platform links](../src/routes/PageHeader.svelte#L690), [right-side controls](../src/routes/PageHeader.svelte#L718), [external-tool links](../src/routes/PageHeader.svelte#L772), and [user pill](../src/routes/PageHeader.svelte#L816) to `--ax-space-4`, `--ax-space-6`, `--ax-space-8`, and `--ax-space-10`. Gaps map **4.8/7.2/8.8px to 4/8/8px**; padding maps **4.8/5.6/6.4/7.2/8.8/10.4px to 4/6/6/8/8/10px**. Explicit widths and heights are unchanged.
- Badge/count-pill spacing: **7.2px to 8px** horizontal padding for [collection counts](../src/lib/ui/Collection.svelte#L143) and **7px to 8px** for [team inventory counts](../src/lib/domain/team/TeamInventory.svelte#L470), using `--ax-space-8`; **5.6px to 6px** icon/text gaps for [shared badges](../src/styles/shadcn.css#L450), using `--ax-space-6`. Dimensions are unchanged.
- List/card spacing: [collection-header vertical padding](../src/lib/ui/Collection.svelte#L95) **15px to 16px**, using `--ax-space-16`; [resource-table header vertical padding](../src/lib/ui/ResourceTable.svelte#L67) **10.4px to 10px**, using `--ax-space-10`; [persistence sidebar icon/text gaps](../src/lib/domain/persistence/Persistence.svelte#L238) **8.8px to 8px**, using `--ax-space-8`; [deletion-preview resource padding](../src/lib/domain/persistence/PersistenceItem.svelte#L55) and [favorites title/subtitle gaps](../src/routes/FavoritesList.svelte#L60) **3.2px to 4px**, using `--ax-space-4`. Dimensions are unchanged.
- Feedback counter: **3.2px to 4px** top padding, using `--ax-space-4` in [Feedback.svelte](../src/lib/feedback/Feedback.svelte#L177). The textarea's 256px minimum height is explicitly deferred.
- Search-input spacing: [icon inset](../src/lib/ui/SearchField.svelte#L89) **10.4px to 10px**, using `--ax-space-10`; [left padding](../src/lib/ui/SearchField.svelte#L100) **34px to 32px**, using `--ax-space-32`, matching the right padding.
- Compact line height: shared [`--sh-line-height-compact`](../src/styles/shadcn.css#L31), **1.25rem / 20px**, for [search inputs](../src/lib/ui/SearchField.svelte#L107) and [badges](../src/styles/shadcn.css#L454), preserving both line heights.
- Card loading areas: shared [`--loading-card-min-height`](../src/styles/app.css#L15), **6rem / 96px**, for [team inventory](../src/lib/domain/team/TeamInventory.svelte#L290), [team summary](../src/lib/domain/team/TeamSummary.svelte#L235), and [workload health](../src/lib/domain/workload/WorkloadHealth.svelte#L396), preserving all three minimum heights.
- Avatar dimensions: shared [`--sh-avatar-size-sm` / `--sh-avatar-size-md` / `--sh-avatar-size-lg`](../src/styles/shadcn.css#L18), **20px / 24px / 32px**. The [team-switcher avatar](../src/routes/PageHeader.svelte#L496) stays 20px; [team-menu initials](../src/routes/PageHeader.svelte#L606) grow **22.4px to 24px**; the [user avatar](../src/routes/PageHeader.svelte#L824) stays 24px; [home-page team cards](../src/routes/+page.svelte#L271) grow **30px to 32px**. Existing 20px/24px avatar dimensions no longer use spacing tokens.
- Known-exploited vulnerability icon container: **38px to 36px** in [PriorityAlertBar.svelte](../src/lib/domain/vulnerability/PriorityAlertBar.svelte#L231), using the existing [`--surface-icon-size`](../src/styles/app.css#L18). The 18px glyph is unchanged.
- Small action hit areas: shared [`--sh-icon-button-size-sm`](../src/styles/shadcn.css#L21), **1.5rem / 24px**, for the [clear-search button](../src/lib/ui/SearchField.svelte#L131) and [header logout link](../src/routes/PageHeader.svelte#L852), growing both from 22px without changing their glyph sizes.
- Collection count-badge height: [Collection.svelte](../src/lib/ui/Collection.svelte#L142) now uses `--sh-line-height-compact` instead of a fixed height. Text leading plus borders gives **22px at a 16px root / 27px at a 20px root**, rather than scaling the old 22px height entirely in rem.
- Active-team status dot: shared [`--sh-status-dot-size`](../src/styles/shadcn.css#L22), **0.5rem / 8px**, for [PageHeader.svelte](../src/routes/PageHeader.svelte#L644), growing from 7.2px.

## Explicitly deferred decisions

- Filter checkbox and checkmark dimensions; do not replace them with spacing tokens.
- Feedback textarea minimum height.
- Resource-table status-column width/minimum/maximum.
- Linked severity-badge minimum width.

## Reviewed layout constraints

These are intentionally retained without adding single-use variables:

- [Command-palette maximum width](../src/lib/domain/search/SearchModal.svelte#L443): **38rem / 608px**.
- [Command-palette height](../src/lib/domain/search/SearchModal.svelte#L444): **28rem / 448px**.
- [Query-input minimum width](../src/lib/domain/search/Search.svelte#L467): **8rem / 128px**.
- [Team-access search-dialog maximum height](../src/styles/app.css#L469): **52rem / 832px**.
- [Team-menu width](../src/routes/PageHeader.svelte#L541): **17.5rem / 280px**.
- [Team-menu maximum height](../src/routes/PageHeader.svelte#L542): **22rem / 352px**.
- [Team-name maximum width](../src/routes/PageHeader.svelte#L516): **10rem / 160px**.
- [Username maximum width](../src/routes/PageHeader.svelte#L842): **8rem / 128px**.
- [Jump-to button minimum width](../src/routes/PageHeader.svelte#L739): **11.5rem / 184px**.

## Earlier dimension substitutions

The initial exact-value pass also used spacing tokens for some dimensions. Those were not automatically reclassified during this review; examples remain in [Checkbox.svelte](../src/lib/shadcn/ui/Checkbox.svelte), [Collection.svelte](../src/lib/ui/Collection.svelte), and [PageHeader.svelte](../src/routes/PageHeader.svelte). Review them separately for semantic sizing rather than selecting unrelated tokens by numeric value.

Loading the production stylesheet in browser fixtures also exposed a separate pre-existing issue: explicit light themes nested inside dark themes inherit the dark `--surface-*` values from [app.css](../src/styles/app.css#L29). Design-system palette tests remain scoped to tokens defined in [shadcn.css](../src/styles/shadcn.css); mixed-theme project surfaces need a separate fix.

The property lists below contain explicitly deferred literal references.

## `height`

- `0.325rem`: [src/styles/app.css:251](../src/styles/app.css#L251)

- `0.9375rem`: [src/styles/app.css:233](../src/styles/app.css#L233)

## `max-width`

- `4.5rem`: [src/lib/ui/ResourceTable.svelte:43](../src/lib/ui/ResourceTable.svelte#L43)

## `min-height`

- `16rem`: [src/lib/feedback/Feedback.svelte:126](../src/lib/feedback/Feedback.svelte#L126)

## `min-width`

- `2.75rem`: [src/styles/app.css:523](../src/styles/app.css#L523)

- `4.5rem`: [src/lib/ui/ResourceTable.svelte:42](../src/lib/ui/ResourceTable.svelte#L42)

## `width`

- `0.55rem`: [src/styles/app.css:250](../src/styles/app.css#L250)

- `0.9375rem`: [src/styles/app.css:232](../src/styles/app.css#L232)

- `4.5rem`: [src/lib/ui/ResourceTable.svelte:41](../src/lib/ui/ResourceTable.svelte#L41)
