using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Helix.Infrastructure.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class AddSubmissionAiFeedbackClaimLease : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropCheckConstraint(
                name: "ck_submission_ai_feedbacks_generation_status",
                table: "submission_ai_feedbacks");

            migrationBuilder.AddColumn<DateTimeOffset>(
                name: "claimed_at",
                table: "submission_ai_feedbacks",
                type: "timestamp with time zone",
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "claimed_by",
                table: "submission_ai_feedbacks",
                type: "character varying(128)",
                maxLength: 128,
                nullable: true);

            migrationBuilder.CreateIndex(
                name: "idx_submission_ai_feedbacks_claim",
                table: "submission_ai_feedbacks",
                columns: new[] { "generation_status", "claimed_at" });

            migrationBuilder.AddCheckConstraint(
                name: "ck_submission_ai_feedbacks_generation_status",
                table: "submission_ai_feedbacks",
                sql: "generation_status IN ('pending', 'processing', 'generated', 'failed')");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropIndex(
                name: "idx_submission_ai_feedbacks_claim",
                table: "submission_ai_feedbacks");

            migrationBuilder.DropCheckConstraint(
                name: "ck_submission_ai_feedbacks_generation_status",
                table: "submission_ai_feedbacks");

            migrationBuilder.DropColumn(
                name: "claimed_at",
                table: "submission_ai_feedbacks");

            migrationBuilder.DropColumn(
                name: "claimed_by",
                table: "submission_ai_feedbacks");

            migrationBuilder.AddCheckConstraint(
                name: "ck_submission_ai_feedbacks_generation_status",
                table: "submission_ai_feedbacks",
                sql: "generation_status IN ('pending', 'generated', 'failed')");
        }
    }
}
