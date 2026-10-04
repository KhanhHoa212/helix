# Coordinator Dashboard Preview

This is an opt-in, read-only design preview at `/coordinator/dashboard-preview`.
The earlier all-in-one preview is retained for comparison, but is not a primary
navigation destination. The Coordinator experience is now split into a live quick
Overview (`/coordinator`) and Monitoring (`/coordinator/monitoring`).
No schema, write permissions, risk thresholds or dependencies are added.

> Current status: the P0 sections below document the original design split.
> P1 now provides live Operations, Learning and student evidence read models;
> see [Coordinator Monitoring — P1](coordinator-monitoring-live.md) for current
> API scopes, metric definitions and verification. Risk/Class Health remain sample
> only. The legacy dashboard preview retains its explicitly labelled fixtures.

## Overview / Monitoring P0

- Overview: four live KPIs, setup attention, remaining-today / next-seven-days
  agenda, Draft preparation, pending intake, quick actions, one weekly load chart.
- Monitoring Operations: current live configuration, weekly load, bounded program
  snapshot and setup lists; sample capacity comparison and mentor teaching load.
- Monitoring Learning: sample attendance/recording coverage, assignment states,
  weighted Program/Course/Class comparison, grading queues by mentor.
- Monitoring Student support: read-only sample evidence, support distribution and
  illustrative class health. Unknown remains unknown; no outreach is saved.
- Monitoring tab and sample scope live in URLs; academic drill-down preserves the
  originating Overview or Monitoring route. No Reports destination is introduced.

`CoordinatorOverviewDto` now adds `preparationClassesCount` and `preparation`
(up to three rows), and Program identity/status on setup issue rows. Existing setup
totals still include Draft classes. Attention excludes Draft, so its total is
`classesNeedingSetupCount - preparationClassesCount`, not the bounded row count.
The user confirmed Draft setup gaps are preparation, not urgent delivery alerts.
Other lifecycle rules are unchanged; non-Draft gaps are not labelled emergencies.
Missing generated sessions are not inferred by this existing setup projection.
Deploy the updated API contract alongside the frontend.

## Sources and scope

| Widget                                                           | Source                                                   | Meaning / limitations                                                                                                                                          |
| ---------------------------------------------------------------- | -------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Executive overview                                               | Existing `GET /api/coordinatordashboard`                 | Systemwide. Operational classes are Upcoming + InProgress. Enrollment counts are active seats, not unique students.                                            |
| Needs attention / preparation                                    | Same overview                                            | Missing mentor, weekly schedule or delivery period; Draft preparation separated from non-Draft review. Distinct classes; bounded lists are not quality scores. |
| Delivery agenda                                                  | Existing paged `GET /api/sessions`                       | Upcoming, not started, Vietnam-local Today / Next 7 days. Page size 5; total count comes from the API, not the visible rows.                                   |
| Program snapshot                                                 | Existing overview                                        | First 3 active programs by name. Counts/capacity include all child-class statuses.                                                                             |
| Weekly sessions                                                  | Existing overview                                        | Current Vietnam-local week. Non-cancelled session load; no inferred completed/upcoming breakdown.                                                              |
| Pending intake                                                   | Existing paged `GET /api/student-imports?status=Pending` | Latest 3 requests; filtered total count. Import approval is not class enrollment.                                                                              |
| Learning, capacity, comparison, health, support, mentor workload | Explicit fixture cohort                                  | Fictional entities, sample period 10 Aug–4 Oct 2026. Never an API fallback.                                                                                    |

Sample program/course/4-or-8-week filters affect only sample analytics. Live widgets
stay systemwide and have their own source labels. Sample risk/health labels and
scores are illustrative, not an implemented business model or agreed threshold.
The sample cohort assumes one class per fictional learner; real enrollment seats
must not be used as a unique-student denominator.

## Metric semantics

- Attendance = (Present + Late) / recorded opportunities. Unrecorded is unknown,
  not Absent. Recording coverage has its own denominator.
- Assignment due opportunities occupy mutually exclusive states: Missing,
  Submitted awaiting grade, Graded but unreleased, Returned. Latest attempts only.
- Comparison rates use summed numerators/denominators, not average percentages.
- Mentor queues show the latest sample week and separate awaiting-grade from
  unreleased work. Class counts do not establish mentor availability.
- Health fixtures are not computed from the displayed signals. Scores without
  evidence remain unknown. Named support cases are a shortlist, not a full roster.
- No progress, trend delta, near-capacity limit or risk threshold is inferred from
  backend fields that do not supply it.

## Navigation and interaction

Live rows link to existing Program workspaces, Class Setup / Sessions, the timetable
and Import Reviews. Sample drill-down opens a Base UI read-only evidence panel,
supports Escape/focus restoration and never sends a sample ID to an endpoint.
Academic links reuse the workspace back-link convention. Sample scope lives in URL
parameters so a Program/Class drill-down can return to the same preview filters.
There is no fake save, outreach, risk calculation, grade or intervention action.
Charts have numeric alternatives and animations are disabled. The layout targets
desktop/laptop; no mobile redesign is introduced.

Each live widget handles loading, failure, retry and empty data independently. An
API failure never gets replaced with fixture counts; cached data is not presented
as a successful refresh after a failed request. Overview time uses `asOfUtc`.

## Verification

```text
npm run typecheck
npm run lint
npm run build
npm run test:quality
npm run test:routes
npm run test:coordinator
npm run test:dashboard:unit
npm run test:dashboard:browser
```

On PowerShell with script execution restricted, use `npm.cmd` instead of `npm`.
The browser audit uses synthetic HTTP fixtures, not real accounts or persistence.
Screenshots are generated under ignored `frontend/artifacts/dashboard-preview/`.

### P0 verification (4 October 2026)

- Backend isolated-artifacts build and all 1,047 unit tests passed; the six Overview
  handler tests include Draft preparation, bounded totals and Draft → Active.
- TypeScript, ESLint, build, quality/route audits, changed-file Prettier check,
  six sample-data unit tests, Coordinator workflow and Dashboard browser checks
  passed. Browser checks cover Overview, all three Monitoring views and the legacy
  preview at 1440/1366, rapid dependent filters, return context and source failures.
- The broad desktop E2E audit (`AUDIT_WIDTH=1440`) did **not** pass: its fixture does
  not isolate Notifications/SignalR, producing HTTP/negotiation console errors, and
  it reports unlabeled controls in Admin Audit, Student Courses/Sessions/Assignments
  and Hope School Import. It reports no page exceptions or layout overflow. These
  unrelated modules were not changed to make the audit green.
- Browser data is synthetic transport fixture data; this is not a PostgreSQL/API
  integration or real-account smoke test. Restart the API for the new DTO contract.

## Before production promotion

Replace fixture analytics with Coordinator-authorized aggregate read models. Agree
attendance/assignment denominator rules, unique-student scope, normalized returned
grade calculations, risk/health definitions and historical snapshot semantics.
Add server-side period/program/course filters to an aggregate contract where needed;
do not calculate systemwide metrics from a paginated first page. Keep unavailable
states for unsupported capabilities. Sample analytics in Monitoring are not proof
of backend analytics completion. The P0 split establishes navigation/composition;
production analytics read models remain P1 work after authorization, scope and
denominator decisions.
