# FORGE design notes

Design pass of 14 Dec 2026, after Anthropic's frontend-design skill and the Hallmark v2 floor (app-screen scope, custom direction). Read this before changing the look.

## Direction

A one-person smithy for a body: soot, iron, heat. The screens are tools you use daily, so they stay quiet and dense. There is one memorable thing, and only one.

**Signature: the heat scale.** Every progress bar and ring fills from dull cherry through orange to white-hot straw, like steel coming up to temperature. A bar is only white-hot when it is nearly full. Gradients appear nowhere else.

## Tokens (styles.css :root)

| Token | Value | Role |
|---|---|---|
| `--bg` soot | #14120f | page |
| `--panel` iron | #1e1b17 | cards; `--panel2` #26231e for tiles and controls |
| `--line` scale | #34302a | hairlines |
| `--text` ash | #ede7dd | text; `--text2` slag #b0a798, `--text3` clinker #9b917f (4.5:1 or better on panels) |
| `--a1` ember | #ff6a2b | primary action, current selection. Unlockable themes swap a1/a2. |
| `--a2` straw | #f0b94a | XP, level, rewards, focus ring |
| `--heat` | cherry to white-hot | progress only (`bar()`, `ring()` via `heatAt()`) |

Type: body is the system humanist sans at 16px. Display (`--font-d`) is an industrial DIN (Bahnschrift on Windows, DIN on Apple, Roboto Condensed on Android) for h1, h2, hero titles and the level badge only; data stays in the body face with tabular figures. No web fonts (CSP and offline).

Radius per nesting level: hero 16, card 14, tile and control 10, button 10 (sm 8), chip 6.

## Rules

- No eyebrow labels above headings. A heading comes first; context sits under it in `.meta`. `.up` is only a group heading inside a card (store sections, muscle groups).
- No middle-dot strings: join meta with commas or write a sentence.
- No drop shadows, glows, background washes or gradient text. Elevation is a lighter surface plus a hairline.
- Accent marks the primary action, the current selection and state. Nothing decorative.
- Motion is state only: bars move with `transform`, view change is a 160 ms fade, all off under reduced motion.
- Every interactive element shows a straw focus ring on keyboard focus.
- No card inside a card: lists inside cards are rows, not tiles.
