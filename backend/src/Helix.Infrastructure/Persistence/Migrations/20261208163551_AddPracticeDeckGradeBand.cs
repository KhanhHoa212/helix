using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Helix.Infrastructure.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class AddPracticeDeckGradeBand : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<string>(
                name: "grade_band",
                table: "practice_decks",
                type: "character varying(16)",
                maxLength: 16,
                nullable: false,
                defaultValue: "Cap2");

            migrationBuilder.Sql(
                """
                UPDATE practice_decks
                SET grade_band = CASE
                    WHEN cefr_level = 'A1' THEN 'Cap1'
                    WHEN cefr_level = 'A2' THEN 'Cap2'
                    ELSE 'Cap3'
                END;
                """);

            migrationBuilder.AddCheckConstraint(
                name: "ck_practice_decks_grade_band",
                table: "practice_decks",
                sql: "grade_band IN ('Cap1', 'Cap2', 'Cap3')");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropCheckConstraint(
                name: "ck_practice_decks_grade_band",
                table: "practice_decks");

            migrationBuilder.DropColumn(
                name: "grade_band",
                table: "practice_decks");
        }
    }
}
