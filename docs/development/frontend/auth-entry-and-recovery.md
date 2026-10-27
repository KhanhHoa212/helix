# Auth entry and recovery

- Guests entering protected routes return to Welcome, retaining the intended path,
  query and hash. Sign in forwards that destination; Login validates its role scope.
- Login opens through an explicit in-app action. Direct, reloaded and history-POP
  login routes return to Welcome without flashing the dialog. Refreshing an active
  protected workspace preserves the normal session restoration behavior.
- Sign-out and cross-tab sign-out return to Welcome. Welcome/farewell toasts are
  emitted only for successful explicit authentication actions, never session restore.
  Other users' queued notifications are cleared on the authentication transition.
- Login, recovery, reset and activation share the approved centered Welcome-backed
  card. Recovery keeps generic account-existence messaging. Existing auth API/token
  contracts remain unchanged; reset and activation forms are isolated by token.
- Pending forms block duplicate submission, edits, close actions and recovery links.
  Errors retain input; successful password operations clear password fields.

Checks: `test:auth-recovery`, `test:login-layout`, `test:auth-multitab`, `test:toasts`,
typecheck, scoped ESLint and production build. Auth browser mutations use intercepted
HTTP fixtures; they do not send real email or change real accounts.
