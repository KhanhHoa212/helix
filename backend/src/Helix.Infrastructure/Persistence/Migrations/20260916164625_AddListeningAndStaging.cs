using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Helix.Infrastructure.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class AddListeningAndStaging : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<int>(
                name: "allowed_plays",
                table: "questions",
                type: "integer",
                nullable: false,
                defaultValue: 0);

            migrationBuilder.AddColumn<string>(
                name: "audio_storage_key",
                table: "questions",
                type: "character varying(500)",
                maxLength: 500,
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "audio_transcript",
                table: "questions",
                type: "text",
                nullable: true);

            migrationBuilder.AddColumn<decimal>(
                name: "branch_threshold",
                table: "assessments",
                type: "numeric(5,2)",
                precision: 5,
                scale: 2,
                nullable: false,
                defaultValue: 50m);

            migrationBuilder.AddColumn<bool>(
                name: "is_staged",
                table: "assessments",
                type: "boolean",
                nullable: false,
                defaultValue: false);

            migrationBuilder.AddColumn<short>(
                name: "display_stage",
                table: "assessment_questions",
                type: "smallint",
                nullable: false,
                defaultValue: (short)1);

            migrationBuilder.AddColumn<short>(
                name: "branch_stage",
                table: "assessment_attempts",
                type: "smallint",
                nullable: true);

            migrationBuilder.AddColumn<short>(
                name: "current_stage",
                table: "assessment_attempts",
                type: "smallint",
                nullable: false,
                defaultValue: (short)1);

            migrationBuilder.AddCheckConstraint(
                name: "ck_assessments_branch_threshold",
                table: "assessments",
                sql: "branch_threshold >= 0 AND branch_threshold <= 100");

            migrationBuilder.AddCheckConstraint(
                name: "ck_assessment_questions_stage",
                table: "assessment_questions",
                sql: "display_stage BETWEEN 1 AND 3");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropCheckConstraint(
                name: "ck_assessments_branch_threshold",
                table: "assessments");

            migrationBuilder.DropCheckConstraint(
                name: "ck_assessment_questions_stage",
                table: "assessment_questions");

            migrationBuilder.DropColumn(
                name: "allowed_plays",
                table: "questions");

            migrationBuilder.DropColumn(
                name: "audio_storage_key",
                table: "questions");

            migrationBuilder.DropColumn(
                name: "audio_transcript",
                table: "questions");

            migrationBuilder.DropColumn(
                name: "branch_threshold",
                table: "assessments");

            migrationBuilder.DropColumn(
                name: "is_staged",
                table: "assessments");

            migrationBuilder.DropColumn(
                name: "display_stage",
                table: "assessment_questions");

            migrationBuilder.DropColumn(
                name: "branch_stage",
                table: "assessment_attempts");

            migrationBuilder.DropColumn(
                name: "current_stage",
                table: "assessment_attempts");
        }
    }
}
