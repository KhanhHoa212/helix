using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Helix.Infrastructure.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class AddAssistantProgramCourse : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropCheckConstraint(
                name: "ck_assistant_messages_kind",
                table: "assistant_messages");

            migrationBuilder.AddColumn<DateTimeOffset>(
                name: "class_created_at",
                table: "assistant_conversations",
                type: "timestamp with time zone",
                nullable: true);

            migrationBuilder.AddColumn<DateTimeOffset>(
                name: "course_created_at",
                table: "assistant_conversations",
                type: "timestamp with time zone",
                nullable: true);

            migrationBuilder.AddColumn<long>(
                name: "created_course_id",
                table: "assistant_conversations",
                type: "bigint",
                nullable: true);

            migrationBuilder.AddColumn<long>(
                name: "created_program_id",
                table: "assistant_conversations",
                type: "bigint",
                nullable: true);

            migrationBuilder.AddColumn<DateTimeOffset>(
                name: "program_created_at",
                table: "assistant_conversations",
                type: "timestamp with time zone",
                nullable: true);

            // Conversations that already created a class: the moment of the class_created message, else the last message.
            migrationBuilder.Sql("""
                UPDATE assistant_conversations c
                SET class_created_at = COALESCE(
                    (SELECT min(m.created_at) FROM assistant_messages m
                     WHERE m.conversation_id = c.conversation_id AND m.kind = 'class_created'),
                    c.last_message_at)
                WHERE c.status = 'completed';
                """);

            migrationBuilder.AddCheckConstraint(
                name: "ck_assistant_messages_kind",
                table: "assistant_messages",
                sql: "kind IN ('text', 'draft_edit', 'error', 'class_created', 'program_created', 'course_created')");

            migrationBuilder.CreateIndex(
                name: "idx_assistant_conversations_created_course",
                table: "assistant_conversations",
                column: "created_course_id");

            migrationBuilder.CreateIndex(
                name: "idx_assistant_conversations_created_program",
                table: "assistant_conversations",
                column: "created_program_id");

            migrationBuilder.AddForeignKey(
                name: "FK_assistant_conversations_courses_created_course_id",
                table: "assistant_conversations",
                column: "created_course_id",
                principalTable: "courses",
                principalColumn: "course_id",
                onDelete: ReferentialAction.SetNull);

            migrationBuilder.AddForeignKey(
                name: "FK_assistant_conversations_programs_created_program_id",
                table: "assistant_conversations",
                column: "created_program_id",
                principalTable: "programs",
                principalColumn: "program_id",
                onDelete: ReferentialAction.SetNull);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropForeignKey(
                name: "FK_assistant_conversations_courses_created_course_id",
                table: "assistant_conversations");

            migrationBuilder.DropForeignKey(
                name: "FK_assistant_conversations_programs_created_program_id",
                table: "assistant_conversations");

            migrationBuilder.DropCheckConstraint(
                name: "ck_assistant_messages_kind",
                table: "assistant_messages");

            migrationBuilder.DropIndex(
                name: "idx_assistant_conversations_created_course",
                table: "assistant_conversations");

            migrationBuilder.DropIndex(
                name: "idx_assistant_conversations_created_program",
                table: "assistant_conversations");

            migrationBuilder.DropColumn(
                name: "class_created_at",
                table: "assistant_conversations");

            migrationBuilder.DropColumn(
                name: "course_created_at",
                table: "assistant_conversations");

            migrationBuilder.DropColumn(
                name: "created_course_id",
                table: "assistant_conversations");

            migrationBuilder.DropColumn(
                name: "created_program_id",
                table: "assistant_conversations");

            migrationBuilder.DropColumn(
                name: "program_created_at",
                table: "assistant_conversations");

            // Keep the creation notices readable by the older application, which cannot decode their actions.
            migrationBuilder.Sql("""
                UPDATE assistant_messages
                SET kind = 'text', payload = NULL
                WHERE kind IN ('program_created', 'course_created');
                """);

            migrationBuilder.AddCheckConstraint(
                name: "ck_assistant_messages_kind",
                table: "assistant_messages",
                sql: "kind IN ('text', 'draft_edit', 'error', 'class_created')");
        }
    }
}
