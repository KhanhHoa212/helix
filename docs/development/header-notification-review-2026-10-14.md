# Header notification and assignment regression review

Updated the feature branch with develop `17c8c45`; the merge was conflict-free.
Existing uncommitted material/layout changes were preserved, not incorporated into
the merge commit.

## Confirmed header defect

The notification hook stopped a connection only when it was already Connected.
React StrictMode cleanup can run while start() is pending: the old connection
survived, causing two live connections. Router callback identity changes also
restarted the connection on navigation.

Cleanup now stops connections in every state, ignores callbacks after disposal,
and handles asynchronous stop errors. The subscription is scoped to account ID;
an Effect Event reads the latest notification/router callbacks. No header CSS,
navigation layout, authorization, or polling interval was changed.

Browser regression with a delayed synthetic SignalR transport demonstrated:

- Before: two live connections after mount; navigation added a start attempt.
- After: one live connection; navigation adds no start attempt; sign-out stops it.
- Notification delivery and its View action work; disposed handlers cannot toast.

This proves lifecycle correctness, not an FPS guarantee on the reporter's device.
The sticky header's backdrop filter may cost GPU time, but it was not removed
without evidence that it caused the reported lag.

## Assignment report

On the updated code, the reported More options/Back to details data loss was not
reproduced. Tests exercise repeated mouse and keyboard toggles, both creation and
editing, class/skill/title/deadline/instructions retention, a 409 failure, identical
retry payloads, successful draft creation, and a fresh blank form afterward. The
form implementation was not rewritten without a failing reproduction.

Run `npm run test:header-assignment` in frontend. It starts its own Vite server,
uses synthetic API/transport fixtures, tests six widths, and writes screenshots
to the OS temporary directory. It never writes project records or sends emails.

## Verification and limits

TypeScript, ESLint, production build, and 22 security checks passed. The updated
backend suite passed 1,464 tests, with no failures or skips.

The broad SSR route audit fails on the newly merged develop inspector aliases
`/coordinator/programs/1` and `/coordinator/courses/1`: an open Modal references
document during SSR and the error markup triggers the language audit. These
routes/shared Modal are unchanged by the notification fix. The app is a client
SPA; this does not establish a client runtime failure. The existing >500 kB
CoordinatorMonitoring build warning also remains.

## Exercise input auto-growing follow-up

Replaced manually resizable textareas in the assignment exercise editor and the
template question editor with a controlled AutoGrowTextarea primitive. It grows
and shrinks with text, remeasures when width/visibility changes and fonts finish
loading, preserves native events/disabled states, and disconnects its observer on
unmount. The shared Field continues to provide accessible labels and hint IDs.
No global textarea rule, brand, save contract, or persisted content was changed.

`npm run test:exercise-autogrow` passed at 375/768/1024/1280/1440/1920px with
synthetic API fixtures: loaded answers, typing/pasting, shrink, width reflow,
hidden passages, question switching, saved text, and read-only rendering.
TypeScript, ESLint, and production build passed.

The older `test:review:exercises` suite stops at its first Student page-7 button
assertion. The same failure was reproduced in the clean develop integration
worktree without these input changes; the full suite is not claimed as passing.
