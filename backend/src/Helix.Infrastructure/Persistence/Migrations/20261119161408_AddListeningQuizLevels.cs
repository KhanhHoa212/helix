using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Helix.Infrastructure.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class AddListeningQuizLevels : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropIndex(
                name: "IX_listening_quizzes_video_id",
                table: "listening_quizzes");

            migrationBuilder.AddColumn<string>(
                name: "cefr_level",
                table: "listening_quizzes",
                type: "character varying(2)",
                maxLength: 2,
                nullable: false,
                defaultValue: "B1");

            migrationBuilder.CreateIndex(
                name: "IX_listening_quizzes_video_id_cefr_level",
                table: "listening_quizzes",
                columns: new[] { "video_id", "cefr_level" },
                unique: true);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            // Only one quiz per video fits the old unique index: keep the B1 one (what older quizzes counted as).
            migrationBuilder.Sql("DELETE FROM listening_quizzes WHERE cefr_level <> 'B1';");

            migrationBuilder.DropIndex(
                name: "IX_listening_quizzes_video_id_cefr_level",
                table: "listening_quizzes");

            migrationBuilder.DropColumn(
                name: "cefr_level",
                table: "listening_quizzes");

            migrationBuilder.CreateIndex(
                name: "IX_listening_quizzes_video_id",
                table: "listening_quizzes",
                column: "video_id",
                unique: true);
        }
    }
}
