using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Helix.Infrastructure.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class AddDolphinRankScore : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropIndex(
                name: "idx_student_dolphins_leaderboard",
                table: "student_dolphins");

            migrationBuilder.AddColumn<double>(
                name: "rank_score",
                table: "student_dolphins",
                type: "double precision",
                nullable: false,
                defaultValue: 0.0);

            // Same formula as PondCatalog.RankScore: ln(gain above 5 kg) + stored day * -ln(0.97).
            // DateOnly.DayNumber counts days from 0001-01-01, which date subtraction reproduces.
            migrationBuilder.Sql("""
                UPDATE student_dolphins
                SET rank_score = CASE
                    WHEN weight_grams::bigint + stored_nutrition_grams > 5000
                    THEN ln((weight_grams::bigint + stored_nutrition_grams - 5000)::double precision)
                         + (weight_updated_on - DATE '0001-01-01')::double precision * -ln(0.97::double precision)
                    ELSE 0
                END;
                """);

            migrationBuilder.CreateIndex(
                name: "idx_student_dolphins_rank",
                table: "student_dolphins",
                columns: new[] { "rank_score", "coins_earned_total", "id" },
                descending: new[] { true, true, false });
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropIndex(
                name: "idx_student_dolphins_rank",
                table: "student_dolphins");

            migrationBuilder.DropColumn(
                name: "rank_score",
                table: "student_dolphins");

            migrationBuilder.CreateIndex(
                name: "idx_student_dolphins_leaderboard",
                table: "student_dolphins",
                columns: new[] { "weight_grams", "coins_earned_total" });
        }
    }
}
