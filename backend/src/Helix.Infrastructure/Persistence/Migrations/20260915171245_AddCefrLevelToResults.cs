using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Helix.Infrastructure.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class AddCefrLevelToResults : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<string>(
                name: "cefr_level",
                table: "assessment_results",
                type: "character varying(10)",
                maxLength: 10,
                nullable: true);

            // Backfill existing rows using each assessment's own thresholds,
            // mirroring AssessmentScoring.MapToCefr (A1-A2 → Beginner bucket, etc.).
            migrationBuilder.Sql("""
                UPDATE assessment_results r
                SET cefr_level = CASE
                    WHEN r.percent >= (a.intermediate_threshold + 100) / 2 THEN 'c2'
                    WHEN r.percent >= a.intermediate_threshold THEN 'c1'
                    WHEN r.percent >= (a.elementary_threshold + a.intermediate_threshold) / 2 THEN 'b2'
                    WHEN r.percent >= a.elementary_threshold THEN 'b1'
                    WHEN r.percent >= a.elementary_threshold / 2 THEN 'a2'
                    ELSE 'a1'
                END
                FROM assessments a
                WHERE a.assessment_id = r.assessment_id;
                """);

            migrationBuilder.AlterColumn<string>(
                name: "cefr_level",
                table: "assessment_results",
                type: "character varying(10)",
                maxLength: 10,
                nullable: false,
                defaultValue: "a1",
                oldClrType: typeof(string),
                oldType: "character varying(10)",
                oldMaxLength: 10,
                oldNullable: true);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropColumn(
                name: "cefr_level",
                table: "assessment_results");
        }
    }
}
