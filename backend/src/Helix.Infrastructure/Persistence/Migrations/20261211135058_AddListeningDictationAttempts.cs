using System;
using Microsoft.EntityFrameworkCore.Migrations;
using Npgsql.EntityFrameworkCore.PostgreSQL.Metadata;

#nullable disable

namespace Helix.Infrastructure.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class AddListeningDictationAttempts : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateTable(
                name: "listening_dictation_attempts",
                columns: table => new
                {
                    id = table.Column<long>(type: "bigint", nullable: false)
                        .Annotation("Npgsql:ValueGenerationStrategy", NpgsqlValueGenerationStrategy.IdentityByDefaultColumn),
                    student_id = table.Column<long>(type: "bigint", nullable: false),
                    video_id = table.Column<string>(type: "character varying(11)", maxLength: 11, nullable: false),
                    dictation_id = table.Column<string>(type: "character varying(64)", maxLength: 64, nullable: false),
                    cefr_level = table.Column<string>(type: "character varying(4)", maxLength: 4, nullable: false),
                    total_sentences = table.Column<int>(type: "integer", nullable: false),
                    correct_sentences = table.Column<int>(type: "integer", nullable: false),
                    total_words = table.Column<int>(type: "integer", nullable: false),
                    correct_words = table.Column<int>(type: "integer", nullable: false),
                    answers_json = table.Column<string>(type: "jsonb", nullable: false),
                    created_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_listening_dictation_attempts", x => x.id);
                    table.CheckConstraint("ck_listening_dictation_attempts_counts", "correct_sentences >= 0 AND correct_sentences <= total_sentences AND correct_words >= 0 AND correct_words <= total_words");
                    table.ForeignKey(
                        name: "FK_listening_dictation_attempts_users_student_id",
                        column: x => x.student_id,
                        principalTable: "users",
                        principalColumn: "user_id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateIndex(
                name: "IX_listening_dictation_attempts_student_id_dictation_id",
                table: "listening_dictation_attempts",
                columns: new[] { "student_id", "dictation_id" },
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_listening_dictation_attempts_student_id_video_id",
                table: "listening_dictation_attempts",
                columns: new[] { "student_id", "video_id" });
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "listening_dictation_attempts");
        }
    }
}
