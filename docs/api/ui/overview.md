---
title: Pulse UI Overview & Architecture
slug: ui/overview
section: UI
order: 0
related:
  - ui/glossary
  - ui/registry
  - ui/audit
---

<!-- manual -->

Pulse UI is the front-end counterpart of the Mastra agent setup: one shared vocabulary so every page is built from the same named pieces instead of re-typed class strings.

| Mastra (agents) | Pulse UI |
|---|---|
| `PULSE_AGENT_REGISTRY` | `src/ui/registry.ts` (`UI_REGISTRY`) |
| `createTool` | primitives in `src/ui/primitives/` |
| `createWorkflow` | patterns in `src/ui/patterns/`; Studio chrome is `UniversalStudioHeader` |
| Category model variables | tokens in `src/ui/tokens.ts` plus `--ui-*` and `--app-*` in `src/index.css` |
| Mastra Studio | Storybook (`npm run storybook`), including the Theme story |
| Guardrails and evals | ESLint scope on `src/ui/**` and converted pages, plus locked-slot stories |

## Two surfaces

1. **Studio mode.** Workspace pages. Full-bleed shell, `h-11` toolbar rows, square `h-8` wells (`bg-ui-field`), grey primary actions, Details in the right rail. Live chrome: `UniversalStudioHeader`. `UnifiedWorkspaceChrome` is legacy. Busy controls keep the idle label, disable, and breathe.
2. **Dashboard cards.** Properties profile, Reporting hub, task summary. Candy `rounded-full` pills, metric chips, accent discs. Lime, cyan, amber, danger.

Shared: 1rem type floor (`html` is 18px), placeholder labels, no focus rings, no layout shift. Documented UI font is Lato; live manager shell CSS still loads Segoe UI Variable. Full contract: `.cursor/rules/neo-pulse-theme.mdc`. Designer blacklist: `.cursor/rules/design-critical-blacklist.mdc`. Live `UI_BTN_RUN` may still paint lime until a later restyle pass; new work follows the blacklist.

## Layers

1. **Tokens** (`src/ui/tokens.ts`): the only place palette values and Studio control geometry live. Colors resolve through `ui.*` Tailwind colors backed by CSS variables. App accents resolve through `--app-accent`, `--app-data-accent`, `--app-warning`, `--app-danger`.
2. **Primitives** (`src/ui/primitives/`): `Button`, `ActionButton`, `Field`, `SelectField`, `Pill`, `DetailsDrawer`. Each takes a closed set of options and accepts no `className`.
3. **Patterns** (`src/ui/patterns/`): `FilterRow`, `FormSection`. `UnifiedWorkspaceChrome` stays re-exported from `@/ui` for legacy pages.
4. **Pages**: Studio pages compose `UniversalStudioHeader` plus a thin shell. Converted toolbars import only from `@/ui`.

## Rules in one line each

- Import UI from `@/ui`. If it is not in `UI_REGISTRY`, add it there with a story first.
- Labels are placeholders inside the field. There is no stacked label.
- Busy state keeps the idle label, disables, and breathes. Never a spinner. Never a gerund swap (`Start` to `Scraping`).
- A conditional control keeps its box with `reserved`, so nothing shifts.
- New buttons use the grey/candy scale. No bright lime fill with black type.
- Type is 1rem minimum; no arbitrary font sizes.
- Do not square candy dashboard pills, and do not candy-pill Studio wells, unless asked.

## Relationship to shadcn

`src/components/ui/*` (shadcn) stays as the base for dialogs, tables, and other non-toolbar UI. `Field` and `SelectField` wrap the shadcn `Input` and `Select`. Toolbar pages use the Pulse UI primitives instead of shadcn plus class constants.

## Legacy names

`BULK_HEADER_*` in `bulk-workspace-header-styles.ts` are aliases of the `UI_*` tokens so the files that import them keep working.
