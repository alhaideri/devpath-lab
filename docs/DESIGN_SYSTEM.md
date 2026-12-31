# Design system

## Idea

Learning paths are drawn like a transit map. Each path is a **line**, each lesson a **stop** and each level a **zone**. The map on the landing page is the real navigation: every stop leads to its lesson and shows whether it is completed.

Three rules follow from this idea:

1. A strong colour always means a learning path. Everything else is neutral.
2. Yellow means "you are here": the next stop, the current lesson, earned badges and the focus ring in dark areas.
3. Colour never carries meaning alone. Lines have a letter, completed stops have a hidden or visible text.

## Colours

The tokens are in [`base.css`](../site/assets/css/base.css) and use `light-dark()`, so each colour is defined once for both themes.

| Token | Light | Dark | Use |
|---|---|---|---|
| `--ground` | `#ffffff` | `#141618` | Page |
| `--panel` | `#f2f4f3` | `#1d2023` | Sidebar, summaries |
| `--ink` | `#15181a` | `#eceeed` | Text |
| `--muted` | `#565e63` | `#a5adb1` | Secondary text |
| `--signal` | `#ffd447` | `#ffd447` | "You are here", always with dark text |
| `--html-line` | `#b23411` | `#ff9168` | HTML |
| `--css-line` | `#1763c0` | `#78b4ff` | CSS |
| `--php-line` | `#6746bd` | `#b9a4ff` | PHP |
| `--linux-line` | `#1a7446` | `#62cf97` | Linux and Bash |

Text reaches a contrast of at least 4.5:1 on all three backgrounds and in both themes. `tests/site.test.js` calculates this from the CSS file.

## Type

| Role | Fonts |
|---|---|
| Display | Bahnschrift, DIN Alternate and similar condensed faces, as on station signs |
| Text | The interface font of the system |
| Code | Cascadia Code, SF Mono, Menlo, Consolas |

All fonts are already on the visitor's device. Nothing is downloaded, and text never jumps. The appearance differs slightly between operating systems.

## Layout

- From 1080 pixels the sidebar is always visible. Below that it opens as a native `popover`.
- Text lines are at most about 70 characters long. Tools use the full width.
- Corners have a radius of 8 pixels. Depth comes from borders and background colours, not from shadows.

## Movement

Movement is short and confirms an action: a stop grows, a message appears. With `prefers-reduced-motion` it is switched off.

## Accessibility

- Every page has one `h1`, landmarks, a skip link and a visible focus.
- Native elements come first: `details`, `dialog`, `popover`, `progress`, `select`.
- The Tab key indents in the editors and completes names in the terminal. Escape followed by Tab always leads out, and a note says so.
- Results are announced through status regions.

## Language

Short sentences and common words. Buttons say what happens ("Check answers"). Error messages say what to do next.
