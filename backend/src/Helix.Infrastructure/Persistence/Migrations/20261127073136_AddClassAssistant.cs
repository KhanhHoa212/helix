using System;
using Microsoft.EntityFrameworkCore.Migrations;
using Npgsql.EntityFrameworkCore.PostgreSQL.Metadata;

#nullable disable

namespace Helix.Infrastructure.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class AddClassAssistant : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateTable(
                name: "assistant_conversations",
                columns: table => new
                {
                    conversation_id = table.Column<long>(type: "bigint", nullable: false)
                        .Annotation("Npgsql:ValueGenerationStrategy", NpgsqlValueGenerationStrategy.IdentityAlwaysColumn),
                    user_id = table.Column<long>(type: "bigint", nullable: false),
                    title = table.Column<string>(type: "character varying(200)", maxLength: 200, nullable: true),
                    status = table.Column<string>(type: "character varying(30)", maxLength: 30, nullable: false, defaultValue: "drafting"),
                    current_draft = table.Column<string>(type: "jsonb", nullable: true),
                    created_class_id = table.Column<long>(type: "bigint", nullable: true),
                    user_message_count = table.Column<int>(type: "integer", nullable: false, defaultValue: 0),
                    assistant_message_count = table.Column<int>(type: "integer", nullable: false, defaultValue: 0),
                    ai_error_count = table.Column<int>(type: "integer", nullable: false, defaultValue: 0),
                    thumbs_up_count = table.Column<int>(type: "integer", nullable: false, defaultValue: 0),
                    thumbs_down_count = table.Column<int>(type: "integer", nullable: false, defaultValue: 0),
                    input_tokens_total = table.Column<long>(type: "bigint", nullable: false, defaultValue: 0L),
                    output_tokens_total = table.Column<long>(type: "bigint", nullable: false, defaultValue: 0L),
                    latency_ms_total = table.Column<long>(type: "bigint", nullable: false, defaultValue: 0L),
                    last_message_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false, defaultValueSql: "CURRENT_TIMESTAMP"),
                    deleted_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: true),
                    content_purged_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: true),
                    created_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false, defaultValueSql: "CURRENT_TIMESTAMP"),
                    updated_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false, defaultValueSql: "CURRENT_TIMESTAMP")
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_assistant_conversations", x => x.conversation_id);
                    table.CheckConstraint("ck_assistant_conversations_status", "status IN ('drafting', 'completed')");
                    table.ForeignKey(
                        name: "FK_assistant_conversations_classes_created_class_id",
                        column: x => x.created_class_id,
                        principalTable: "classes",
                        principalColumn: "class_id",
                        onDelete: ReferentialAction.SetNull);
                    table.ForeignKey(
                        name: "FK_assistant_conversations_users_user_id",
                        column: x => x.user_id,
                        principalTable: "users",
                        principalColumn: "user_id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateTable(
                name: "assistant_messages",
                columns: table => new
                {
                    message_id = table.Column<long>(type: "bigint", nullable: false)
                        .Annotation("Npgsql:ValueGenerationStrategy", NpgsqlValueGenerationStrategy.IdentityAlwaysColumn),
                    conversation_id = table.Column<long>(type: "bigint", nullable: false),
                    client_message_id = table.Column<Guid>(type: "uuid", nullable: true),
                    role = table.Column<string>(type: "character varying(20)", maxLength: 20, nullable: false),
                    kind = table.Column<string>(type: "character varying(30)", maxLength: 30, nullable: false),
                    content = table.Column<string>(type: "text", nullable: false),
                    payload = table.Column<string>(type: "jsonb", nullable: true),
                    model = table.Column<string>(type: "character varying(100)", maxLength: 100, nullable: true),
                    prompt_version = table.Column<string>(type: "character varying(100)", maxLength: 100, nullable: true),
                    error_code = table.Column<string>(type: "character varying(100)", maxLength: 100, nullable: true),
                    input_tokens = table.Column<int>(type: "integer", nullable: true),
                    output_tokens = table.Column<int>(type: "integer", nullable: true),
                    latency_ms = table.Column<int>(type: "integer", nullable: true),
                    feedback = table.Column<short>(type: "smallint", nullable: true),
                    feedback_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: true),
                    created_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_assistant_messages", x => x.message_id);
                    table.CheckConstraint("ck_assistant_messages_feedback", "feedback IS NULL OR feedback IN (-1, 1)");
                    table.CheckConstraint("ck_assistant_messages_kind", "kind IN ('text', 'draft_edit', 'error', 'class_created')");
                    table.CheckConstraint("ck_assistant_messages_role", "role IN ('user', 'assistant', 'system')");
                    table.ForeignKey(
                        name: "FK_assistant_messages_assistant_conversations_conversation_id",
                        column: x => x.conversation_id,
                        principalTable: "assistant_conversations",
                        principalColumn: "conversation_id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateIndex(
                name: "idx_assistant_conversations_created_class",
                table: "assistant_conversations",
                column: "created_class_id");

            migrationBuilder.CreateIndex(
                name: "idx_assistant_conversations_last_message",
                table: "assistant_conversations",
                column: "last_message_at",
                filter: "content_purged_at IS NULL");

            migrationBuilder.CreateIndex(
                name: "idx_assistant_conversations_user_last",
                table: "assistant_conversations",
                columns: new[] { "user_id", "last_message_at" },
                descending: new[] { false, true },
                filter: "deleted_at IS NULL AND content_purged_at IS NULL");

            migrationBuilder.CreateIndex(
                name: "idx_assistant_messages_conversation",
                table: "assistant_messages",
                columns: new[] { "conversation_id", "message_id" });

            migrationBuilder.CreateIndex(
                name: "uq_assistant_messages_client_message_id",
                table: "assistant_messages",
                column: "client_message_id",
                unique: true,
                filter: "client_message_id IS NOT NULL");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "assistant_messages");

            migrationBuilder.DropTable(
                name: "assistant_conversations");
        }
    }
}
