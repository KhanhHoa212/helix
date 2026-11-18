using System;
using Microsoft.EntityFrameworkCore.Migrations;
using Npgsql.EntityFrameworkCore.PostgreSQL.Metadata;

#nullable disable

namespace Helix.Infrastructure.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class AddListeningQuizResults : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateTable(
                name: "listening_question_reports",
                columns: table => new
                {
                    id = table.Column<long>(type: "bigint", nullable: false)
                        .Annotation("Npgsql:ValueGenerationStrategy", NpgsqlValueGenerationStrategy.IdentityByDefaultColumn),
                    quiz_id = table.Column<long>(type: "bigint", nullable: false),
                    question_id = table.Column<string>(type: "character varying(10)", maxLength: 10, nullable: false),
                    student_id = table.Column<long>(type: "bigint", nullable: false),
                    reason = table.Column<string>(type: "character varying(20)", maxLength: 20, nullable: false),
                    created_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false)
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

            migrationBuilder.CreateTable(
                name: "listening_quiz_attempts",
                columns: table => new
                {
                    id = table.Column<long>(type: "bigint", nullable: false)
                        .Annotation("Npgsql:ValueGenerationStrategy", NpgsqlValueGenerationStrategy.IdentityByDefaultColumn),
                    student_id = table.Column<long>(type: "bigint", nullable: false),
                    video_id = table.Column<string>(type: "character varying(11)", maxLength: 11, nullable: false),
                    total_questions = table.Column<int>(type: "integer", nullable: false),
                    first_try_correct = table.Column<int>(type: "integer", nullable: false),
                    final_correct = table.Column<int>(type: "integer", nullable: false),
                    answers_json = table.Column<string>(type: "jsonb", nullable: false),
                    created_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_listening_quiz_attempts", x => x.id);
                    table.CheckConstraint("ck_listening_quiz_attempts_counts", "first_try_correct >= 0 AND first_try_correct <= final_correct AND final_correct <= total_questions");
                    table.ForeignKey(
                        name: "FK_listening_quiz_attempts_users_student_id",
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
                name: "IX_listening_quiz_attempts_student_id_video_id",
                table: "listening_quiz_attempts",
                columns: new[] { "student_id", "video_id" });

            // Only the .NET API reads and writes these; Supabase's browser roles get no access.
            migrationBuilder.Sql("""
                DO $listening_results_access$
                DECLARE
                  listening_table text;
                  api_role text;
                  identity_sequence text;
                BEGIN
                  FOREACH listening_table IN ARRAY ARRAY['listening_quiz_attempts','listening_question_reports'] LOOP
                    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', listening_table);
                    EXECUTE format('REVOKE ALL PRIVILEGES ON TABLE %I FROM PUBLIC', listening_table);
                    identity_sequence := pg_get_serial_sequence(listening_table, 'id');
                    IF identity_sequence IS NOT NULL THEN
                      EXECUTE format('REVOKE ALL PRIVILEGES ON SEQUENCE %s FROM PUBLIC', identity_sequence);
                    END IF;
                    FOREACH api_role IN ARRAY ARRAY['anon','authenticated','service_role'] LOOP
                      IF api_role <> current_user AND EXISTS (SELECT 1 FROM pg_roles WHERE rolname = api_role) THEN
                        EXECUTE format('REVOKE ALL PRIVILEGES ON TABLE %I FROM %I', listening_table, api_role);
                        IF identity_sequence IS NOT NULL THEN
                          EXECUTE format('REVOKE ALL PRIVILEGES ON SEQUENCE %s FROM %I', identity_sequence, api_role);
                        END IF;
                      END IF;
                    END LOOP;
                  END LOOP;
                END $listening_results_access$;
                """);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "listening_question_reports");

            migrationBuilder.DropTable(
                name: "listening_quiz_attempts");
        }
    }
}
