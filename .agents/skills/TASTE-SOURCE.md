# TasteSkill in HELIX

Source: https://github.com/Leonxlnx/taste-skill
Website: https://www.tasteskill.dev/
Pinned upstream commit: ce26fc25c0e5e8cab638f883de62d9a86ee5e45b
Installed on: 2026-09-30
License: MIT (see TASTE-LICENSE.txt).

Installed with the Codex skill-installer into this repository, not globally:

- `design-taste-frontend/SKILL.md`: upstream `skills/taste-skill` (v2 experimental).
- `redesign-existing-projects/SKILL.md`: upstream `skills/redesign-skill`.

## Application to the exercise module

Read the selected SKILL.md fully before applying it. The main TasteSkill explicitly
excludes multi-step product forms and dashboards; use the redesign skill for the
existing assignment/import/editor screens. Do not treat marketing-page rules as
requirements for this educational application.

User constraints and root AGENTS.md take precedence:

- Only Hào's assignment/exercise module is in scope. Do not modify teammates'
  modules or shared UI without explicit approval.
- Optimize for older teachers: legible labels, predictable layout, large targets,
  concise copy, few decisions and a clear primary action.
- Preserve English UI, HELIX branding, existing React/Tailwind 3/Lucide components,
  routes, permissions, validation, grading and publication rules.
- No framework migration, new animation/icon/font dependencies, decorative photos,
  fabricated data, dark-mode rollout or global restyling just to satisfy a skill.
- Audit the actual screens first; use existing mocked browser regressions plus
  visual inspection at desktop/mobile widths. State what was and was not tested.

Installing these instructions does not itself redesign or validate the interface.
