using System;
using Microsoft.EntityFrameworkCore.Migrations;
using Npgsql.EntityFrameworkCore.PostgreSQL.Metadata;

#nullable disable

namespace Helix.Infrastructure.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class DropSavedListeningQuizzes : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "listening_question_reports");

            migrationBuilder.DropTable(
                name: "listening_quizzes");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateTable(
                name: "listening_quizzes",
                columns: table => new
                {
                    id = table.Column<long>(type: "bigint", nullable: false)
                        .Annotation("Npgsql:ValueGenerationStrategy", NpgsqlValueGenerationStrategy.IdentityByDefaultColumn),
                    cefr_level = table.Column<string>(type: "character varying(2)", maxLength: 2, nullable: false, defaultValue: "B1"),
                    channel_title = table.Column<string>(type: "character varying(200)", maxLength: 200, nullable: false),
                    covered_until_seconds = table.Column<double>(type: "double precision", nullable: false),
                    covers_whole_video = table.Column<bool>(type: "boolean", nullable: false),
                    created_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                    questions_json = table.Column<string>(type: "jsonb", nullable: false),
                    title = table.Column<string>(type: "character varying(300)", maxLength: 300, nullable: false),
                    video_id = table.Column<string>(type: "character varying(11)", maxLength: 11, nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_listening_quizzes", x => x.id);
                });

            migrationBuilder.CreateTable(
                name: "listening_question_reports",
                columns: table => new
                {
                    id = table.Column<long>(type: "bigint", nullable: false)
                        .Annotation("Npgsql:ValueGenerationStrategy", NpgsqlValueGenerationStrategy.IdentityByDefaultColumn),
                    quiz_id = table.Column<long>(type: "bigint", nullable: false),
                    student_id = table.Column<long>(type: "bigint", nullable: false),
                    created_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                    question_id = table.Column<string>(type: "character varying(10)", maxLength: 10, nullable: false),
                    reason = table.Column<string>(type: "character varying(20)", maxLength: 20, nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_listening_question_reports", x => x.id);
                    table.ForeignKey(
                        name: "FK_listening_question_reports_listening_quizzes_quiz_id",
                        column: x => x.quiz_id,
                        principalTable: "listening_quizzes",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Cascade);
                    table.ForeignKey(
                        name: "FK_listening_question_reports_users_student_id",
                        column: x => x.student_id,
                        principalTable: "users",
                        principalColumn: "user_id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateIndex(
                name: "IX_listening_question_reports_quiz_id_question_id_student_id",
                table: "listening_question_reports",
                columns: new[] { "quiz_id", "question_id", "student_id" },
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_listening_question_reports_student_id",
                table: "listening_question_reports",
                column: "student_id");

            migrationBuilder.CreateIndex(
                name: "IX_listening_quizzes_video_id_cefr_level",
                table: "listening_quizzes",
                columns: new[] { "video_id", "cefr_level" },
                unique: true);
        }
    }
}
