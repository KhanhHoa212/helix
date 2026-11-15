using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Helix.Infrastructure.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class AddDolphinFeedingStyles : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<string>(
                name: "diet_history",
                table: "student_dolphins",
                type: "character varying(160)",
                maxLength: 160,
                nullable: false,
                defaultValue: "");

            migrationBuilder.AddColumn<int>(
                name: "feeding_cycle",
                table: "student_dolphins",
                type: "integer",
                nullable: false,
                defaultValue: 0);

            migrationBuilder.AddColumn<int>(
                name: "stored_nutrition_grams",
                table: "student_dolphins",
                type: "integer",
                nullable: false,
                defaultValue: 0);

            migrationBuilder.AddCheckConstraint(
                name: "ck_student_dolphins_feeding_cycle",
                table: "student_dolphins",
                sql: "feeding_cycle BETWEEN 0 AND 2");

            migrationBuilder.AddCheckConstraint(
                name: "ck_student_dolphins_nutrition",
                table: "student_dolphins",
                sql: "stored_nutrition_grams >= 0 AND weight_grams::bigint + stored_nutrition_grams <= 2147483647");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropCheckConstraint(
                name: "ck_student_dolphins_feeding_cycle",
                table: "student_dolphins");

            migrationBuilder.DropCheckConstraint(
                name: "ck_student_dolphins_nutrition",
                table: "student_dolphins");

            migrationBuilder.DropColumn(
                name: "diet_history",
                table: "student_dolphins");

            migrationBuilder.DropColumn(
                name: "feeding_cycle",
                table: "student_dolphins");

            migrationBuilder.DropColumn(
                name: "stored_nutrition_grams",
                table: "student_dolphins");
        }
    }
}
