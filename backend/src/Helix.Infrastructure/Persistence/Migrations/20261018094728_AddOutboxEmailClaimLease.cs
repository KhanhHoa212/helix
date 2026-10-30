using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Helix.Infrastructure.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class AddOutboxEmailClaimLease : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropCheckConstraint(
                name: "ck_outbox_email_jobs_status",
                table: "outbox_email_jobs");

            migrationBuilder.AddColumn<DateTimeOffset>(
                name: "claimed_at",
                table: "outbox_email_jobs",
                type: "timestamp with time zone",
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "claimed_by",
                table: "outbox_email_jobs",
                type: "character varying(128)",
                maxLength: 128,
                nullable: true);

            migrationBuilder.AddCheckConstraint(
                name: "ck_outbox_email_jobs_status",
                table: "outbox_email_jobs",
                sql: "status IN ('pending', 'processing', 'sent', 'failed')");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropCheckConstraint(
                name: "ck_outbox_email_jobs_status",
                table: "outbox_email_jobs");

            migrationBuilder.DropColumn(
                name: "claimed_at",
                table: "outbox_email_jobs");

            migrationBuilder.DropColumn(
                name: "claimed_by",
                table: "outbox_email_jobs");

            migrationBuilder.AddCheckConstraint(
                name: "ck_outbox_email_jobs_status",
                table: "outbox_email_jobs",
                sql: "status IN ('pending', 'sent', 'failed')");
        }
    }
}
