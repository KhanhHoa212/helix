# HELIX UI decisions

## Design direction

HELIX should feel like a calm, credible learning environment with editorial
hierarchy, clear academic utility, and a recognizable visual rhythm. The
product must not become a generic grid of equal dashboard cards.

## System choices

- **Color:** navy carries focus and primary actions; blue and cyan carry
  navigation and information; green confirms progress; warm accents identify
  time-sensitive details. Color never replaces a text label.
- **Layout:** operational pages use a wide grid while reading and form content
  stays narrower. Mobile prioritizes the next action instead of merely stacking
  desktop content.
- **Surfaces:** panels group a decision or task. Nested decorative cards and
  unnecessary shadows are avoided.
- **Typography:** compact display headings establish orientation, small
  uppercase metadata supplies context, and body copy stays concise.
- **Identity:** the three-bar HELIX marker is used sparingly as a progress and
  identity motif.
- **Motion:** interaction feedback is brief and purposeful and respects
  reduced-motion preferences.
- **Components:** buttons, fields, status badges, progress, navigation, async
  states, dialogs, and focus behavior are shared primitives.

## Styling architecture

- Tailwind CSS owns design tokens and reusable primitive utilities.
- Semantic class hooks remain on feature layouts where later role-specific and
  responsive composition depends on them.
- The component stylesheet is retained for complex selectors, pseudo-elements,
  artwork, and exact responsive compositions that cannot be safely expressed as
  isolated utilities without making page markup harder to maintain.
- Visual regression is the migration gate. A styling change is accepted only
  when all reference routes remain within the configured pixel threshold.

## Patterns intentionally avoided

- Equal-height grids of generic course cards.
- Oversized welcome content that hides the primary action below the fold.
- Dashboard metrics shown before a learner knows what to do next.
- Duplicate controls that lead to the same workflow.
- Placeholder images used only as filler.
- Browser-native alert, confirm, and prompt dialogs.
