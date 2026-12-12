# Learning flow live acceptance (opt-in)

This executable is excluded from the unit-test suite. It checks the student learning
flow on the real stack: controllers, JWT authorization, MediatR, EF migrations and
PostgreSQL. It covers adaptive placement v3, the recommendations behind the Learning
Hub and the proficiency profile, today's plan, self-study, the self-study AI
background worker, and a mistake said in speaking calls that the mistake review
masters.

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
- scripted stand-ins for the mistake-review writer (`IPracticeQuestionGenerator`) and the
  listening-quiz writer (`IListeningQuizWriter`), so those two run without the AI too;
- a scripted speaking partner (`IAiPersonalizationService`): it answers every turn with
  the same line and writes each call's report with the mistakes the run queued for it;
- a server clock (`IDateTimeService`) that the run moves one day ahead and back, because
  mastering a mistake takes right answers on two different days;
- every background worker removed except `SelfStudyAiWorker`;
- dummy R2 values on a closed loopback port (no file is uploaded).

## What it checks

The fixture seeds a published v3 placement bank (Grammar, Vocabulary, Reading at
seven levels) and a small approved self-study bank (Grammar and Vocabulary, PreA1
and A1). Then, through the HTTP API, it checks seven students:

| Student | Expected |
| --- | --- |
| `fresh`, no placement | First recommendation is the placement test; self-study and AI are on. |
| `resume`, test open after 3 answers | Recommendation is to finish the test, with the same attempt id to resume. |
| `placed`, full test done | A level (PreA1 or A1), a retake date, a practice first step; today's plan is ready, stable across reads, and starts with the same skill as the Hub. |
| `placedAi`, full test done | After one approved Grammar set, the worker writes drafts; the next set serves questions marked `AiDraft`. |
| `review`, five recorded mistakes (3 Grammar, 1 Vocabulary, 1 weak sound) | The mistake review asks about the four written mistakes only. Results the browser claims are refused and change nothing: no key, a changed key, another student's key. A wrong set sent as right is graded wrong (Grammar row scored 0, the one Vocabulary answer unscored) and counts as a study day; the same set sent again with the right answers changes nothing; a new right set gives each mistake one right day without mastering it; Grammar's score is 0.5. Each set also leaves one unscored row per topic with the topic's answers (stage 2), and the topic rows do not move the score. |
| `listen`, a mentor-graded Listening row at B1 | The listening quiz is written at B1, the level the ledger holds; a changed key is refused; a quiz right at the first try leaves one Listening row scored 1, also when sent twice; Listening's score rises and its level stays B1. |
| `speak`, two free-chat calls | The partner's reports have the past tense wrong twice, then once: one past-tense mistake said three times. The Hub suggests reviewing "Past tenses" in the mistake review, says three times, and puts it first after the placement test. The review opened on that topic names it and asks about that mistake; answered right today it gives one right day, and answered right again the next day (clock moved ahead) it masters the mistake. Each review leaves a Grammar row and an unscored past-tense row, and the suggestion is gone. |

The last three students are the API part of the acceptance in
`docs/development/learning-profile-mechanism-plan.md` (section 7): `speak` is scenario 1,
`review` scenario 2 and `listen` scenario 3. Unit tests also cover the two-day rule
(`RecordMistakesTests`, `SubmitWorkoutResultsCommandTests`).

Then it reads the shared topics (stage 2, `WeakTopicReader`) on the same database. The
`review` student gets the topics of the five mistakes, each said once and, but for the
weak sound, answered in both review sets. The `placedAi` student gets the answers of the
latest placement test under the topic the fixture label leads to in each skill (it is
not in the topic table, so it goes by its words or into "other") and the labelled
self-study answers under theirs. This runs the reader's queries
on PostgreSQL, which the unit tests (in memory) cannot.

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
