# Learning flow live acceptance (opt-in)

This executable is excluded from the unit-test suite. It checks the student learning
flow on the real stack: controllers, JWT authorization, MediatR, EF migrations and
PostgreSQL. It covers adaptive placement v3, the recommendations behind the Learning
Hub and the proficiency profile, today's plan, self-study, and the self-study AI
background worker.

It creates a fresh `helix_learning_verify_<12 hex digits>` database on the configured
PostgreSQL server and drops it at the end. It never migrates or seeds the configured
project database.

```powershell
dotnet run --project backend/tools/Helix.LearningAcceptance -c Release -- --verify
```

Configuration is read privately from `backend/.env` (or the file named by
`HELIX_ACCEPTANCE_ENV`), never from credentials in command arguments. Only the
PostgreSQL connection string is needed, and the user must be allowed to run
CREATE DATABASE. The host overrides the rest in memory:

- a fresh JWT secret, and a higher auth rate limit for the fixture logins;
- `SelfStudyAi:Enabled=true`, with scripted stand-ins for the question writer, the
  option judge and the catalog reviewer, so no Gemini key is used and no cost is incurred;
- every background worker removed except `SelfStudyAiWorker`;
- dummy R2 values on a closed loopback port (no file is uploaded).

## What it checks

The fixture seeds a published v3 placement bank (Grammar, Vocabulary, Reading at
seven levels) and a small approved self-study bank (Grammar and Vocabulary, PreA1
and A1). Then, through the HTTP API, it checks four students:

| Student | Expected |
| --- | --- |
| `fresh`, no placement | First recommendation is the placement test; self-study and AI are on. |
| `resume`, test open after 3 answers | Recommendation is to finish the test, with the same attempt id to resume. |
| `placed`, full test done | A level (PreA1 or A1), a retake date, a practice first step; today's plan is ready, stable across reads, and starts with the same skill as the Hub. |
| `placedAi`, full test done | After one approved Grammar set, the worker writes drafts; the next set serves questions marked `AiDraft`. |

`--verify` prints `LEARNING_API_ACCEPTANCE_PASSED` and removes the database.

## Browser check

Use `--serve` instead of `--verify` to keep the host up after the API checks
(it prints `LEARNING_ACCEPTANCE_READY`). Then start Vite against it and run the
browser script:

```powershell
# From frontend, in a separate terminal:
$env:VITE_API_URL='http://127.0.0.1:4256'
npm.cmd run dev -- --host 127.0.0.1 --port 4246 --strictPort
# Another terminal, also in frontend:
npm.cmd run test:learning:live
```

The script does not intercept API responses: real login, cookies, API and
PostgreSQL. It checks, on screen, that the Hub, today's plan, the proficiency
profile and the self-study player agree for the students above, that a finished
set ticks its plan step (also after a reload), that the plan says when today is
done, that the Hub fits a 390 px screen, and that every AI question shows its
"not reviewed yet" label. It also measures the time from a Hub tap to the first
question (budget `HELIX_FIRST_QUESTION_BUDGET_MS`, default 4000 ms). This is a
local number: against a remote database each round trip adds to it.

Screenshots and `report.json` go to `frontend/artifacts/learning-live/`. Set
`HELIX_CHROME_PATH` if Chrome is not at its default path. `HELIX_UI_ORIGIN` and
`HELIX_LEARNING_API` override the two addresses.

The API binds only to loopback on port 4256. Its `/acceptance/fixture` endpoint
returns generated disposable credentials; never expose this host externally.
`--serve` expires after 45 minutes, or POST `/acceptance/finish` with the
fixture's `X-Acceptance-Key` header to stop it earlier (the browser script does
this when it ends). A hard process crash can leave that run's database behind;
drop only the `helix_learning_verify_*` database it printed.

Passing these checks is evidence for the listed scenarios, not a guarantee that
the real Gemini writer and judge give good questions. That is what
`Helix.SelfStudyAiGate` measures.
