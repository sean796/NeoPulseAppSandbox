---
title: Pulse UI Glossary
slug: ui/glossary
section: UI
order: 1
related:
  - ui/overview
  - ui/registry
---

<!-- manual -->

The shared language. Say these names; the look follows. Theme split: `.cursor/rules/neo-pulse-theme.mdc`.

## Surfaces

### Studio mode
Workspace chrome for Blog Ideas, SEO studios, Changelog, and similar pages. Square `h-8` wells, `h-11` toolbar rows, grey primary control, Details in the right rail. Live chrome: `UniversalStudioHeader`. Busy: same label, disabled, breathe.

### Candy pill
Dashboard chip or action on Properties, Reporting hub, and task-summary cards. Always `rounded-full`. Metric chips are bold and tabular. Action pills are `h-8` grey candy wells with an optional round icon disc. Accent is a disc or text tint, not a lime fill with black type. Not a Studio well.

### Accents
Lime `#84bd00` (primary / `--app-accent`), cyan `#22d3ee` (`--app-data-accent`), amber `#f59e0b` (`--app-warning`), red `#ef4444` (`--app-danger`).

## Primitives

### Button
Toolbar button. `variant`: `tool` (grey well, preferred new primary), `run` (legacy primary slot; new work follows the grey/candy blacklist), `danger` (destructive text). `size`: `text` (default) or `icon` (icon only, `aria-label` required). `icon` adds a leading icon. `reserved` keeps the box but hides and disables the control. Studio geometry is square. Busy: keep the idle label, `disabled`, breathe.

```tsx
<Button variant="tool" onClick={save}>Save New</Button>
<Button variant="danger" reserved={!running} onClick={cancel}>Cancel</Button>
<Button size="icon" icon={Trash2} aria-label="Clear" onClick={clear} />
```

### ActionButton
Locked-width slot for a later idle verb after a run (`Approve`, `Publish`). The box stays the longest verb so neighbors do not move. It is not a busy label cycle. While the run is in flight, keep the idle verb, disable, and breathe.

```tsx
const STATES = ["Generate", "Approve", "Publish"] as const;
<ActionButton states={STATES} state={step} onClick={advance} disabled={busy} />
```

### Field
Flat well. `placeholder` is the label and is required. `size`: `grow` (fills the row) or `count` (narrow, tabular numbers). Any input attribute except `className` and `style`.

### SelectField
Flat dropdown. `placeholder` names the field. `options` is `{ value, label }[]`. `width`: `sm` or `md`.

### Pill
Mode or category toggle (the existing `WorkspacePill`). Props: `label`, `active`, `onClick`, optional `tone`, `icon`, `iconOnly`, `disabled`. This is the Studio/workspace pill (`rounded-md` or square), not a dashboard candy pill. Candy pills are shown in the Theme story.

### DetailsDrawer
Details content column inside the right sidebar Details tab. Holds progress logs and batch status only.

## Patterns

### DetailsDockPortal
Publishes a workspace's Details content into the right sidebar Details tab. Every workspace's Details goes through it (via UniversalStudioHeader, or UnifiedWorkspaceChrome on legacy pages). Do not build a toggle or overlay drawer in the page.

### FilterRow
One toolbar row of related controls. `align="end"` is the right-aligned action cluster. `FilterRowDivider` separates unrelated groups.

### FormSection
Fields row, then one action row. `children` are fields, `actions` are buttons.

### UniversalStudioHeader
Live Studio page chrome: Band 1 identity and URL, Row 2 filters and actions, Details via `DetailsDockPortal`.

### UnifiedWorkspaceChrome
Legacy three-band page header (title, toolbar, progress). Do not mount on new pages. See the Studio template rule.

## Words to avoid

| Do not say | Say |
|---|---|
| "spinner on the button" | same idle label, disabled, breathe |
| "Generating..." / "Saving..." | keep `Generate` / `Save`; disable and breathe |
| "label above the input" | `Field` / `SelectField` placeholder |
| "hide the button until X" | `Button reserved` |
| "grey button" | `Button variant="tool"` |
| "green button" | grey/candy primary; lime is an accent, not a fill |
| "round the Studio well" | candy pill, and only on dashboard cards |
| "Flowbie" | NEO Pulse |
| "layout shift on this transition" | reserved slot; zero CLS on spaces, widgets, and transitions |

### Rule: busy buttons do not change label
Busy means the idle verb stays, the control disables, and it breathes. A post-run next verb may appear only in a pre-sized slot. Pages never hand-swap busy labels and never add a spinner. See `.cursor/rules/design-critical-blacklist.mdc`.
