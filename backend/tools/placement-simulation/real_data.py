"""Read-only check of the real adaptive placement data in the shared database. Aggregates only: no names, no emails, no secrets are
printed. The connection string is read from backend/.env, never echoed, and the session is forced read-only."""
import os
import subprocess
import sys

ENV = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "..", ".env")
PSQL = os.environ.get("PSQL", r"C:\Program Files\PostgreSQL\17\bin\psql.exe")


def conn():
    for line in open(ENV, encoding="utf-8"):
        line = line.strip()
        if line.startswith("ConnectionStrings__DefaultConnection="):
            raw = line.split("=", 1)[1]
            parts = {}
            for kv in raw.split(";"):
                if "=" in kv:
                    k, v = kv.split("=", 1)
                    parts[k.strip().lower()] = v.strip()
            return parts
    sys.exit("no connection string")


C = conn()
env = dict(os.environ)
env["PGPASSWORD"] = C.get("password", "")
env["PGOPTIONS"] = "-c default_transaction_read_only=on -c statement_timeout=60000"
env["PGSSLMODE"] = "require" if C.get("ssl mode", C.get("sslmode", "")).lower() in ("require", "verifyfull", "verify-full") else env.get("PGSSLMODE", "prefer")
base = [PSQL, "-h", C.get("host", C.get("server", "")), "-p", C.get("port", "5432"), "-U", C.get("username", C.get("user id", "")),
        "-d", C.get("database", ""), "-X", "-A", "-F", "|", "-P", "pager=off"]


def q(sql):
    r = subprocess.run(base + ["-c", sql], env=env, capture_output=True, text=True, encoding="utf-8")
    if r.returncode != 0:
        # never echo anything that could hold the connection details
        msg = r.stderr.strip().splitlines()[-1] if r.stderr.strip() else "failed"
        return f"ERROR: {msg[:160]}"
    return r.stdout.strip()


if __name__ == "__main__":
    which = sys.argv[1] if len(sys.argv) > 1 else "all"
    if which in ("cols", "all"):
        print("-- columns")
        for t in ("delivery_responses", "response_evaluations", "delivery_items", "delivery_blocks", "question_content_versions", "skill_areas", "result_estimates", "assessment_attempts"):
            print(t, "->", q(f"select string_agg(column_name, ',' order by ordinal_position) from information_schema.columns where table_name='{t}'"))

    if which in ("stats", "all"):
        print("-- 1. volume of adaptive v2 results")
        print(q("""select estimation_status, count(*) as results, count(distinct attempt_id) as attempts,
                   count(*) filter (where estimated_cefr is not null) as with_level
                   from result_estimates where is_current and method_version='adaptive-placement-rule-v2' group by 1 order by 1"""))
        print(q("""select count(distinct a.student_id) as students, count(*) as attempts,
                   count(*) filter (where a.status='cancelled') as cancelled,
                   count(*) filter (where a.status in ('graded','expired')) as finished
                   from assessment_attempts a where exists (select 1 from attempt_delivery_snapshots s where s.attempt_id=a.attempt_id and s.algorithm_version='adaptive-placement-rule-v2')"""))
        print("-- 2. share of results per overall level")
        print(q("""select coalesce(estimated_cefr,'(none)') lvl, count(*) from result_estimates
                   where is_current and method_version='adaptive-placement-rule-v2' group by 1 order by 1"""))
        print("-- 3. accuracy by question level and skill (all v2 answers)")
        print(q("""select sk.name as skill, q.target_cefr as level, count(*) as answers,
                   round(100.0*sum(case when e.earned_points>=e.max_points then 1 else 0 end)/count(*),1) as pct_correct
                   from delivery_responses r
                   join response_evaluations e on e.response_id=r.id and e.is_current and e.state='Published'
                   join delivery_items i on i.id=r.delivery_item_id
                   join delivery_blocks b on b.id=i.block_id and b.assessment_attempt_id is not null
                   join attempt_delivery_snapshots s on s.attempt_id=b.assessment_attempt_id and s.algorithm_version='adaptive-placement-rule-v2'
                   join question_content_versions q on q.id=r.question_version_id
                   join skill_areas sk on sk.skill_area_id=q.skill_area_id
                   group by 1,2 order by 1, array_position(array['PreA1','A1','A2','B1','B2','C1','C2'], q.target_cefr)"""))
        print("-- 4. seconds between two consecutive answers of the same attempt (gaps over 10 minutes dropped)")
        print(q("""with g as (
                     select b.assessment_attempt_id as att, r.submitted_at,
                            extract(epoch from r.submitted_at - lag(r.submitted_at) over (partition by b.assessment_attempt_id order by r.submitted_at)) as gap,
                            sk.name as skill
                     from delivery_responses r join delivery_items i on i.id=r.delivery_item_id
                     join delivery_blocks b on b.id=i.block_id and b.assessment_attempt_id is not null
                     join attempt_delivery_snapshots s on s.attempt_id=b.assessment_attempt_id and s.algorithm_version='adaptive-placement-rule-v2'
                     join question_content_versions q on q.id=r.question_version_id join skill_areas sk on sk.skill_area_id=q.skill_area_id)
                   select skill, count(*) n, round(percentile_cont(0.25) within group (order by gap)::numeric,1) p25,
                          round(percentile_cont(0.5) within group (order by gap)::numeric,1) median,
                          round(percentile_cont(0.75) within group (order by gap)::numeric,1) p75,
                          round(percentile_cont(0.9) within group (order by gap)::numeric,1) p90
                   from g where gap is not null and gap < 600 group by skill order by skill"""))
        print("-- 5. whole attempt: minutes from start to finish and answers given (finished v2 attempts)")
        print(q("""select count(*) n, round(percentile_cont(0.5) within group (order by minutes)::numeric,1) median_min,
                          round(percentile_cont(0.9) within group (order by minutes)::numeric,1) p90_min, max(answers) max_answers,
                          round(percentile_cont(0.5) within group (order by answers)::numeric,0) median_answers
                   from (select a.attempt_id, extract(epoch from a.submitted_at - a.started_at)/60 as minutes,
                                (select count(*) from delivery_responses r join delivery_items i on i.id=r.delivery_item_id join delivery_blocks b on b.id=i.block_id where b.assessment_attempt_id=a.attempt_id) as answers
                         from assessment_attempts a where a.status in ('graded','expired') and a.submitted_at is not null
                           and exists (select 1 from attempt_delivery_snapshots s where s.attempt_id=a.attempt_id and s.algorithm_version='adaptive-placement-rule-v2')) t"""))
