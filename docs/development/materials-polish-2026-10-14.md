# Materials follow-up — 2026-10-14

The user explicitly authorized finishing and pushing the local changes previously excluded from PR #68. This follow-up keeps the current feature architecture, routes, API authorization and brand. No application schema migration or storage-bucket configuration change.

## Implementation

- Class and Session Materials share a responsive `MaterialTable`: labeled rows below the wide-workspace breakpoint and a table above it. File type icons/badges are shared with the library. Long names/descriptions remain readable; date and actions no longer overlap. Preview/remove targets are at least 36px.
- Material library folder rename/delete and preview/delete controls use readable text, defined tokens, and reachable touch targets. Folder and upload dialogs retain form data when the backdrop is clicked.
- Class Assignments retains its existing handlers and paged session selection, with a consistent responsive header and singular/plural totals.
- Inter is self-hosted with `@fontsource/inter` (400/500/600/700, including Vietnamese), with one `--app-font` token shared by CSS and Tailwind. No Google Fonts request is required. Existing blue/orange brand colors are retained; no dark mode is added.
- Preview opens the blank tab during the user gesture, before awaiting the authorized URL. Blocked popups and denied/invalid URLs report failure; failed access closes the blank tab.
- Static route rendering now handles Modal without a DOM; browser rendering still uses the same portal and focus trap. Busy library dialogs cannot be dismissed via their close button. Removed dialog triggers have a main-content focus fallback.

### Real download defect and fix

The initial acceptance run uploaded to real R2 and read identical bytes from Node, but the actual browser Download timed out. A subsequent request with the acceptance web Origin confirmed no `Access-Control-Allow-Origin` response header for that Origin. Browser fetch/blob was therefore unsuitable for that test origin; this is not a claim about every production origin.

`GET /api/materials/{id}/access-url?download=true` now mints a short-lived signed attachment URL **after the existing scope authorization**. Default preview behavior is unchanged; external Link materials still return their URL. Storage signs `Content-Disposition: attachment` with a safe ASCII fallback and UTF-8 filename, stripping control/path characters. File extensions follow the validated Pdf/Docx/MP4 contract. Browser navigation downloads directly from storage, without bucket CORS, API token leakage, or buffering through backend RAM.

The SDK's response-header override is documented by [AWS](https://docs.aws.amazon.com/sdkfornet/v4/apidocs/items/S3/TResponseHeaderOverrides.html); R2 signed download behavior was verified against the configured cloud service, not inferred solely from documentation.

## Verification

- Backend full suite: **1481 passed, 0 failed** (including four new authorization/signing tests).
- Frontend typecheck, lint, build, targeted Prettier and static route rendering: passed.
- Material utility tests: **7/7**, covering filenames, unsafe URLs, no fetch/buffering, cleanup, synchronous popup opening, blocked popup and denied/unsafe navigation.
- Existing braces mitigation/security tests: **22/22**.
- Class regression: **13 routed page/tab cases × six widths** (375/768/1024/1280/1440/1920), plus 54-step sweeps. Four formats and long names/descriptions exercised with synthetic API data. Added action-cell containment assertions, not only body-overflow assertions.
- Header navigation: five roles × nine widths; header/assignment regression: six widths. Synthetic API data, not cloud acceptance.
- Final real cloud acceptance: **7 checks passed, errors empty, mocked requests 0**. Real auth/scopes; 10 route/tab cases × six widths; browser PDF upload/reload/download byte equality and correct extension; actual preview popup; session attach/download/remove; personal folder create/rename/upload/preview/file delete/empty-folder delete with reload; schedule persist/stale-version 409. The harness uses unique disposable PostgreSQL records and R2 keys; no production records or bucket policy changes. Every failed attempt also completed owned-resource cleanup.
- One new personal-library test initially used an exact required-field label without its `*`; its selector was corrected to match the existing accessible Field label, not by weakening application validation.

## Probe accounting and boundaries

Evon ui-ux guided component reuse, contrast/target checks, narrow layouts and self-hosted font handling. Its actual probe was run using a machine-local authentication adapter against the disposable API, at six widths plus a sweep. The adapter only logs into generated test accounts; it does not mock API responses. Both narrow and desktop screenshots were inspected; final nonempty synthetic screenshots were inspected after the action-column fix.

The final Class probe produced **23 P codes**, all accounted for below. None concerns material-title clipping, material-action target size or body overflow in the completed component. This does **not** claim a globally clean shell probe.

| Codes | Disposition |
| --- | --- |
| P1–P5 | Avatar/mobile-nav layer contrast readings do not match the visibly painted surfaces; these shell/auto-open-layer readings are not used as proof of a Materials contrast defect. Existing real-browser header checks passed. |
| P6–P9, P23 | Tailwind-v4 motion heuristic applied to existing Tailwind-v3 header/menu transform code. The actual header hover/keyboard/Escape/geometry regression passed. No v4 migration was made. |
| P10 | Decorative breadcrumb slash uses an inherited low-contrast token outside the material content. Not silently counted as a repaired text-information defect. |
| P11–P17 | Existing shell/shared-button hover readings, including readings taken while an auto-opened navigation layer covers the controls. Brand/hover behavior is retained; no global Button rewrite. |
| P18–P19 | Auto-opened header-menu follower-position readings. Kept as probe observations; actual stable-header geometry regression passed, so no new shell behavior is inferred from those readings alone. |
| P20–P22 | Weak/subtle inherited menu/Sync/From-library hover (Gu), retained with the current brand. Not claimed fixed. |

The 26px Class-switch trigger is outside these changed material controls; the probe labels it above the defect floor, and it was not enlarged as part of this follow-up.

The aggregate quality audit still reports **50 existing findings** in untouched import/assessment/student files. Dependency audit reports **8 existing dependency findings**; braces has the repository's tested mitigation. Existing Pkcs advisories and the monitoring chunk >500kB warning remain. No `npm audit fix --force`, unrelated module rewrite or claim that `npm test` is entirely green.

This is scoped application verification, not a production deployment/reverse-proxy/load certification. Local test artifacts and generated credentials remain outside the repository. The historical attendance plan is preserved as history rather than rewritten into an unverified completion claim.
