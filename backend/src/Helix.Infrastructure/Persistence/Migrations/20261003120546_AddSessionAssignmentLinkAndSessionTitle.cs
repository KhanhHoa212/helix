using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Helix.Infrastructure.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class AddSessionAssignmentLinkAndSessionTitle : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<string>(
                name: "title",
                table: "sessions",
                type: "character varying(255)",
                maxLength: 255,
                nullable: true);

            migrationBuilder.AddColumn<long>(
                name: "session_id",
                table: "assignments",
                type: "bigint",
                nullable: true);

            migrationBuilder.CreateIndex(
                name: "idx_assignments_class_session",
                table: "assignments",
                columns: new[] { "class_id", "session_id" });

            migrationBuilder.CreateIndex(
                name: "IX_assignments_session_id",
                table: "assignments",
                column: "session_id");

            migrationBuilder.AddForeignKey(
                name: "FK_assignments_sessions_session_id",
                table: "assignments",
                column: "session_id",
                principalTable: "sessions",
                principalColumn: "session_id",
                onDelete: ReferentialAction.Restrict);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropForeignKey(
                name: "FK_assignments_sessions_session_id",
                table: "assignments");

            migrationBuilder.DropIndex(
                name: "idx_assignments_class_session",
                table: "assignments");

            migrationBuilder.DropIndex(
                name: "IX_assignments_session_id",
                table: "assignments");

            migrationBuilder.DropColumn(
                name: "title",
                table: "sessions");

            migrationBuilder.DropColumn(
                name: "session_id",
                table: "assignments");
        }
    }
}
