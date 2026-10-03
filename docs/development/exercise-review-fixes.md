# Review fixes — 2026-09-30

## Fixed and verified

- Formatted answer/explanation labels are matched independently of underline markup. `Answer: B`, underlined labels, `Correct answer is B.` and `Đáp án là B` are private answer boundaries; invalid keys stay unapproved rather than entering choices.
- Word character/paragraph/default run properties resolve underline/highlight through bounded style inheritance; direct overrides win. Cycles/missing referenced styles are rejected. Formatted reading headings split contexts correctly. Unsupported formatting on question numbers is rejected instead of silently merging questions.
- Class duplication loads interactive exercises, copies private source and page images to independent keys, preserves teacher-edited draft/questions/keys, clears review and approval, and requires review in the new class. Pending/failed imports block assignment copying before the transaction. Copy failures clean only newly created storage objects.
- Mentor editor remains mounted on failed refetch/version changes; saves use the version originally loaded, preventing silent overwrite of another editor. Explicit reload confirms before discarding dirty work. A failed reload preserves local input. Browser mock checks cover failed reload, reconnect/version update and confirmed reload.
- ExerciseAccess maps concurrency exceptions, not every DB update failure, to conflict. Infrastructure handles the two known exercise unique-index collisions; other DB failures retain their actual error category. Import cleanup still runs on failure.

## Verification

- Backend: **665 unit tests passed** (651 baseline after develop merge).
- Frontend: **10 pure unit tests passed**, TypeScript, targeted editor ESLint, production build and diff check passed.
- Original review repros rerun: answer lines no longer appear in choice D; inherited underline returns `<u>important</u>`.
- Nine original DOCX rerun: **5 accepted / 3 source-label errors rejected / 1 unsupported table document rejected**. Two accepted teacher files still match **80/80 source keys** independently.
- Independent normalized content audit: 200 question bodies containing 800 choices and 30 contexts match on the accepted corpus. This is not proof of all formatting or arbitrary documents.
- No integration tests, production database/storage writes, migration, commit or push in this fix pass. UI checks use mocked APIs.

## Boundaries remaining

- Human source review remains mandatory: arbitrary unlabelled explanations, unsupported OOXML features and academic key correctness cannot be certified by this parser. Do not claim universal lossless Word conversion.
- In-app navigation protection (leaving the editor via another route) is still separate from refetch protection; beforeunload covers browser unload only.
- Live storage/worker/concurrency acceptance remains pending designated test class/accounts.
- Structural cleanup (separate command/validator/handler files, split the large editor, shared status constants and injected clocks) remains technical debt, not represented as completed by this bug-fix pass.
