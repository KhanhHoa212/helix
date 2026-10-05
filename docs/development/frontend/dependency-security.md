# Tailwind 3 dependency security patch

## Scope

HELIX retains Tailwind 3.4.19. Its transitive dependency `braces` 3.0.3 is affected
by [GHSA-vfj7-8cjw-p6xm](https://github.com/advisories/GHSA-vfj7-8cjw-p6xm):
deeply nested input can exhaust the JavaScript stack in recursive AST walkers.
No official patched release was available when checked on 2026-10-04.

`frontend/scripts/braces-security-patch.mjs` applies a repository-maintained depth
guard to the upstream parser and compile/expand/stringify walkers. Parser guards
cover both parentheses and braces; walker guards also cover caller-provided ASTs.
Excessive nesting is rejected with a controlled `SyntaxError` rather than allowing
unbounded recursion. The nesting ceiling is 128 tree levels; ordinary project
globs and options retain their behavior. Calling code must still handle invalid
input errors; this is not a promise that every possible pattern is safe to expand.

This is a targeted mitigation for the named advisory, not a new upstream release,
an independent security audit, or a solution for DNS, OCR fidelity or API latency.
Keep untrusted uploads out of build configuration and glob inputs. Serve built
static assets in production rather than exposing a Vite development server.

## Installation and verification

From `frontend`:

```text
npm ci
npm run test:security
npm run build
```

- `postinstall` applies the patch on each normal install, including a fresh `npm ci`.
- `predev` and `prebuild` refuse an unpatched or unexpected dependency.
- If lifecycle scripts are intentionally disabled, run
  `node scripts/braces-security-patch.mjs` before building.
- The script verifies the package version, lockfile placement, and SHA-256 of all
  four original source files. Reruns reconstruct and hash the original source to
  verify the complete patched content, not merely a marker comment.
- Changes to the dependency graph, unknown versions or modified source stop the
  operation for review. All four files are checked before any writes are made.
- No extra patching dependency, runtime import or global Node hook is required.
- Production-only installation can omit the dev dependency; the build must happen
  in a build environment with dev dependencies and the verified patch installed.

The full npm audit still reports five findings because its version-based database
does not evaluate local patches. Do not suppress those findings or relabel the
package version. Production-only dependency audit reported zero findings.

## Verification evidence

The unpatched package reproduced `Maximum call stack size exceeded` in compile,
expand and stringify with an 8,001-character nested pattern using Node's
`--stack_size=256`. Tests run bounded child processes with timeouts for hostile
string cases. The patch has 22 checks covering deep/mixed nesting, unclosed blocks,
direct ASTs, ordinary expansion/ranges/escaping/options, micromatch/fast-glob
compatibility, repeatable verification and rejection of unexpected file changes.
A fresh `npm ci` successfully applied the patch through its lifecycle hook.

## Maintenance

When an upstream fix becomes available, review its advisory and compatibility,
update the lockfile, rerun security/build/regression tests, then remove this script
and its lifecycle checks only after the fixed dependency is installed everywhere.
Do not remove the guards simply to make an installation succeed after an upgrade.
The unused shadcn generator CLI was removed separately; existing components and
`components.json` remain unchanged. Contributors must review any future CLI
reinstallation rather than assuming it is required at application runtime.
