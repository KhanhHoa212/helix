using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Helix.Infrastructure.Persistence.Migrations
{
    /// <summary>
    /// Auth hardening (AUTH-01/02/05, NEW-02):
    /// <list type="bullet">
    /// <item>users.security_version: carried in access tokens; bumped to end sessions immediately.</item>
    /// <item>refresh_tokens.session_expires_at: hard end of a login session (no endless sliding).
    /// Existing rows are backfilled so nobody is logged out by the deploy.</item>
    /// <item>Pending activation/reset tokens are replaced by their SHA-256 in place, so links already
    /// emailed keep working while the database no longer holds usable tokens.</item>
    /// <item>Bodies of already-processed outbox emails (which embed those links) are cleared.</item>
    /// </list>
    /// </summary>
    public partial class HardenAuthTokensAndSessions : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<int>(
                name: "security_version",
                table: "users",
                type: "integer",
                nullable: false,
                defaultValue: 0);

            // Nullable first, backfilled, then required: a CLR default (0001-01-01) would end
            // every current session at deploy time and hand the rows to the purge worker.
            migrationBuilder.AddColumn<DateTimeOffset>(
                name: "session_expires_at",
                table: "refresh_tokens",
                type: "timestamp with time zone",
                nullable: true);

            // Matches AuthSessionPolicy.MaxSessionLifetime (30 days). Rotation families created
            // before this column cannot be told apart, and later rotations copy the end of the
            // newest token: a per-row value would give older ancestors an earlier end, the purge
            // would delete them while the family still refreshes, and a replayed ancestor would no
            // longer be detected. So every existing row of a user gets that user's latest end:
            // nothing is purged early (rows are only kept a little longer).
            migrationBuilder.Sql("""
                UPDATE refresh_tokens AS rt
                SET session_expires_at = latest.session_end
                FROM (
                    SELECT user_id,
                           MAX(GREATEST(expires_at, created_at + INTERVAL '30 days')) AS session_end
                    FROM refresh_tokens
                    GROUP BY user_id
                ) AS latest
                WHERE rt.user_id = latest.user_id;
                """);

            migrationBuilder.AlterColumn<DateTimeOffset>(
                name: "session_expires_at",
                table: "refresh_tokens",
                type: "timestamp with time zone",
                nullable: false,
                oldClrType: typeof(DateTimeOffset),
                oldType: "timestamp with time zone",
                oldNullable: true);

            migrationBuilder.CreateIndex(
                name: "idx_refresh_tokens_session_expires",
                table: "refresh_tokens",
                column: "session_expires_at");

            // Same format as OneTimeToken.Hash: lowercase hex SHA-256 of the UTF-8 token.
            migrationBuilder.Sql("""
                UPDATE users
                SET activation_token = encode(sha256(convert_to(activation_token, 'UTF8')), 'hex')
                WHERE activation_token IS NOT NULL;

                UPDATE users
                SET password_reset_token = encode(sha256(convert_to(password_reset_token, 'UTF8')), 'hex')
                WHERE password_reset_token IS NOT NULL;
                """);

            // Same marker as OutboxEmailProcessor.RemovedBody.
            migrationBuilder.Sql("""
                UPDATE outbox_email_jobs
                SET body = '[removed after processing]'
                WHERE status IN ('sent', 'failed');
                """);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            // A hash cannot be turned back into the emailed token, and the old code compares raw
            // tokens: pending links are cleared (users request a new activation/reset email).
            // Cleared outbox bodies are not restorable either.
            migrationBuilder.Sql("""
                UPDATE users
                SET activation_token = NULL, activation_token_expires_at = NULL
                WHERE activation_token IS NOT NULL;

                UPDATE users
                SET password_reset_token = NULL, password_reset_token_expires_at = NULL
                WHERE password_reset_token IS NOT NULL;
                """);

            migrationBuilder.DropIndex(
                name: "idx_refresh_tokens_session_expires",
                table: "refresh_tokens");

            migrationBuilder.DropColumn(
                name: "security_version",
                table: "users");

            migrationBuilder.DropColumn(
                name: "session_expires_at",
                table: "refresh_tokens");
        }
    }
}
