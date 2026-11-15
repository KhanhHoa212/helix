using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Helix.Infrastructure.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class AddToeicVocabularyGame : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateTable(
                name: "vocab_study_sessions",
                columns: table => new
                {
                    id = table.Column<Guid>(type: "uuid", nullable: false),
                    student_id = table.Column<long>(type: "bigint", nullable: false),
                    list_no = table.Column<int>(type: "integer", nullable: false),
                    lesson_no = table.Column<int>(type: "integer", nullable: false),
                    study_date = table.Column<DateOnly>(type: "date", nullable: false),
                    active_seconds = table.Column<int>(type: "integer", nullable: false),
                    rewarded_minutes = table.Column<int>(type: "integer", nullable: false),
                    paid_minutes = table.Column<int>(type: "integer", nullable: false),
                    started_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                    last_activity_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_vocab_study_sessions", x => x.id);
                    table.CheckConstraint("ck_vocab_study_sessions_lesson", "list_no BETWEEN 1 AND 23 AND lesson_no BETWEEN 1 AND 3");
                    table.CheckConstraint("ck_vocab_study_sessions_time", "active_seconds >= 0 AND rewarded_minutes >= 0 AND paid_minutes BETWEEN 0 AND rewarded_minutes");
                    table.ForeignKey(
                        name: "FK_vocab_study_sessions_users_student_id",
                        column: x => x.student_id,
                        principalTable: "users",
                        principalColumn: "user_id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateTable(
                name: "vocab_test_attempts",
                columns: table => new
                {
                    id = table.Column<Guid>(type: "uuid", nullable: false),
                    student_id = table.Column<long>(type: "bigint", nullable: false),
                    list_no = table.Column<int>(type: "integer", nullable: false),
                    lesson_no = table.Column<int>(type: "integer", nullable: false),
                    study_date = table.Column<DateOnly>(type: "date", nullable: false),
                    questions_json = table.Column<string>(type: "jsonb", nullable: false),
                    question_count = table.Column<int>(type: "integer", nullable: false),
                    correct_count = table.Column<int>(type: "integer", nullable: false),
                    finished = table.Column<bool>(type: "boolean", nullable: false),
                    perfect = table.Column<bool>(type: "boolean", nullable: false),
                    coins = table.Column<int>(type: "integer", nullable: false),
                    paid = table.Column<bool>(type: "boolean", nullable: false),
                    started_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                    finished_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_vocab_test_attempts", x => x.id);
                    table.CheckConstraint("ck_vocab_test_attempts_lesson", "list_no BETWEEN 1 AND 23 AND lesson_no BETWEEN 1 AND 3");
                    table.CheckConstraint("ck_vocab_test_attempts_score", "question_count > 0 AND correct_count BETWEEN 0 AND question_count AND coins >= 0");
                    table.ForeignKey(
                        name: "FK_vocab_test_attempts_users_student_id",
                        column: x => x.student_id,
                        principalTable: "users",
                        principalColumn: "user_id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateTable(
                name: "vocab_word_progress",
                columns: table => new
                {
                    student_id = table.Column<long>(type: "bigint", nullable: false),
                    word_key = table.Column<string>(type: "character varying(8)", maxLength: 8, nullable: false),
                    correct_count = table.Column<int>(type: "integer", nullable: false),
                    wrong_count = table.Column<int>(type: "integer", nullable: false),
                    streak = table.Column<int>(type: "integer", nullable: false),
                    last_seen_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_vocab_word_progress", x => new { x.student_id, x.word_key });
                    table.CheckConstraint("ck_vocab_word_progress_counts", "correct_count >= 0 AND wrong_count >= 0 AND streak >= 0");
                    table.ForeignKey(
                        name: "FK_vocab_word_progress_users_student_id",
                        column: x => x.student_id,
                        principalTable: "users",
                        principalColumn: "user_id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateIndex(
                name: "idx_vocab_study_sessions_student_day",
                table: "vocab_study_sessions",
                columns: new[] { "student_id", "study_date", "list_no", "lesson_no" });

            migrationBuilder.CreateIndex(
                name: "idx_vocab_test_attempts_student_day",
                table: "vocab_test_attempts",
                columns: new[] { "student_id", "study_date", "list_no", "lesson_no" });

            migrationBuilder.CreateIndex(
                name: "idx_vocab_test_attempts_student_lesson",
                table: "vocab_test_attempts",
                columns: new[] { "student_id", "list_no", "lesson_no", "finished" });

            // Vocabulary rewards feed the pond wallet, so only the .NET backend (table owner) may touch them.
            migrationBuilder.Sql("""
                DO $vocab_access$
                DECLARE
                  vocab_table text;
                  api_role text;
                BEGIN
                  FOREACH vocab_table IN ARRAY ARRAY['vocab_study_sessions','vocab_test_attempts','vocab_word_progress'] LOOP
                    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', vocab_table);
                    EXECUTE format('REVOKE ALL PRIVILEGES ON TABLE %I FROM PUBLIC', vocab_table);
                    FOREACH api_role IN ARRAY ARRAY['anon','authenticated','service_role'] LOOP
                      IF api_role <> current_user AND EXISTS (SELECT 1 FROM pg_roles WHERE rolname = api_role) THEN
                        EXECUTE format('REVOKE ALL PRIVILEGES ON TABLE %I FROM %I', vocab_table, api_role);
                      END IF;
                    END LOOP;
                  END LOOP;
                END $vocab_access$;
                """);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "vocab_study_sessions");

            migrationBuilder.DropTable(
                name: "vocab_test_attempts");

            migrationBuilder.DropTable(
                name: "vocab_word_progress");
        }
    }
}
