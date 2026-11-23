\echo '== users: tokens hashed in place (expect 64-hex = sha256 of raw), security_version 0'
SELECT user_id,
       activation_token = encode(sha256(convert_to('ACTliveAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA','UTF8')),'hex') AS alice_ok,
       password_reset_token = encode(sha256(convert_to('RSTliveBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBB','UTF8')),'hex') AS bob_ok,
       security_version
FROM users WHERE user_id IN (9001, 9002) ORDER BY user_id;

\echo '== refresh_tokens: every row of a user shares the latest session end (dave: 3 rows, 1 distinct value)'
SELECT user_id, COUNT(*) AS rows, COUNT(DISTINCT session_expires_at) AS distinct_ends,
       MIN(session_expires_at) > now() + interval '28 days' AS ends_about_30d_after_newest
FROM refresh_tokens GROUP BY user_id ORDER BY user_id;

\echo '== outbox: expires_at backfilled only for undelivered jobs with a LIVE link'
SELECT outbox_email_job_id AS id, status,
       expires_at IS NOT NULL AS has_expiry,
       CASE outbox_email_job_id
         WHEN 1 THEN expires_at = (SELECT activation_token_expires_at FROM users WHERE user_id = 9001)
         WHEN 2 THEN expires_at = (SELECT password_reset_token_expires_at FROM users WHERE user_id = 9002)
         WHEN 6 THEN expires_at = (SELECT activation_token_expires_at FROM users WHERE user_id = 9001)
         WHEN 7 THEN expires_at = (SELECT activation_token_expires_at FROM users WHERE user_id = 9005)
       END AS expiry_matches_link,
       body = '[removed after processing]' AS body_removed
FROM outbox_email_jobs ORDER BY 1;
