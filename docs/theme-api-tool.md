# ToolJet theme API

Use `manage_theme` to manage workspace theme objects. The available actions are `list`, `create`, `set_default`,
`update_definition`, `rename`, and `delete`. Theme deletion requires `confirm:true` after the user approves the
exact theme. ToolJet still enforces the active workspace, permissions, validation, and license gates.

Both builders accept a theme name, id or definition and an optional `app_mode` in `create_app`. For an existing app, after creating or selecting a workspace theme, call
`update_app_settings({ app_id, version_id, theme_id })` to apply it to that app's current editing version.

## Theme definition

Read one theme with `manage_theme({action:"list", theme_id})`. A v2 workspace exposes `definition.colors` or `version: 2`.
Use the five color groups under `colors`: brand, text, border, systemStatus and surface. Pairs hold light/dark
literal colors. Use `colors.border.default` for the default border and `colors.border.weak` for subtle borders.
The optional `colors.text.onSolid` applies only where explicitly selected. The legacy disabled colors have no v2 entries. On hosts with the typography picker, read `typography.fontFamily`; the picker currently accepts
`IBM Plex Sans`. The server validates new picker choices. When both fields are supplied, `typography.fontFamily` wins.
Use `text.font` for legacy fonts on workspaces whose theme list does not expose typography. The pack radius scale lives in `border.radius`. The legacy layout below works on both generations.

V2 also accepts up to 100 items in each of `borderRadius` and `shadows`. A radius entry has `id`, `name` and
numeric pixel `value` (0–999). A shadow entry has `id`, `name`, numeric `x`, `y`, `blur`, `spread` and a
`color: {light, dark}` pair of hex colors on current hosts. Read the saved list before editing: a supplied list replaces its custom items.
The 100-item cap includes restored built-ins. The id `custom` and name `Custom` are reserved for the widget's own style.
Each id equals its name. Start with a letter and use only ASCII letters, digits and `_` (for example `cardLarge`
or `card_large`). Names are unique within a list ignoring case. Keep existing names and locked built-ins.
Built-in radii are `none`, `small`, `medium`, `large` (initially 0, 2, 4, 6 px). Built-in shadows are
`none`, `b100`, `b200`, `b300`, `b400`, `b500`.

Legacy theme definitions use this layout:

```text
brand.colors
  primary:   { light, dark }
  secondary: { light, dark }  # optional
  tertiary:  { light, dark }  # optional

text
  font
  colors.primary:     { light, dark }
  colors.placeholder: { light, dark }  # optional
  colors.disabled:    { light, dark }  # optional

border
  radius: { default, small, large }
  colors.default:  { light, dark }
  colors.weak:     { light, dark }  # optional
  colors.disabled: { light, dark }  # optional

systemStatus.colors
  success: { light, dark }
  error:   { light, dark }  # optional
  warning: { light, dark }  # optional

surface.colors
  appBackground: { light, dark }
  surface1:      { light, dark }
  surface2:      { light, dark }
  surface3:      { light, dark }
```

Theme colors are normally hex values. The saved definition generates ToolJet's semantic `--cc-*` variables at
runtime; do not put CSS variable references inside the theme definition itself.

**A dark app opens in dark mode.** Apps open in light mode unless told otherwise, so when a brief asks for a dark app
(a charcoal or near-black canvas, light text), pass `app_mode: "dark"` with the theme (`manage_theme` create or
`create_app`): the theme's `dark` values then paint the canvas, surfaces, text and borders, and ToolJet's own parts
(tables, inputs, chips) draw for a dark surface. Never paint dark backgrounds by hand on a light-mode app: a
"dark, focused" dashboard (2026-10-10) did, and its tables drew white headers and dark text on the dark cards. A theme
with its dark palette in the `light` values as well also opens in dark mode. A theme with a light canvas in its light slot and
components hard-coded for dark renders dark panels on a pale page, with pale headings on the canvas and dark labels
inside the panels (a gym front-desk build, 2026-09-29).

## The standard theme (applied by default)

`create_app` applies the skill's standard theme, **"ToolJet Modern"**, to a new Visual app by default. A new Code app uses the workspace default unless you pass a theme. It is
created once per workspace (matched by name, from `data/default-theme.json`) and is never set as the workspace
default, so hand-built apps are unaffected. The result of `create_app` reports `theme.mode` and any `theme.warning`;
if the theme could not be created (for example a licence gate on custom themes) the app is on the workspace default
and the handoff should say so.

- Pass `create_app({ theme: "workspace_default" })` when the user wants the workspace default, or an existing theme
  name/id to reuse one, or `theme: { name, definition }` to create (once, by name) and apply a derived theme.
- Never call `set_default`, rename, or delete a theme unless the user asks for exactly that.

## When theming applies

Theme selection must preserve user intent; design freedom is not permission to replace an existing or selected theme.

- **New app** (you call `create_app`, or a host hands you an empty shell with a single blank page): first inspect the current/selected theme and any supplied design system. Preserve a chosen theme, including on
  an empty shell. Only when no theme was selected should you derive or use the fallback below. For an unthemed
  shell, create/reuse the resolved theme with `manage_theme` and apply it with `update_app_settings` before the first phase.
- **Design request on an existing app** (the message is about theme, colours, palette, branding, fonts, corner
  radius, "make it look like a spa", "match our brand"): change the theme and styling as asked, and nothing else.
- **Any other change to an existing app** (pages, components, queries, data, behaviour, text, defects): do not
  create, change or apply a theme, do not touch app settings, and style what you add to match what is already
  there. The app's current theme is the user's decision, not yours.

**Licence gate.** Custom themes are a licensed feature. When `manage_theme` create returns `licensed: false`
(the instance answered HTTP 451), the app stays on the workspace default theme: do not retry under another name
or guess a theme id, build on the default, and repeat the result's `user_message` to the user in the closing
handoff so they know their plan does not include custom themes and that upgrading enables them.

## Resolve the design source before creating or styling the app

Use this precedence:
1. Explicit user requirements and a supplied design system.
2. The app's existing or explicitly selected ToolJet theme; a requested workspace default counts as selected.
3. A recognizable brand identity, when no higher-priority choice supplies it.
4. Use case, industry, audience and working environment. Any request that says what the app is for has one:
   "build a small business CRM" names a use case (customer relationships) and an audience (a small business).
5. ToolJet Modern, only when the user asks for the default or the request names no use case at all (a test app,
   "hello world").

Inspect `get_app_settings` / `list_app_themes` or `manage_theme` list as needed to resolve an existing
choice. Do not replace a selected theme because the industry suggests another colour. When requirements ask
for a branding change, apply that change at the app scope; do not mutate a shared workspace theme unexpectedly.
A theme's mere presence in the workspace is not a request to use it.

A short prompt deserves the same contemporary 2026 quality bar as a detailed one. "Beautiful", "modern" or
"premium" can steer the mood; they are not prerequisites for a well-designed product. Neither a year label
nor a fashionable effect proves good design: relevance, hierarchy, readability and complete states do.

### Derive when there is no selected design source

- **Brand:** use supplied or reliably established colours and identity. Do not invent a logo, tagline or exact
  brand hex. When uncertain, use a conservative inspired palette and describe it as such, or ask for the
  missing brand asset when exact fidelity matters.
- **Context:** infer temperature, density, typography and emphasis from the people and work. A clinic schedule,
  fleet maintenance desk and financial review tool need different information hierarchies, not just different
  button colours. Use domain conventions as clues, not fixed industry-to-colour assignments.
- **Mood/material/place:** use these as supporting cues, not literal rules that override a real brand. A name
  alone is weak evidence. Explain an important assumption briefly so the user can redirect.
- **Fallback:** ToolJet Modern, only when the user asks for it or no use case can be read from the request. A short
  prompt is not a reason to fall back: its use case is still evidence. Do not invent a brand or a customer persona to
  justify a palette; the derivation comes from the work.

Derive the palette rather than choosing a named preset. With no selected theme, decide what should recede
(canvas and supporting surfaces), what needs sustained reading (text and data), and what must stand out
(the next action and meaningful exceptions). Choose literal colours for those roles, then check their
contrast together. Industry is evidence about the work, not a lookup key for a colour.

For example, a hotel night-audit desk needs prolonged readability and visible reconciliation exceptions;
a guest-facing hotel booking flow needs room comparison and a clear reservation action. Neither implies
beige by default. Two tools for the same brand can preserve its palette while using different density,
surface emphasis and hierarchy. These examples explain decisions; they are not additional theme presets.

A short request with no visual identity still gets a derived theme. State the derivation in the design brief in a
line or two: who uses the app, where and for how long, and what must stand out, then the canvas temperature, accent,
density and type that follow. A warehouse floor tool used on a tablet all shift wants high contrast and dense rows; a
personal to-do list wants a calm, roomy page; a compliance tracker wants a sober canvas with strong exception colours.
Blue is allowed when the work points to it; what matters is that the choice follows from the work. Do not rotate
colours simply to make successive apps look different, and do not settle on one favourite palette for every tool:
a fixed menu once put seven of ten apps on the same ink and amber, and an industry lookup put nine of sixteen on
steel or teal.

### Build a coherent theme, not one recoloured button

Use `data/default-theme.json` as the theme-definition schema and fallback, not a mandatory visual starting point.
For a derived design, author related text, borders, surfaces, status colours and radii as a coherent set.
Keep repeated roles on the existing `--cc-*` tokens. Choose warm, cool or neutral surfaces deliberately.
Use `surface1` for cards and `surface2` for contextual regions—not literal white everywhere.
Preserve an existing dark theme; derive and check its actual foreground/background pairs when authoring one.

- Use the brand colour faithfully where contrast allows. For a bright brand, choose readable foregrounds or
  an accessible action shade without discarding the original identity. Soft and saturated colours can appear
  on surfaces and accents when legible; do not insist on white text for every button.
- Keep one dominant accent with deliberate secondary/semantic colours where distinctions matter. Status
  treatments must have readable labels; do not rely on colour alone or make every state the brand colour.
- Check normal text against its actual surface at 4.5:1 or better. Essential control boundaries and focus
  indicators need at least 3:1 against adjacent colours; subtle decorative dividers need not dominate.
  Check chart series and labels against their actual background, especially in dark mode.
- Use a small type scale and spacing/radius hierarchy that fits the task. Staff tools may be dense without
  being austere; customer-facing tools may be expressive without becoming marketing pages.
- The theme accent used for chart literals must be recorded in the design brief; do not invent a CSS token
  for it. Plotly needs literal theme-matched colours where CSS variables are unsupported.

Apply the resolved theme with `create_app({ name, theme: { name, definition } })`, an existing theme
name/id, or `theme: "workspace_default"` as appropriate. Do not silently omit the selected theme and let
the default replace it. Report any license/application warning honestly.

### Identity and emphasis follow the job

For a recognizable named brand, carry its distinctive visual cues into the working UI, not only the
theme definition. In the existing brief, map the chosen identity to visible roles such as an orientation
surface, section emphasis, selection treatment or primary action. Implement those roles with the resolved
tokens and reuse them across pages; layouts still follow each page's job. A branded name plus a lone
coloured button is insufficient when the defining identity is otherwise absent.

If a secondary colour is important to recognition, give it a restrained visible role rather than leaving
it unused in settings. Not every palette colour must appear, and no banner, KPI, logo or fixed surface
count is required. Preserve neutral reading areas, contrast, semantic status colours and selected-theme
precedence. Do not invent brand assets or recolour unrelated existing pages to satisfy this check.

Translate identity into hierarchy and interaction emphasis, not just a colour swap. Decide where orientation
is needed, what must be compared simultaneously, and what can wait until a record is selected. Let these
needs determine header prominence, region proportions, grouping and density; no named composition is required.
Use read-only Html when it improves comprehension, while keeping actual controls, charts and tables native.

Do not add filler statistics,
fictional trends, fabricated brand assets or unsupported workflows to make the app look finished.
Reuse visual roles across pages while allowing each page's layout to fit its job. A form may need no KPIs;
an analytical dashboard may need trends the user did not explicitly name.

The standard theme's tokens, for reference when choosing literal colours that must match it:

| Role | Light | Dark |
| --- | --- | --- |
| Primary (`--cc-primary-brand`) | `#2563EB` | `#3B82F6` |
| Text (`--cc-primary-text`) | `#111827` | `#F9FAFB` |
| Muted text (`--cc-placeholder-text`) | `#6B7280` | `#9CA3AF` |
| Border (`--cc-default-border`) / weak (`--cc-weak-border`) | `#E5E7EB` / `#F3F4F6` | `#374151` / `#1F2937` |
| App background (`--cc-appBackground-surface`) | `#F9FAFB` | `#111827` |
| Surface 1 (`--cc-surface1-surface`, cards, modals) / Surface 2 (`--cc-surface2-surface`, tinted panels) | `#FFFFFF` / `#F3F4F6` | `#1F2937` / `#111827` |
| Success / warning / error (`--cc-success-systemStatus`, `--cc-error-systemStatus`) | `#16A34A` / `#D97706` / `#DC2626` | `#4ADE80` / `#FBBF24` / `#F87171` |
| Radius default / small / large | 8 / 6 / 12 | |

The theme's `text.font` is advisory: ToolJet instances render their configured UI font regardless.

## Styling components with a selected theme

When an app has a selected theme, preserve token-backed component defaults and use existing semantic variables for
repeated visual roles. Common tokens include:

- `var(--cc-primary-brand)`
- `var(--cc-primary-text)`
- `var(--cc-placeholder-text)`
- `var(--cc-default-border)`
- `var(--cc-weak-border)`
- `var(--cc-error-systemStatus)`
- `var(--cc-appBackground-surface)`
- `var(--cc-surface1-surface)`

Pass these as raw style values, for example
`styles.backgroundColor.value = "var(--cc-surface1-surface)"`; do not wrap them in `{{...}}` and do not invent
token names. Literal hex or RGB values remain appropriate for deliberate one-off accents, chart series, or contrast
corrections when no semantic token fits. Repeated foundational colors should remain token-backed so theme and
light/dark changes continue to propagate.

For v2 visual widgets, inspect the component catalog's style keys with `themeTokens`. Set the listed selector
to the theme item's id (for example `styles.borderRadiusStyle.value = "medium"`), or `"custom"` to use the
widget's literal value. Keep the literal fallback for older hosts. Some inputs use `fieldBorderRadiusStyle`;
Chat uses `boxShadowContainerStyle`. The MCP routes canvas shadows to the widget's general styles.

In v2 bindings use `{{globals.theme.colors.brand.primary.current}}`, `{{globals.theme.borderRadius.medium.value}}`
and `{{globals.theme.shadows.b300.value}}`. The current mode is `globals.theme.mode` (legacy alias `name`);
`themeName` is the theme's display name. Use `var(--cc-on-primary-brand)` for automatic text contrast on
the brand colour. Use `var(--cc-onSolid-text)` only when the user explicitly requests On solid.
In CSS, use `var(--cc-border-radius-medium, 4px)` or `var(--cc-box-shadow-b300, none)`.

In React Code mode, use `bg-primary text-primary-foreground` on primary buttons.
Prefer Tailwind tokens such as `bg-primary`, `text-muted-foreground`, `bg-page` and `border-border` for opacity
and variants. For other theme colours use `tj-color-<group>-<token>` for text, `tj-bg-<group>-<token>` for backgrounds
and `tj-border-<group>-<token>` for borders. Examples include `tj-bg-brand-secondary` and `tj-bg-surface-surface3`.
Primary button text automatically contrasts with the brand. Use `tj-color-text-onSolid` only when explicitly requested.
Keep `hover:` and `md:` off `tj-*` classes. The case-sensitive keys are
`brand-primary`, `brand-secondary`, `brand-tertiary`, `text-primary`, `text-placeholder`, `text-onSolid`,
`surface-appBackground`, `surface-surface1`, `surface-surface2`, `surface-surface3`, `border-default`, `border-weak`,
`systemStatus-success`, `systemStatus-error`, `systemStatus-warning`.
Use `tj-rounded-<id>` and `tj-shadow-<id>` with exact ids from the selected v2 theme, or their
`var(--tj-rounded-<id>)` and `var(--tj-shadow-<id>)` forms inside CSS. Visual widgets use `--cc-*` and `globals.theme.*`. The `tj-*` theme classes live in the React frame.
Wire Ant Design and MUI through `useToolJetTheme()`.
