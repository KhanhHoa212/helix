using System;
using Microsoft.EntityFrameworkCore.Migrations;
using Npgsql.EntityFrameworkCore.PostgreSQL.Metadata;

#nullable disable

namespace Helix.Infrastructure.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class AddAiPracticeSessions : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateTable(
                name: "ai_practice_sessions",
                columns: table => new
                {
                    id = table.Column<long>(type: "bigint", nullable: false)
                        .Annotation("Npgsql:ValueGenerationStrategy", NpgsqlValueGenerationStrategy.IdentityByDefaultColumn),
                    student_id = table.Column<long>(type: "bigint", nullable: false),
                    scenario_id = table.Column<string>(type: "character varying(100)", maxLength: 100, nullable: false),
                    scenario_title = table.Column<string>(type: "character varying(200)", maxLength: 200, nullable: false),
                    ai_role = table.Column<string>(type: "character varying(100)", maxLength: 100, nullable: false),
                    cefr_level = table.Column<string>(type: "character varying(10)", maxLength: 10, nullable: false),
                    target_skill_name = table.Column<string>(type: "character varying(100)", maxLength: 100, nullable: false),
                    status = table.Column<string>(type: "character varying(20)", maxLength: 20, nullable: false, defaultValue: "Active"),
                    completed_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: true),
                    overall_score = table.Column<int>(type: "integer", nullable: true),
                    summary_feedback_json = table.Column<string>(type: "jsonb", nullable: true),
                    created_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                    updated_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_ai_practice_sessions", x => x.id);
                    table.CheckConstraint("ck_ai_practice_sessions_overall_score", "overall_score IS NULL OR (overall_score BETWEEN 0 AND 100)");
                    table.CheckConstraint("ck_ai_practice_sessions_status", "status IN ('Active', 'Completed', 'Abandoned')");
                    table.ForeignKey(
                        name: "FK_ai_practice_sessions_users_student_id",
                        column: x => x.student_id,
                        principalTable: "users",
                        principalColumn: "user_id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateTable(
                name: "student_ai_memories",
                columns: table => new
                {
                    Id = table.Column<long>(type: "bigint", nullable: false)
                        .Annotation("Npgsql:ValueGenerationStrategy", NpgsqlValueGenerationStrategy.IdentityByDefaultColumn),
                    StudentId = table.Column<long>(type: "bigint", nullable: false),
                    EffectiveCefrLevel = table.Column<string>(type: "character varying(10)", maxLength: 10, nullable: false),
                    EffectiveCourseLevel = table.Column<int>(type: "integer", nullable: false),
                    CoreProfileJson = table.Column<string>(type: "jsonb", nullable: false),
                    SkillMasteryJson = table.Column<string>(type: "jsonb", nullable: false),
                    LearningMemoryJson = table.Column<string>(type: "jsonb", nullable: false),
                    CreatedAt = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                    UpdatedAt = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_student_ai_memories", x => x.Id);
                    table.ForeignKey(
                        name: "FK_student_ai_memories_users_StudentId",
                        column: x => x.StudentId,
                        principalTable: "users",
                        principalColumn: "user_id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateTable(
                name: "ai_practice_turns",
                columns: table => new
                {
                    id = table.Column<long>(type: "bigint", nullable: false)
                        .Annotation("Npgsql:ValueGenerationStrategy", NpgsqlValueGenerationStrategy.IdentityByDefaultColumn),
                    session_id = table.Column<long>(type: "bigint", nullable: false),
                    role = table.Column<string>(type: "character varying(20)", maxLength: 20, nullable: false),
                    content = table.Column<string>(type: "text", nullable: false),
                    audio_storage_key = table.Column<string>(type: "character varying(500)", maxLength: 500, nullable: true),
                    feedback_json = table.Column<string>(type: "jsonb", nullable: true),
                    suggested_replies_json = table.Column<string>(type: "jsonb", nullable: true),
                    created_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_ai_practice_turns", x => x.id);
                    table.ForeignKey(
                        name: "FK_ai_practice_turns_ai_practice_sessions_session_id",
                        column: x => x.session_id,
                        principalTable: "ai_practice_sessions",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateIndex(
                name: "IX_ai_practice_sessions_student_id_status",
                table: "ai_practice_sessions",
                columns: new[] { "student_id", "status" });

            migrationBuilder.CreateIndex(
                name: "IX_ai_practice_turns_session_id",
                table: "ai_practice_turns",
                column: "session_id");

            migrationBuilder.CreateIndex(
                name: "IX_student_ai_memories_StudentId",
                table: "student_ai_memories",
                column: "StudentId",
                unique: true);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "ai_practice_turns");

            migrationBuilder.DropTable(
                name: "student_ai_memories");

            migrationBuilder.DropTable(
                name: "ai_practice_sessions");
        }
    }
}
