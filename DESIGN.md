# OpenCode Bridge — Design System

Source of truth for the Bridge's visual world. The code's source of truth is
`renderer/styles.css` (tokens) + `renderer/appearance.js` (looks); this file is the *why*.

## Product

**What it is.** A desktop companion that pairs a phone to a running OpenCode session.
One scan, one live link, five-minute refresh.

**Surface mode.** `Operate` — the user completes a task. Scanability, consistency and the
real usage scene outrank expression.

**Audience.** A developer at their desk, phone in one hand. Sessions are short and
repetitive: the hundredth pairing must feel as certain as the first.

**The one thing that matters.** The QR code must be unmissable, and the user must always
know whether the link is live. Everything else supports that.

## The world: Graphite & Amber

Drawn like a piece of equipment. Flat warm ground, one amber accent, hairline rules,
sharp radii, no glow, no glass, no gradient, no neon. The references are real
developer-tool sites with the same discipline — Arweave (mono headlines on warm paper,
one orange accent) and E2b (stark grayscale geometry, IBM Plex Mono, a single warm
accent) — not the dark-cyan-glow SaaS default this app used to wear.

The mascot (a black face with two lit eyes) is the only illustration in the product.

**Two moods, one system.** `Graphite` (dark, default) and `Paper` (light) differ only in
values — never in layout, copy or interaction.

## Colour

Graphite — ground `#17150f`, surface `#1d1a14`, raised `#232019`, line `#2e2a21`,
hairline `#403a2d`, text `#ece5d5`, muted `#a49b87`, faint `#7d7462`, amber `#e3a53c`
on ink `#1b1508`. Status: olive `#8ba06a`, amber `#e3a53c`, terracotta `#c2694f`.

Paper — ground `#f2eee3`, surface `#f8f5ec`, raised `#fdfbf5`, line `#e0dacb`, hairline
`#cdc5b1`, text `#1a1712`, muted `#6b6356`, faint `#8b8375`, amber `#96620f` (deepened so
it clears 4.5:1 on paper). Status: `#5d7141`, `#96620f`, `#a8482c`.

**Rules.** One accent, used sparingly. Secondary text is tinted from the foreground hue,
never a neutral grey. Body and functional text ≥ 4.5:1 in both moods, measured against
the composited background. Depth comes from real offset shadows and hairlines — never a
coloured halo.

## Typography

| Role | Face | Size | Weight | Tracking |
|---|---|---|---|---|
| Wordmark | JetBrains Mono | 20px | 800 | 0.02em |
| Panel titles | JetBrains Mono | 13px | 600 | 0.01em |
| Labels / buttons / tabs | JetBrains Mono | 11–12px | 600–700 | 0.10–0.12em, uppercase |
| Body | IBM Plex Sans | 13–14px | 400–600 | 0–0.02em |
| Codes, timestamps, data | JetBrains Mono | 12px | 400–600 | 0.08–0.1em |

Mono carries labels, codes and data; **body prose is always a humanist sans**. Section
titles are plain lowercase with a hairline rule under them — no numbers, no eyebrows, no
gradient text.

## Spacing & shape

4/8 rhythm: 4 (micro gaps), 8 (tight groups), 12 (inside components), 16 (between
components), 20 (panel padding), 24 (page gutters). Radii are sharp because this is
equipment, not a toy: 10 panel, 6 control, 4 chip and tag.

## Motion

Timing: instant 90ms, fast 150ms, base 240ms, deliberate 420ms. Easing:
`cubic-bezier(.2,.8,.2,1)` for UI steps, `cubic-bezier(.16,1,.3,1)` for arrivals. One
curve, no bounce, no overshoot. Transform and opacity only.

The authored moment is the **lock-on**: when a code goes live the four brackets converge
on the QR; when the phone answers, they go green and one ring expands. The tab indicator
slides by transform alone. Everything else is feedback — press, copy-confirm, selection.

Budget: one celebratory moment per view, one ambient loop at a time, reduced motion drops
travel and keeps state.

## Components

- **Channel card** — tag (CF/OT/LN), name, one line of consequence, status dot. Selected:
  amber hairline border, amber tag, tinted surface. Hover lifts 2px (fine pointers only).
- **Scan bay** — the hero. Hairline viewfinder brackets, the QR card, the scan beam.
  In the dark mood the mascot is ghosted above the caption (screen-blended, so only its
  lit eyes read); paper stays clean, and the caption sits under it.
- **Signal glyph** — the service state, drawn not labelled: four bars that sit still when
  online, run while a code is minting or the app is still probing, lie flat when the
  service is gone. The port belongs in the wire log, not the top bar.
- **Status readout** — mono, uppercase, next to the signal glyph.
- **Views** — `pair` (channels + scan bay) and `log` (the full wire log), switched by a
  two-tab control whose indicator slides between them.
- **Appearance menu** — Graphite / Paper, swatch previews, `role=menu` with
  `menuitemradio`; arrows move, Enter picks, Escape returns focus to the trigger.

## Rules that keep it honest

1. The QR is the largest thing on screen. Nothing competes with it.
2. Every state is legible without motion: idle, minting, live, paired, blocked.
3. The mascot is the only illustration, and it never repeats decoratively.
4. Two type families per mood; mono is for labels and data, not prose.
5. Moods change values only — never layout, copy or the interaction model.
6. One accent, one button style, one card style, one radius scale.
