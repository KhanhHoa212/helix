using System;
using Microsoft.EntityFrameworkCore.Migrations;
using Npgsql.EntityFrameworkCore.PostgreSQL.Metadata;

#nullable disable

namespace Helix.Infrastructure.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class AddExerciseQuestionTopics : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropCheckConstraint(
                name: "ck_ai_usage_events_feature",
                table: "ai_usage_events");

            migrationBuilder.CreateTable(
                name: "exercise_question_topics",
                columns: table => new
                {
                    id = table.Column<long>(type: "bigint", nullable: false)
                        .Annotation("Npgsql:ValueGenerationStrategy", NpgsqlValueGenerationStrategy.IdentityAlwaysColumn),
                    assignment_id = table.Column<long>(type: "bigint", nullable: false),
                    question_id = table.Column<string>(type: "character varying(64)", maxLength: 64, nullable: false),
                    question_hash = table.Column<string>(type: "character varying(64)", maxLength: 64, nullable: false),
                    topic_code = table.Column<string>(type: "character varying(60)", maxLength: 60, nullable: true),
                    model = table.Column<string>(type: "character varying(80)", maxLength: 80, nullable: true),
                    checked_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_exercise_question_topics", x => x.id);
                    table.CheckConstraint("ck_exercise_question_topics_topic_code", "topic_code IS NULL OR topic_code ~ '^(grammar|vocab|reading)\\.[a-z0-9.-]+$'");
                    table.ForeignKey(
                        name: "FK_exercise_question_topics_assignments_assignment_id",
                        column: x => x.assignment_id,
                        principalTable: "assignments",
                        principalColumn: "assignment_id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.AddCheckConstraint(
                name: "ck_ai_usage_events_feature",
                table: "ai_usage_events",
                sql: "feature IN ('academic_assistant', 'exercise_extraction', 'exercise_topic_tagging', 'question_explanation', 'catalog_generation', 'catalog_completion', 'catalog_review', 'placement_feedback', 'proficiency_summary', 'submission_feedback', 'practice_conversation', 'practice_summary', 'skill_workout', 'mistake_workout', 'dictation_deck', 'listening_quiz', 'pronunciation_scoring', 'speech_synthesis')");

            migrationBuilder.CreateIndex(
                name: "uq_exercise_question_topics_assignment_question",
                table: "exercise_question_topics",
                columns: new[] { "assignment_id", "question_id" },
                unique: true);

            // Only the .NET API (the owner of the table) reads and writes the topic tags: Supabase's browser roles are shut out, as
            // for the self-study tables. Unqualified names deliberately honor the deployment/test search_path.
            migrationBuilder.Sql("""
                DO $exercise_topics_access$
                DECLARE
                  api_role text;
                  identity_sequence text;
                BEGIN
                  ALTER TABLE exercise_question_topics ENABLE ROW LEVEL SECURITY;
                  REVOKE ALL PRIVILEGES ON TABLE exercise_question_topics FROM PUBLIC;
                  identity_sequence := pg_get_serial_sequence('exercise_question_topics', 'id');
                  IF identity_sequence IS NOT NULL THEN
                    EXECUTE format('REVOKE ALL PRIVILEGES ON SEQUENCE %s FROM PUBLIC', identity_sequence);
                  END IF;
                  FOREACH api_role IN ARRAY ARRAY['anon','authenticated','service_role'] LOOP
                    IF api_role <> current_user AND EXISTS (SELECT 1 FROM pg_roles WHERE rolname = api_role) THEN
                      EXECUTE format('REVOKE ALL PRIVILEGES ON TABLE exercise_question_topics FROM %I', api_role);
                      IF identity_sequence IS NOT NULL THEN
                        EXECUTE format('REVOKE ALL PRIVILEGES ON SEQUENCE %s FROM %I', identity_sequence, api_role);
                      END IF;
                    END IF;
                  END LOOP;
                END $exercise_topics_access$;
                """);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "exercise_question_topics");

            migrationBuilder.DropCheckConstraint(
                name: "ck_ai_usage_events_feature",
                table: "ai_usage_events");

            migrationBuilder.AddCheckConstraint(
                name: "ck_ai_usage_events_feature",
                table: "ai_usage_events",
                sql: "feature IN ('academic_assistant', 'exercise_extraction', 'question_explanation', 'catalog_generation', 'catalog_completion', 'catalog_review', 'placement_feedback', 'proficiency_summary', 'submission_feedback', 'practice_conversation', 'practice_summary', 'skill_workout', 'mistake_workout', 'dictation_deck', 'listening_quiz', 'pronunciation_scoring', 'speech_synthesis')");
        }
    }
}
