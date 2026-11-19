# Placement simulation

Python scripts that explain and test how the adaptive placement test measures a level. They are the evidence behind
[`docs/development/placement-measurement-plan.md`](../../../docs/development/placement-measurement-plan.md). Nothing here runs in
production and nothing needs a package outside the standard library (`real_data.py` also needs `psql`).

Run any script from this folder, for example `python -X utf8 final_report.py`.

| Script | What it does |
|---|---|
| `sim.py` | A line-by-line port of the **v2** router (`RouteFor`, `CanStop`, `Decide`, the allocation rule). Running it replays the real 40-question test of 2026-11-18 and checks that the port reproduces it exactly |
| `current_ceiling.py`, `current_fixes.py` | What v2 shows for learners of every true level (it caps at B1) and which single changes lift the cap |
| `scenarios.py` | v2 with wrong answers, guessing, mixed skills and running out of time |
| `retake.py`, `retake_rules.py` | v2 over many attempts with a finite bank, and rules that combine the latest result with earlier ones |
| `v3sim.py` | The **v3** estimator: a posterior over the level per skill, information-driven item choice, stopping by confidence. Compares v2, a tuned v2 and v3 |
| `v3exp.py` | Robustness of v3: extreme learners, a wrong difficulty assumption, other slopes, thresholds, mixed skills, timeouts |
| `v3seq.py` | Rules for the level that is shown between attempts |
| `v3pool.py` | v3 with many retakes and a finite bank |
| `final_report.py` | Every table of the plan for the proposed configuration (takes a few minutes) |
| `real_data.py` | Read-only aggregates of the real placement data in the shared database (no personal data; the session is forced read-only; the connection string is read from `backend/.env` and never printed) |

The learner is simulated with settings that differ from the estimator's own model (slope, guess rate, per-item difficulty noise, a shared
shift per reading passage, slips), so the figures are not flattered by a perfect model. The response curve itself (about 80 percent right at
a learner's own level, 95 one level below, 45 one level above) is an **assumption** that real data has to confirm.
The C# calibration tests in `backend/tests/Helix.UnitTests/Features/AdaptivePlacement` run the real estimator against the same kind of learners.
