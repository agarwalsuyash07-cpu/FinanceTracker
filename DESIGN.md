---
name: FinanceTracker
description: A conductor's ticket roll for sorting one person's payments, one punch at a time.
colors:
  satchel: "#1a1512"
  rack: "#26201b"
  seam: "#3a3129"
  paper: "#f3eadf"
  muted: "#b5a797"
  dim: "#9a8c7d"
  ink: "#1a1512"
  ink-soft: "#6b5d50"
  credit-ink: "#1e6b35"
  alert: "#ff6f61"
  ticket-food: "#f6a9b6"
  ticket-groceries: "#9be0a0"
  ticket-transport: "#f6e27a"
  ticket-shopping: "#9cc8f0"
  ticket-subscriptions: "#b9b6f5"
  ticket-bills: "#f5b97a"
  ticket-entertainment: "#f28b82"
  ticket-education: "#86dccf"
  ticket-health: "#d4e38a"
  ticket-travel: "#e8cfa8"
  ticket-gifts: "#efa8e8"
  ticket-other: "#cfc6ba"
typography:
  amount:
    fontFamily: "Sofia Sans Condensed Variable, Sofia Sans Variable, sans-serif"
    fontSize: "64px"
    fontWeight: 800
    lineHeight: 1
    letterSpacing: "-0.02em"
    fontFeature: "tnum"
  headline:
    fontFamily: "Sofia Sans Variable, system-ui, sans-serif"
    fontSize: "28px"
    fontWeight: 700
    lineHeight: 1.25
  title:
    fontFamily: "Sofia Sans Variable, system-ui, sans-serif"
    fontSize: "20px"
    fontWeight: 700
    lineHeight: 1.25
  body:
    fontFamily: "Sofia Sans Variable, system-ui, sans-serif"
    fontSize: "16px"
    fontWeight: 400
    fontFeature: "tnum"
  label:
    fontFamily: "Sofia Sans Variable, system-ui, sans-serif"
    fontSize: "14px"
    fontWeight: 600
  chip-name:
    fontFamily: "Sofia Sans Condensed Variable, Sofia Sans Variable, sans-serif"
    fontSize: "16px"
    fontWeight: 600
    lineHeight: 1.25
rounded:
  ticket: "6px"
  field: "12px"
  stub: "16px"
  pill: "9999px"
spacing:
  gutter: "16px"
  stub-inline: "20px"
  grid-gap: "8px"
  touch-min: "44px"
components:
  button-primary:
    backgroundColor: "{colors.paper}"
    textColor: "{colors.ink}"
    typography: "{typography.title}"
    rounded: "{rounded.field}"
    height: "56px"
  button-primary-disabled:
    backgroundColor: "{colors.rack}"
    textColor: "{colors.dim}"
  button-secondary:
    backgroundColor: "{colors.rack}"
    textColor: "{colors.paper}"
    rounded: "{rounded.field}"
    padding: "0 16px"
    height: "48px"
  toggle-chip:
    textColor: "{colors.muted}"
    typography: "{typography.label}"
    rounded: "{rounded.pill}"
    padding: "0 16px"
    height: "44px"
  toggle-chip-on:
    textColor: "{colors.paper}"
  input-field:
    backgroundColor: "{colors.rack}"
    textColor: "{colors.paper}"
    rounded: "{rounded.field}"
    padding: "0 16px"
    height: "48px"
  ticket-chip:
    textColor: "{colors.ink}"
    typography: "{typography.chip-name}"
    rounded: "{rounded.ticket}"
    padding: "0 12px"
    height: "56px"
  paper-stub:
    backgroundColor: "{colors.paper}"
    textColor: "{colors.ink}"
    rounded: "{rounded.stub}"
    padding: "24px 20px 20px"
  tab-bar:
    backgroundColor: "{colors.satchel}"
    textColor: "{colors.dim}"
    height: "64px"
---

# Design System: FinanceTracker

## Overview

**Creative North Star: "The Conductor's Ticket Roll"**

A bus conductor's satchel, opened at night. The ground is warm leather-dark, the tray is a tin rack, and the only bright things are paper: the stub in hand and twelve colour-coded fare tickets. Confirming a payment punches its ticket. The app is dark-only, mobile-first (390px, one thumb), and dense the way a working tool is dense, with nothing to admire and everything within reach.

Paper is the light source. Depth comes from paper sitting on a dark ground, never from shadow, gradient, glass, or glow. Numbers are printed like fares: heavy condensed numerals, paise raised and small.

**Key Characteristics:**
- Warm near-black ground, paper-cream foreground, twelve light ticket colours reserved for categories.
- Ticket silhouettes made with CSS masks: notched short edges on chips, a perforated top edge on stubs.
- Sofia Sans for words, Sofia Sans Condensed for money, tabular figures everywhere.
- One signature motion, the punch; everything else is instant or a 150ms press.

## Colors

Warm, low-chroma darks carrying one cream paper and a strictly fenced set of category colours.

### Primary
- **Ticket Paper** (paper): the stub background, primary buttons, toast, inbox badge, and every focus, caret, and selection mark. The single accent of the UI.

### Tertiary (category tickets)
- **The twelve fare tickets** (ticket-food through ticket-other): one light paper colour per seeded category, mapped in `web/src/lib/tickets.ts`; unknown or new categories fall back to ticket-other. All are light enough that ink text holds at least 7:1.

### Neutral
- **Satchel** (satchel): app ground, tab bar, sheet ground, sticky day headers, and the punched hole.
- **Tin Rack** (rack): input fields, keypad keys, secondary buttons, skeletons, pressed rows.
- **Seam** (seam): 1px borders on fields, toggles, list dividers, tab bar top edge.
- **Muted Kraft** (muted) and **Dim Kraft** (dim): secondary and tertiary text on dark; dim also carries placeholders and inactive tabs.
- **Ink** (ink) and **Soft Ink** (ink-soft): text printed on paper; ink-soft is meta lines and the empty-amount placeholder on the stub.

### Semantic
- **Credit Green** (credit-ink): incoming amounts, on paper only.
- **Signal Coral** (alert): errors, invalid field borders, destructive text.

### Named Rules
**The Ticket Exclusivity Rule.** The twelve ticket hexes mean "category" and nothing else. Never use one for credit, focus, selection, badges, status, or decoration. Credit is credit-ink, focus/caret/selection/badge is paper, error is alert.

**The Paper Is Light Rule.** Only paper-coloured surfaces (stub, ticket chips, primary button, toast) are bright. Text on them is ink; text on dark is paper, muted, or dim.

## Typography

**Body Font:** Sofia Sans Variable (with system-ui), self-hosted via @fontsource-variable.
**Numeral Font:** Sofia Sans Condensed Variable (with Sofia Sans Variable), self-hosted via @fontsource-variable.

**Character:** A friendly humanist sans for words; its condensed sibling, heavy, for anything you pay.

### Hierarchy
- **Amount** (800, 64px, 1, -0.02em): the stub's fare. Rupee sign at 700; paise at 0.38em, 700, raised 0.9em.
- **Headline** (700, 28px, 1.25): one screen title per tab, with a condensed 22px dim count beside Inbox.
- **Title** (700, 20px): payee on the stub, sheet titles; 17px 700 for primary button labels.
- **Body** (400, 16px): fields and list payees (16px 600). Inputs never below 16px.
- **Label** (600, 13-14px): field labels, toggles, meta lines, day headers. Sentence case, no tracking.
- **Numerals in lists** (condensed 700, 17-22px): row amounts, day totals, monthly spend.

### Named Rules
**The Fare Print Rule.** Every money value uses the condensed face with tabular figures; words never do, except category names on ticket chips.

## Layout

Single column, 16px gutters, built for 390px wide. Each tab is a full-height flex column: title at top, working content in the middle, the decision zone (ticket grid, keypad, save) pinned to the bottom above a fixed 64px tab bar that respects the safe-area inset. Grids are 3 across with 8px gaps (ticket chips, keypad). Every interactive target is at least 44px tall; primary actions are 56px. Bottom sheets rise from the base edge, max 92dvh.

## Elevation & Depth

Flat. No box-shadows anywhere. Depth is tonal: satchel ground, rack for fields and controls, paper for the thing you act on. The edit sheet separates by a seam top border and a 60% black backdrop; the toast and tab bar sit on z-index alone.

**The Paper Over Leather Rule.** Lift is expressed by lightness, never shadow, gradient, blur, or glow.

## Shapes

Two masked silhouettes carry the world. Ticket chips have 6px half-circle notches cut into both short edges (radial-gradient mask, rounded 6px). The paper stub has a perforated top edge (5px bites every 14px) and 16px rounded bottom corners. Fields and buttons use 12px corners; toggles are full pills; the category swatch in list rows is a 14x24px tab at 3px.

## Components

### Buttons
- **Primary:** paper on ink, 12px corners, 56px tall, full width. Disabled drops to rack with dim text.
- **Secondary:** rack fill, paper text, 48px (Half, Third). Text buttons (Later, Cancel, Sign out) are bare 600-weight text at 44px min.
- **Destructive:** alert-coloured text, two-tap arm ("Tap again to delete").

### Toggle chips
- Seam-bordered pills, muted text; pressed state switches border and text to paper. No fill.

### Inputs / Fields
- Rack fill, 1px seam border, 12px corners, 48px (44px for search and selects), 16px text, dim placeholder. Invalid swaps the border to alert. Checkboxes use paper as the accent colour.

### Navigation
- Fixed three-tab bar on satchel with a seam top edge: authored SVG icon (24px box, 1.75 stroke, round caps) over a 12px 600 label. Inactive dim, current paper. Inbox carries a paper count badge in condensed numerals.

### Ticket chip (signature)
- Category fill from the ticket map, notched mask, 56px tall, emoji (13px) over condensed 600 name in ink. Press scales to 0.96 over 150ms ease-out.

### Paper stub (signature)
- Perforated paper card holding "Paid to"/"Received from", payee, Amount, and account/time meta in ink-soft. Credit amounts in credit-ink.
- **The punch:** tapping a ticket scales a 28px satchel disc in at the stub's top-right (200ms ease-out, reads as a hole) while the stub tints to that ticket's colour; after 320ms the next stub rises 16px into place (240ms, cubic-bezier(0.16, 1, 0.3, 1)). Reduced motion zeroes all durations, so the swap is instant.

## Do's and Don'ts

### Do:
- **Do** reserve the twelve ticket colours for categories, and add a new category's colour to the ticket map rather than inline.
- **Do** put money in the condensed face, 700-800, tabular, with small raised paise on hero amounts.
- **Do** use paper (2px outline, 2px offset) for every focus ring, and paper for caret and selection.
- **Do** keep decisions in the bottom thumb zone and every target at least 44px.
- **Do** draw UI icons as inline SVG at 1.75 stroke with round caps; category emoji are user data, shown only inside category contexts.

### Don't:
- **Don't** use a ticket colour for credit, status, focus, badges, or decoration.
- **Don't** add shadows, gradients, glass, blur, or glow; depth is paper on dark.
- **Don't** set money in the regular Sofia Sans, or words in the condensed face outside ticket chips.
- **Don't** add motion beyond the punch, the stub rise, and the 150ms press, and never bypass the reduced-motion rule.
- **Don't** use emoji as UI icons.
