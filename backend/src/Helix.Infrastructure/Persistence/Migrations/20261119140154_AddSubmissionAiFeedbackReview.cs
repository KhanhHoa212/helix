using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Helix.Infrastructure.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class AddSubmissionAiFeedbackReview : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<string>(
                name: "released_overall_feedback",
                table: "submission_ai_feedbacks",
                type: "text",
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "released_per_question_json",
                table: "submission_ai_feedbacks",
                type: "jsonb",
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "review_status",
                table: "submission_ai_feedbacks",
                type: "character varying(20)",
                maxLength: 20,
                nullable: false,
                defaultValue: "pending");

            migrationBuilder.AddColumn<DateTimeOffset>(
                name: "reviewed_at",
                table: "submission_ai_feedbacks",
                type: "timestamp with time zone",
                nullable: true);

            migrationBuilder.AddColumn<long>(
                name: "reviewed_by",
                table: "submission_ai_feedbacks",
                type: "bigint",
                nullable: true);

            migrationBuilder.CreateIndex(
                name: "idx_submission_ai_feedbacks_reviewed_by",
                table: "submission_ai_feedbacks",
                column: "reviewed_by");

            migrationBuilder.AddCheckConstraint(
                name: "ck_submission_ai_feedbacks_review_audit",
                table: "submission_ai_feedbacks",
                sql: "review_status <> 'approved' OR (reviewed_by IS NOT NULL AND reviewed_at IS NOT NULL)");

            migrationBuilder.AddCheckConstraint(
                name: "ck_submission_ai_feedbacks_review_status",
                table: "submission_ai_feedbacks",
                sql: "review_status IN ('pending', 'approved')");

            migrationBuilder.AddForeignKey(
                name: "FK_submission_ai_feedbacks_users_reviewed_by",
                table: "submission_ai_feedbacks",
                column: "reviewed_by",
                principalTable: "users",
                principalColumn: "user_id",
                onDelete: ReferentialAction.Restrict);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropForeignKey(
                name: "FK_submission_ai_feedbacks_users_reviewed_by",
                table: "submission_ai_feedbacks");

            migrationBuilder.DropIndex(
                name: "idx_submission_ai_feedbacks_reviewed_by",
                table: "submission_ai_feedbacks");

            migrationBuilder.DropCheckConstraint(
                name: "ck_submission_ai_feedbacks_review_audit",
                table: "submission_ai_feedbacks");

            migrationBuilder.DropCheckConstraint(
                name: "ck_submission_ai_feedbacks_review_status",
                table: "submission_ai_feedbacks");

            migrationBuilder.DropColumn(
                name: "released_overall_feedback",
                table: "submission_ai_feedbacks");

            migrationBuilder.DropColumn(
                name: "released_per_question_json",
                table: "submission_ai_feedbacks");

            migrationBuilder.DropColumn(
                name: "review_status",
                table: "submission_ai_feedbacks");

            migrationBuilder.DropColumn(
                name: "reviewed_at",
                table: "submission_ai_feedbacks");

            migrationBuilder.DropColumn(
                name: "reviewed_by",
                table: "submission_ai_feedbacks");
        }
    }
}
