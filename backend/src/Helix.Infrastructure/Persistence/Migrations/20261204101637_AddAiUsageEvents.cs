using System;
using Microsoft.EntityFrameworkCore.Migrations;
using Npgsql.EntityFrameworkCore.PostgreSQL.Metadata;

#nullable disable

namespace Helix.Infrastructure.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class AddAiUsageEvents : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateTable(
                name: "ai_usage_events",
                columns: table => new
                {
                    event_id = table.Column<long>(type: "bigint", nullable: false)
                        .Annotation("Npgsql:ValueGenerationStrategy", NpgsqlValueGenerationStrategy.IdentityAlwaysColumn),
                    feature = table.Column<string>(type: "character varying(40)", maxLength: 40, nullable: false),
                    occurred_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                    local_day = table.Column<DateOnly>(type: "date", nullable: false),
                    user_id = table.Column<long>(type: "bigint", nullable: true),
                    outcome = table.Column<string>(type: "character varying(20)", maxLength: 20, nullable: false),
                    error_code = table.Column<string>(type: "character varying(64)", maxLength: 64, nullable: true),
                    model = table.Column<string>(type: "character varying(100)", maxLength: 100, nullable: true),
                    requests = table.Column<short>(type: "smallint", nullable: false),
                    used_fallback_model = table.Column<bool>(type: "boolean", nullable: false, defaultValue: false),
                    input_tokens = table.Column<int>(type: "integer", nullable: true),
                    output_tokens = table.Column<int>(type: "integer", nullable: true),
                    thinking_tokens = table.Column<int>(type: "integer", nullable: true),
                    latency_ms = table.Column<int>(type: "integer", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_ai_usage_events", x => x.event_id);
                    table.CheckConstraint("ck_ai_usage_events_feature", "feature IN ('academic_assistant', 'exercise_extraction', 'question_explanation', 'catalog_generation', 'catalog_completion', 'catalog_review', 'placement_feedback', 'proficiency_summary', 'submission_feedback', 'practice_conversation', 'practice_summary', 'skill_workout', 'mistake_workout', 'dictation_deck', 'listening_quiz', 'pronunciation_scoring', 'speech_synthesis')");
                    table.CheckConstraint("ck_ai_usage_events_outcome", "outcome IN ('succeeded', 'failed', 'canceled')");
                    table.ForeignKey(
                        name: "FK_ai_usage_events_users_user_id",
                        column: x => x.user_id,
                        principalTable: "users",
                        principalColumn: "user_id",
                        onDelete: ReferentialAction.SetNull);
                });

            migrationBuilder.CreateIndex(
                name: "idx_ai_usage_events_day",
                table: "ai_usage_events",
                column: "local_day");

            migrationBuilder.CreateIndex(
                name: "idx_ai_usage_events_feature_day",
                table: "ai_usage_events",
                columns: new[] { "feature", "local_day" });

            migrationBuilder.CreateIndex(
                name: "idx_ai_usage_events_feature_occurred",
                table: "ai_usage_events",
                columns: new[] { "feature", "occurred_at" });

            migrationBuilder.CreateIndex(
                name: "idx_ai_usage_events_occurred",
                table: "ai_usage_events",
                column: "occurred_at");

            migrationBuilder.CreateIndex(
                name: "idx_ai_usage_events_user",
                table: "ai_usage_events",
                column: "user_id");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "ai_usage_events");
        }
    }
}
