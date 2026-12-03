using System;
using Microsoft.EntityFrameworkCore.Migrations;
using Npgsql.EntityFrameworkCore.PostgreSQL.Metadata;

#nullable disable

namespace Helix.Infrastructure.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class AddAssistantTurnMetrics : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateTable(
                name: "assistant_turn_metrics",
                columns: table => new
                {
                    metric_id = table.Column<long>(type: "bigint", nullable: false)
                        .Annotation("Npgsql:ValueGenerationStrategy", NpgsqlValueGenerationStrategy.IdentityAlwaysColumn),
                    conversation_id = table.Column<long>(type: "bigint", nullable: false),
                    occurred_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                    path = table.Column<string>(type: "character varying(30)", maxLength: 30, nullable: false),
                    model = table.Column<string>(type: "character varying(100)", maxLength: 100, nullable: true),
                    prompt_version = table.Column<string>(type: "character varying(100)", maxLength: 100, nullable: true),
                    succeeded = table.Column<bool>(type: "boolean", nullable: false),
                    error_code = table.Column<string>(type: "character varying(64)", maxLength: 64, nullable: true),
                    input_tokens = table.Column<int>(type: "integer", nullable: true),
                    output_tokens = table.Column<int>(type: "integer", nullable: true),
                    latency_ms = table.Column<int>(type: "integer", nullable: false),
                    tool_hops = table.Column<short>(type: "smallint", nullable: true),
                    used_fallback_model = table.Column<bool>(type: "boolean", nullable: false, defaultValue: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_assistant_turn_metrics", x => x.metric_id);
                    table.CheckConstraint("ck_assistant_turn_metrics_path", "path IN ('agent', 'interpreter', 'interpreter_fallback')");
                    table.ForeignKey(
                        name: "FK_assistant_turn_metrics_assistant_conversations_conversation~",
                        column: x => x.conversation_id,
                        principalTable: "assistant_conversations",
                        principalColumn: "conversation_id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateIndex(
                name: "idx_assistant_turn_metrics_conversation",
                table: "assistant_turn_metrics",
                column: "conversation_id");

            migrationBuilder.CreateIndex(
                name: "idx_assistant_turn_metrics_occurred_at",
                table: "assistant_turn_metrics",
                column: "occurred_at");

            // Keep the turn history that still exists: one row per answered assistant message that has a prompt version.
            // Rows deleted before this migration (purged chats) cannot be recovered. Tool hops and the fallback model were
            // not recorded then, so they stay null and false. Any agent prompt version (class-assistant-agent-*) means the agent; anything else is the interpreter.
            migrationBuilder.Sql(@"
INSERT INTO assistant_turn_metrics
    (conversation_id, occurred_at, path, model, prompt_version, succeeded, error_code,
     input_tokens, output_tokens, latency_ms, tool_hops, used_fallback_model)
SELECT m.conversation_id,
       m.created_at,
       CASE WHEN m.prompt_version LIKE 'class-assistant-agent%' THEN 'agent' ELSE 'interpreter' END,
       m.model,
       m.prompt_version,
       m.kind <> 'error',
       CASE WHEN m.kind = 'error' THEN LEFT(m.error_code, 64) ELSE NULL END,
       m.input_tokens,
       m.output_tokens,
       COALESCE(m.latency_ms, 0),
       NULL,
       FALSE
FROM assistant_messages m
WHERE m.role = 'assistant' AND m.prompt_version IS NOT NULL
ORDER BY m.message_id;");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "assistant_turn_metrics");
        }
    }
}
