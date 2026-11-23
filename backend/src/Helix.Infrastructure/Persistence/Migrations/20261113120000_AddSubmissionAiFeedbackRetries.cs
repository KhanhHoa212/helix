using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Helix.Infrastructure.Persistence.Migrations;

public partial class AddSubmissionAiFeedbackRetries : Migration
{
    protected override void Up(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.AddColumn<int>(
            name: "attempt_count",
            table: "submission_ai_feedbacks",
            type: "integer",
            nullable: false,
            defaultValue: 0);

        migrationBuilder.AddColumn<DateTimeOffset>(
            name: "next_attempt_at",
            table: "submission_ai_feedbacks",
            type: "timestamp with time zone",
            nullable: true);

        migrationBuilder.AddCheckConstraint(
            name: "ck_submission_ai_feedbacks_attempt_count",
            table: "submission_ai_feedbacks",
            sql: "attempt_count >= 0");

        migrationBuilder.CreateIndex(
            name: "idx_submission_ai_feedbacks_retry",
            table: "submission_ai_feedbacks",
            columns: new[] { "generation_status", "next_attempt_at", "created_at" });
    }

    protected override void Down(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.DropIndex(
            name: "idx_submission_ai_feedbacks_retry",
            table: "submission_ai_feedbacks");

        migrationBuilder.DropCheckConstraint(
            name: "ck_submission_ai_feedbacks_attempt_count",
            table: "submission_ai_feedbacks");

        migrationBuilder.DropColumn(
            name: "attempt_count",
            table: "submission_ai_feedbacks");

        migrationBuilder.DropColumn(
            name: "next_attempt_at",
            table: "submission_ai_feedbacks");
    }
}
