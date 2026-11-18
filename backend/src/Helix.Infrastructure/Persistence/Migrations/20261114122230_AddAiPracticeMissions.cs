using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Helix.Infrastructure.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class AddAiPracticeMissions : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<bool>(
                name: "is_extended",
                table: "ai_practice_sessions",
                type: "boolean",
                nullable: false,
                defaultValue: false);

            migrationBuilder.AddColumn<int>(
                name: "max_user_turns",
                table: "ai_practice_sessions",
                type: "integer",
                nullable: false,
                defaultValue: 0);

            migrationBuilder.AddColumn<string>(
                name: "objectives_json",
                table: "ai_practice_sessions",
                type: "jsonb",
                nullable: true);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropColumn(
                name: "is_extended",
                table: "ai_practice_sessions");

            migrationBuilder.DropColumn(
                name: "max_user_turns",
                table: "ai_practice_sessions");

            migrationBuilder.DropColumn(
                name: "objectives_json",
                table: "ai_practice_sessions");
        }
    }
}
