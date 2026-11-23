using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Helix.Infrastructure.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class AddOutboxEmailExpiry : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<DateTimeOffset>(
                name: "expires_at",
                table: "outbox_email_jobs",
                type: "timestamp with time zone",
                nullable: true);

            // Undelivered emails queued before this column whose link is still LIVE get that
            // link's exact expiry, so a stuck job cannot keep a usable token past it. The token is
            // read from the link in the body and matched by its SHA-256 against the hash stored
            // on the user (HardenAuthTokensAndSessions runs first). No job is deleted, expired or
            // cleared here: emails whose link is already dead (consumed or replaced) carry nothing
            // usable and keep their current behaviour; welcome emails have no link and stay NULL.
            migrationBuilder.Sql("""
                UPDATE outbox_email_jobs AS job
                SET expires_at = u.activation_token_expires_at
                FROM users AS u
                WHERE job.status IN ('pending', 'processing')
                  AND job.expires_at IS NULL
                  AND u.activation_token IS NOT NULL
                  AND u.activation_token = encode(sha256(convert_to(
                        substring(job.body FROM 'setup-password\?token=([A-Za-z0-9_-]+)'), 'UTF8')), 'hex');

                UPDATE outbox_email_jobs AS job
                SET expires_at = u.password_reset_token_expires_at
                FROM users AS u
                WHERE job.status IN ('pending', 'processing')
                  AND job.expires_at IS NULL
                  AND u.password_reset_token IS NOT NULL
                  AND u.password_reset_token = encode(sha256(convert_to(
                        substring(job.body FROM 'reset-password\?token=([A-Za-z0-9_-]+)'), 'UTF8')), 'hex');
                """);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropColumn(
                name: "expires_at",
                table: "outbox_email_jobs");
        }
    }
}
