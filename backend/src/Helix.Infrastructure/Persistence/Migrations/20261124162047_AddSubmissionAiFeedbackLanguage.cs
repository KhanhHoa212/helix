using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Helix.Infrastructure.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class AddSubmissionAiFeedbackLanguage : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<string>(
                name: "feedback_language",
                table: "submission_ai_feedbacks",
                type: "character varying(2)",
                maxLength: 2,
                nullable: true);

            migrationBuilder.AddCheckConstraint(
                name: "ck_submission_ai_feedbacks_feedback_language",
                table: "submission_ai_feedbacks",
                sql: "feedback_language IS NULL OR feedback_language IN ('vi', 'en')");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropCheckConstraint(
                name: "ck_submission_ai_feedbacks_feedback_language",
                table: "submission_ai_feedbacks");

            migrationBuilder.DropColumn(
                name: "feedback_language",
                table: "submission_ai_feedbacks");
        }
    }
}
