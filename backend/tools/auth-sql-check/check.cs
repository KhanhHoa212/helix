#:property PublishAot=false
#:project ../../src/Helix.Infrastructure/Helix.Infrastructure.csproj
#:project ../../src/Helix.Application/Helix.Application.csproj

// Runs the real ApplicationDbContext SQL against a THROWAWAY Postgres seeded by seed.sql.
// It changes data (passwords, tokens, sessions): see README.md. Never point it at a shared DB.
using Helix.Application.Common.Security;
using Helix.Domain.Entities;
using Helix.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;
using Npgsql;

var connection = Environment.GetEnvironmentVariable("HELIX_DESIGN_CONNECTION");
var host = connection is null ? null : new NpgsqlConnectionStringBuilder(connection).Host;
if (host is not ("localhost" or "127.0.0.1"))
{
    Console.Error.WriteLine("Refusing to run: HELIX_DESIGN_CONNECTION must point to a local throwaway database (Host=localhost).");
    return 2;
}

var failures = 0;
void Check(string name, bool ok, string detail = "")
{
    Console.WriteLine($"{(ok ? "PASS" : "FAIL")}  {name}{(detail.Length > 0 ? "  — " + detail : "")}");
    if (!ok) failures++;
}
ApplicationDbContext Db() => new ApplicationDbContextDesignFactory().CreateDbContext([]);
async Task<T> Scalar<T>(FormattableString sql) { await using var db = Db(); return (await db.Database.SqlQuery<T>(sql).ToListAsync()).Single(); }
var now = DateTimeOffset.UtcNow;

// ── C# hash == SQL hash used by the migration ──
Check("OneTimeToken.Hash matches the migrated activation hash",
    await Scalar<bool>($"SELECT activation_token = {OneTimeToken.Hash("ACTliveAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA")} AS \"Value\" FROM users WHERE user_id = 9001"));

// ── IssuePasswordResetAsync: cooldown + token + outbox in one statement ──
OutboxEmailJob Mail() => new() { ToEmail = "carol@check.test", Subject = "Reset", Body = "reset-password?token=RAW", ExpiresAt = now.AddMinutes(15) };
var cutoff = now - TimeSpan.FromMinutes(2) + TimeSpan.FromMinutes(15);
await using (var db = Db())
{
    var first = await db.IssuePasswordResetAsync(9003, "hash-1", now.AddMinutes(15), cutoff, Mail(), now);
    var second = await db.IssuePasswordResetAsync(9003, "hash-2", now.AddMinutes(15), cutoff, Mail(), now);
    Check("IssuePasswordReset: first request issues", first);
    Check("IssuePasswordReset: repeat within cooldown is refused", !second);
}
Check("IssuePasswordReset: token kept from the first request",
    await Scalar<bool>($"SELECT password_reset_token = 'hash-1' AS \"Value\" FROM users WHERE user_id = 9003"));
Check("IssuePasswordReset: exactly one email queued, with expiry",
    await Scalar<int>($"SELECT COUNT(*)::int AS \"Value\" FROM outbox_email_jobs WHERE to_email = 'carol@check.test' AND body = 'reset-password?token=RAW' AND expires_at IS NOT NULL") == 1);

// Concurrency: 20 simultaneous requests on separate connections -> exactly one wins.
await using (var db = Db())
    await db.Database.ExecuteSqlRawAsync("UPDATE users SET password_reset_token = NULL, password_reset_token_expires_at = NULL WHERE user_id = 9003; DELETE FROM outbox_email_jobs WHERE to_email = 'carol@check.test' AND body = 'reset-password?token=RAW';");
var results = await Task.WhenAll(Enumerable.Range(0, 20).Select(async i =>
{
    await using var db = Db();
    return await db.IssuePasswordResetAsync(9003, $"race-{i}", now.AddMinutes(15), cutoff, Mail(), now);
}));
Check("IssuePasswordReset: 20 concurrent requests -> one issued", results.Count(r => r) == 1, $"{results.Count(r => r)} issued");
Check("IssuePasswordReset: 20 concurrent requests -> one email",
    await Scalar<int>($"SELECT COUNT(*)::int AS \"Value\" FROM outbox_email_jobs WHERE to_email = 'carol@check.test' AND body = 'reset-password?token=RAW'") == 1);

// ── ConsumePasswordResetTokenAsync: password + revoke + version bump, single use ──
var bobHash = OneTimeToken.Hash("RSTliveBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBB");
await using (var db = Db())
{
    var consumed = await db.ConsumePasswordResetTokenAsync(bobHash, "NEW_HASH", now);
    var again = await db.ConsumePasswordResetTokenAsync(bobHash, "OTHER", now);
    Check("ResetPassword: link consumed once", consumed && !again);
}
Check("ResetPassword: password changed, token cleared, version bumped",
    await Scalar<bool>($"SELECT password_hash = 'NEW_HASH' AND password_reset_token IS NULL AND security_version = 1 AS \"Value\" FROM users WHERE user_id = 9002"));
Check("ResetPassword: every refresh token revoked in the same statement",
    await Scalar<int>($"SELECT COUNT(*)::int AS \"Value\" FROM refresh_tokens WHERE user_id = 9002 AND is_revoked = FALSE") == 0);

// Concurrent consumes of the same link -> one success.
await using (var db = Db())
    await db.Database.ExecuteSqlInterpolatedAsync($"UPDATE users SET password_reset_token = {bobHash}, password_reset_token_expires_at = {now.AddMinutes(10)} WHERE user_id = 9002");
var consumes = await Task.WhenAll(Enumerable.Range(0, 10).Select(async i =>
{
    await using var db = Db();
    return await db.ConsumePasswordResetTokenAsync(bobHash, $"P{i}", now);
}));
Check("ResetPassword: 10 concurrent submissions -> one success", consumes.Count(c => c) == 1, $"{consumes.Count(c => c)} succeeded");

// A reset link of an account that is not active is refused (Erin is 'pending'), and a refused
// consume changes nothing, so the security_version check on 9005 further down still holds.
var erinHash = OneTimeToken.Hash("RSTerinEEEEEEEEEEEEEEEEEEEEEEEEEEEEEEEEEEEEEEEEEEEEEEEEEEEEEEEEEEEE");
await using (var db = Db())
{
    await db.Database.ExecuteSqlInterpolatedAsync($"UPDATE users SET password_reset_token = {erinHash}, password_reset_token_expires_at = {now.AddMinutes(10)} WHERE user_id = 9005");
    var consumed = await db.ConsumePasswordResetTokenAsync(erinHash, "ERIN_HASH", now);
    Check("ResetPassword: link of a non-active account is refused", !consumed);
}
Check("ResetPassword: non-active account keeps no password",
    await Scalar<bool>($"SELECT password_hash IS NULL AS \"Value\" FROM users WHERE user_id = 9005"));

// ── ConsumeActivationTokenAsync by hash ──
await using (var db = Db())
    Check("SetupPassword: activation consumed by hash",
        await db.ConsumeActivationTokenAsync(OneTimeToken.Hash("ACTliveAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA"), "PW", now));

// ── Logout chain: an old rotated token must not end the live session (the walk starts only from a
//    live token or one rotated within the lost-response window); a just-rotated one reaches the live successor ──
await using (var db = Db())
{
    var staleRevoked = await db.RevokeRefreshTokenChainAsync("dave-t1", "logout", now);
    Check("Logout: an old rotated token cannot end the live session", staleRevoked == 0, $"{staleRevoked} row(s)");
}
Check("Logout: live session and security version untouched by the old token",
    await Scalar<bool>($"SELECT (SELECT is_revoked FROM refresh_tokens WHERE token = 'dave-t3') = FALSE AND (SELECT security_version FROM users WHERE user_id = 9004) = 0 AS \"Value\""));
await using (var db = Db())
{
    await db.Database.ExecuteSqlInterpolatedAsync($"UPDATE refresh_tokens SET revoked_at = {now} WHERE token = 'dave-t2'");
    var chainRevoked = await db.RevokeRefreshTokenChainAsync("dave-t2", "logout", now);
    Check("Logout: a just-rotated token revokes the live successor through the chain", chainRevoked == 1, $"{chainRevoked} row(s)");
}
Check("Logout: security version bumped and successor revoked as logout",
    await Scalar<bool>($"SELECT (SELECT security_version FROM users WHERE user_id = 9004) = 1 AND (SELECT is_revoked AND revoked_reason = 'logout' FROM refresh_tokens WHERE token = 'dave-t3') AS \"Value\""));

// ── RevokeUserRefreshTokensAsync bumps the version too ──
await using (var db = Db())
    await db.RevokeUserRefreshTokensAsync(9005, "compromised", now);
Check("Deactivate: security version bumped",
    await Scalar<int>($"SELECT security_version AS \"Value\" FROM users WHERE user_id = 9005") == 1);

// ── Purge: nothing of a live session; everything once the session ended ──
await using (var db = Db())
{
    var none = await db.PurgeEndedRefreshSessionsAsync(now, 1000);
    Check("Purge: rows of live sessions kept", none == 0, $"{none} deleted");
    var all = await db.PurgeEndedRefreshSessionsAsync(now.AddDays(60), 2);
    Check("Purge: batch size respected", all == 2, $"{all} deleted");
}

// ── Claim: expired link dropped and cleared; live ones claimed ──
await using (var db = Db())
{
    var claimed = await db.ClaimPendingOutboxJobsAsync("check", 50, TimeSpan.FromMinutes(2), now);
    Check("Claim: expired-link job not claimed", claimed.All(j => j.Id != 7));
}
Check("Claim: expired-link job failed with body cleared",
    await Scalar<bool>($"SELECT status = 'failed' AND body = '[removed after processing]' AND last_error = 'Expired before delivery.' AS \"Value\" FROM outbox_email_jobs WHERE outbox_email_job_id = 7"));

Console.WriteLine(failures == 0 ? "\nALL CHECKS PASSED" : $"\n{failures} CHECK(S) FAILED");
return failures;
