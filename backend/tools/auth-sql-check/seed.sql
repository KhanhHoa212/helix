-- Representative pre-migration data (old schema: raw tokens, no session_expires_at / expires_at).
INSERT INTO users (user_id, full_name, email, role, status, activation_token, activation_token_expires_at,
                   password_reset_token, password_reset_token_expires_at, password_hash)
OVERRIDING SYSTEM VALUE VALUES
 (9001, 'Alice', 'alice@check.test', 'student', 'pending', 'ACTliveAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA', now() + interval '48 hours', NULL, NULL, NULL),
 (9002, 'Bob',   'bob@check.test',   'student', 'active',  NULL, NULL, 'RSTliveBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBB', now() + interval '10 minutes', 'x'),
 (9003, 'Carol', 'carol@check.test', 'student', 'active',  NULL, NULL, NULL, NULL, 'x'),
 (9004, 'Dave',  'dave@check.test',  'student', 'active',  NULL, NULL, NULL, NULL, 'x'),
 (9005, 'Erin',  'erin@check.test',  'student', 'pending', 'ACTerinEEEEEEEEEEEEEEEEEEEEEEEEEEEEEEEEEEEEEEEEEEEEEEEEEEEEEEEEEEEE', now() - interval '1 hour', NULL, NULL, NULL);

-- Dave: one rotation family spanning 40 days; only the newest token is live.
INSERT INTO refresh_tokens (user_id, token, expires_at, is_revoked, created_at, replaced_by_token, revoked_reason, revoked_at) VALUES
 (9004, 'dave-t1', now() - interval '33 days', true,  now() - interval '40 days', 'dave-t2', 'rotated', now() - interval '20 days'),
 (9004, 'dave-t2', now() - interval '13 days', true,  now() - interval '20 days', 'dave-t3', 'rotated', now() - interval '1 day'),
 (9004, 'dave-t3', now() + interval '6 days',  false, now() - interval '1 day',   NULL, NULL, NULL),
 (9002, 'bob-t1',  now() + interval '7 days',  false, now(),                      NULL, NULL, NULL);

INSERT INTO outbox_email_jobs (outbox_email_job_id, to_email, subject, body, status, created_at, updated_at)
OVERRIDING SYSTEM VALUE VALUES
 (1, 'alice@check.test', 'Activate', '<a href="http://localhost:5173/auth/setup-password?token=ACTliveAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA">x</a>', 'pending', now(), now()),
 (2, 'bob@check.test',   'Reset',    '<a href="http://localhost:5173/auth/reset-password?token=RSTliveBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBB">x</a>', 'pending', now(), now()),
 (3, 'carol@check.test', 'Activate', '<a href="http://localhost:5173/auth/setup-password?token=ACTdeadCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCC">x</a>', 'pending', now(), now()),
 (4, 'dave@check.test',  'Welcome',  'Welcome to HELIX, no link here.', 'pending', now(), now()),
 (5, 'alice@check.test', 'Activate', 'sent earlier: setup-password?token=ACTliveAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA', 'sent', now(), now()),
 (6, 'alice@check.test', 'Activate', 'in flight: setup-password?token=ACTliveAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA', 'processing', now(), now()),
 (7, 'erin@check.test',  'Activate', 'expired link: setup-password?token=ACTerinEEEEEEEEEEEEEEEEEEEEEEEEEEEEEEEEEEEEEEEEEEEEEEEEEEEEEEEEEEEE', 'pending', now(), now());

-- Seeded rows use explicit ids: move the identity past them so the app can insert.
SELECT setval(pg_get_serial_sequence('outbox_email_jobs', 'outbox_email_job_id'), 100);
