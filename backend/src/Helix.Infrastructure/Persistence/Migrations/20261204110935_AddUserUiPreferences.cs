using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Helix.Infrastructure.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class AddUserUiPreferences : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<string>(
                name: "nav_layout",
                table: "users",
                type: "character varying(16)",
                maxLength: 16,
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "ui_theme",
                table: "users",
                type: "character varying(24)",
                maxLength: 24,
                nullable: true);

            migrationBuilder.AddCheckConstraint(
                name: "ck_users_nav_layout",
                table: "users",
                sql: "nav_layout IS NULL OR nav_layout IN ('header', 'sidebar')");

            migrationBuilder.AddCheckConstraint(
                name: "ck_users_ui_theme",
                table: "users",
                sql: "ui_theme IS NULL OR ui_theme IN ('light', 'paper', 'dusk', 'lagoon')");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropCheckConstraint(
                name: "ck_users_nav_layout",
                table: "users");

            migrationBuilder.DropCheckConstraint(
                name: "ck_users_ui_theme",
                table: "users");

            migrationBuilder.DropColumn(
                name: "nav_layout",
                table: "users");

            migrationBuilder.DropColumn(
                name: "ui_theme",
                table: "users");
        }
    }
}
