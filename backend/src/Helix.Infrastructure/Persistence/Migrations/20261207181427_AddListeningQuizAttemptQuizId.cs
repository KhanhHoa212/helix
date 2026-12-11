using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Helix.Infrastructure.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class AddListeningQuizAttemptQuizId : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<string>(
                name: "quiz_id",
                table: "listening_quiz_attempts",
                type: "character varying(64)",
                maxLength: 64,
                nullable: true);

            migrationBuilder.CreateIndex(
                name: "IX_listening_quiz_attempts_student_id_quiz_id",
                table: "listening_quiz_attempts",
                columns: new[] { "student_id", "quiz_id" },
                unique: true,
                filter: "quiz_id IS NOT NULL");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropIndex(
                name: "IX_listening_quiz_attempts_student_id_quiz_id",
                table: "listening_quiz_attempts");

            migrationBuilder.DropColumn(
                name: "quiz_id",
                table: "listening_quiz_attempts");
        }
    }
}
