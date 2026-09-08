# HELIX Agent Instructions

This file contains project-wide AI agent instructions, repository constraints, and architecture rules.

---

## Frontend

When working on Frontend code, read `docs/development/frontend/frontend.md` and follow the feature-based structure before creating or moving any file.

Key rules:
- Pages belong inside their feature (`features/<feature>/pages/`), not in `src/pages/`.
- `shared/` contains only generic technical utilities — no business logic, no feature-specific types.
- `components/` global is only for components reused across multiple features.
- Do not create empty folders — only create directories when there is actual code to place in them.
