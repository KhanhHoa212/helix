using System;
using Microsoft.EntityFrameworkCore.Migrations;
using Npgsql.EntityFrameworkCore.PostgreSQL.Metadata;

#nullable disable

namespace Helix.Infrastructure.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class AddSelfStudy : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateTable(
                name: "self_study_sessions",
                columns: table => new
                {
                    id = table.Column<long>(type: "bigint", nullable: false)
                        .Annotation("Npgsql:ValueGenerationStrategy", NpgsqlValueGenerationStrategy.IdentityAlwaysColumn),
                    student_id = table.Column<long>(type: "bigint", nullable: false),
                    skill = table.Column<string>(type: "character varying(24)", maxLength: 24, nullable: false),
                    practice_level = table.Column<string>(type: "character varying(8)", maxLength: 8, nullable: false),
                    focus_label_key = table.Column<string>(type: "character varying(60)", maxLength: 60, nullable: true),
                    reason_code = table.Column<string>(type: "character varying(32)", maxLength: 32, nullable: false),
                    passage_json = table.Column<string>(type: "jsonb", nullable: true),
                    status = table.Column<string>(type: "character varying(12)", maxLength: 12, nullable: false),
                    question_count = table.Column<int>(type: "integer", nullable: false),
                    correct_count = table.Column<int>(type: "integer", nullable: false, defaultValue: 0),
                    created_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                    updated_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                    ended_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_self_study_sessions", x => x.id);
                    table.CheckConstraint("ck_self_study_sessions_counts", "question_count > 0 AND correct_count >= 0 AND correct_count <= question_count");
                    table.CheckConstraint("ck_self_study_sessions_ended", "(status = 'InProgress') = (ended_at IS NULL)");
                    table.CheckConstraint("ck_self_study_sessions_level", "practice_level IN ('PreA1', 'A1', 'A2', 'B1', 'B2', 'C1', 'C2')");
                    table.CheckConstraint("ck_self_study_sessions_passage_object", "passage_json IS NULL OR jsonb_typeof(passage_json) = 'object'");
                    table.CheckConstraint("ck_self_study_sessions_skill", "skill IN ('Grammar', 'Vocabulary', 'Reading')");
                    table.CheckConstraint("ck_self_study_sessions_status", "status IN ('InProgress', 'Completed', 'Abandoned')");
                    table.ForeignKey(
                        name: "FK_self_study_sessions_users_student_id",
                        column: x => x.student_id,
                        principalTable: "users",
                        principalColumn: "user_id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateTable(
                name: "self_study_items",
                columns: table => new
                {
                    id = table.Column<long>(type: "bigint", nullable: false)
                        .Annotation("Npgsql:ValueGenerationStrategy", NpgsqlValueGenerationStrategy.IdentityAlwaysColumn),
                    session_id = table.Column<long>(type: "bigint", nullable: false),
                    position = table.Column<int>(type: "integer", nullable: false),
                    question_version_id = table.Column<long>(type: "bigint", nullable: false),
                    family_id = table.Column<long>(type: "bigint", nullable: false),
                    source = table.Column<string>(type: "character varying(10)", maxLength: 10, nullable: false),
                    is_review = table.Column<bool>(type: "boolean", nullable: false),
                    detail_label = table.Column<string>(type: "character varying(60)", maxLength: 60, nullable: true),
                    detail_label_key = table.Column<string>(type: "character varying(60)", maxLength: 60, nullable: true),
                    snapshot_json = table.Column<string>(type: "jsonb", nullable: false),
                    selected_keys_json = table.Column<string>(type: "jsonb", nullable: true),
                    is_correct = table.Column<bool>(type: "boolean", nullable: true),
                    answered_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_self_study_items", x => x.id);
                    table.CheckConstraint("ck_self_study_items_answer_shape", "(answered_at IS NULL) = (selected_keys_json IS NULL) AND (answered_at IS NULL) = (is_correct IS NULL)");
                    table.CheckConstraint("ck_self_study_items_label_pair", "(detail_label IS NULL) = (detail_label_key IS NULL)");
                    table.CheckConstraint("ck_self_study_items_position", "position >= 1");
                    table.CheckConstraint("ck_self_study_items_selected_array", "selected_keys_json IS NULL OR jsonb_typeof(selected_keys_json) = 'array'");
                    table.CheckConstraint("ck_self_study_items_snapshot_object", "jsonb_typeof(snapshot_json) = 'object'");
                    table.CheckConstraint("ck_self_study_items_source", "source IN ('Approved', 'AiDraft')");
                    table.ForeignKey(
                        name: "FK_self_study_items_question_content_versions_question_version~",
                        column: x => x.question_version_id,
                        principalTable: "question_content_versions",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_self_study_items_question_families_family_id",
                        column: x => x.family_id,
                        principalTable: "question_families",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_self_study_items_self_study_sessions_session_id",
                        column: x => x.session_id,
                        principalTable: "self_study_sessions",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateTable(
                name: "self_study_question_reports",
                columns: table => new
                {
                    id = table.Column<long>(type: "bigint", nullable: false)
                        .Annotation("Npgsql:ValueGenerationStrategy", NpgsqlValueGenerationStrategy.IdentityAlwaysColumn),
                    item_id = table.Column<long>(type: "bigint", nullable: false),
                    student_id = table.Column<long>(type: "bigint", nullable: false),
                    question_version_id = table.Column<long>(type: "bigint", nullable: false),
                    reason = table.Column<string>(type: "character varying(20)", maxLength: 20, nullable: false),
                    note = table.Column<string>(type: "character varying(500)", maxLength: 500, nullable: true),
                    status = table.Column<string>(type: "character varying(10)", maxLength: 10, nullable: false),
                    resolved_by = table.Column<long>(type: "bigint", nullable: true),
                    resolved_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: true),
                    created_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_self_study_question_reports", x => x.id);
                    table.CheckConstraint("ck_self_study_question_reports_reason", "reason IN ('WrongAnswer', 'Ambiguous', 'BadExplanation', 'Typo', 'Other')");
                    table.CheckConstraint("ck_self_study_question_reports_resolved", "(status = 'Resolved') = (resolved_at IS NOT NULL)");
                    table.CheckConstraint("ck_self_study_question_reports_status", "status IN ('Open', 'Resolved')");
                    table.ForeignKey(
                        name: "FK_self_study_question_reports_question_content_versions_quest~",
                        column: x => x.question_version_id,
                        principalTable: "question_content_versions",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_self_study_question_reports_self_study_items_item_id",
                        column: x => x.item_id,
                        principalTable: "self_study_items",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_self_study_question_reports_users_resolved_by",
                        column: x => x.resolved_by,
                        principalTable: "users",
                        principalColumn: "user_id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_self_study_question_reports_users_student_id",
                        column: x => x.student_id,
                        principalTable: "users",
                        principalColumn: "user_id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateIndex(
                name: "IX_self_study_items_family_id",
                table: "self_study_items",
                column: "family_id");

            migrationBuilder.CreateIndex(
                name: "IX_self_study_items_question_version_id",
                table: "self_study_items",
                column: "question_version_id");

            migrationBuilder.CreateIndex(
                name: "IX_self_study_items_session_id_position",
                table: "self_study_items",
                columns: new[] { "session_id", "position" },
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_self_study_items_session_id_question_version_id",
                table: "self_study_items",
                columns: new[] { "session_id", "question_version_id" },
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_self_study_question_reports_item_id",
                table: "self_study_question_reports",
                column: "item_id");

            migrationBuilder.CreateIndex(
                name: "IX_self_study_question_reports_question_version_id_status",
                table: "self_study_question_reports",
                columns: new[] { "question_version_id", "status" });

            migrationBuilder.CreateIndex(
                name: "IX_self_study_question_reports_resolved_by",
                table: "self_study_question_reports",
                column: "resolved_by");

            migrationBuilder.CreateIndex(
                name: "IX_self_study_question_reports_student_id_created_at",
                table: "self_study_question_reports",
                columns: new[] { "student_id", "created_at" });

            migrationBuilder.CreateIndex(
                name: "IX_self_study_question_reports_student_id_question_version_id",
                table: "self_study_question_reports",
                columns: new[] { "student_id", "question_version_id" },
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_self_study_sessions_student_id_status_ended_at",
                table: "self_study_sessions",
                columns: new[] { "student_id", "status", "ended_at" },
                descending: new[] { false, false, true });

            migrationBuilder.CreateIndex(
                name: "uq_self_study_sessions_open",
                table: "self_study_sessions",
                columns: new[] { "student_id", "skill" },
                unique: true,
                filter: "status = 'InProgress'");

            // A session keeps the answer key of every question it gave, so only the .NET API (the owner of these tables) may
            // reach them: Supabase's browser roles are shut out, as for the dolphin and listening tables.
            // Unqualified names deliberately honor the deployment/test search_path.
            migrationBuilder.Sql("""
                DO $self_study_access$
                DECLARE
                  study_table text;
                  api_role text;
                  identity_sequence text;
                BEGIN
                  FOREACH study_table IN ARRAY ARRAY['self_study_sessions','self_study_items','self_study_question_reports'] LOOP
                    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', study_table);
                    EXECUTE format('REVOKE ALL PRIVILEGES ON TABLE %I FROM PUBLIC', study_table);
                    identity_sequence := pg_get_serial_sequence(study_table, 'id');
                    IF identity_sequence IS NOT NULL THEN
                      EXECUTE format('REVOKE ALL PRIVILEGES ON SEQUENCE %s FROM PUBLIC', identity_sequence);
                    END IF;
                    FOREACH api_role IN ARRAY ARRAY['anon','authenticated','service_role'] LOOP
                      IF api_role <> current_user AND EXISTS (SELECT 1 FROM pg_roles WHERE rolname = api_role) THEN
                        EXECUTE format('REVOKE ALL PRIVILEGES ON TABLE %I FROM %I', study_table, api_role);
                        IF identity_sequence IS NOT NULL THEN
                          EXECUTE format('REVOKE ALL PRIVILEGES ON SEQUENCE %s FROM %I', identity_sequence, api_role);
                        END IF;
                      END IF;
                    END LOOP;
                  END LOOP;
                END $self_study_access$;
                """);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "self_study_question_reports");

            migrationBuilder.DropTable(
                name: "self_study_items");

            migrationBuilder.DropTable(
                name: "self_study_sessions");
        }
    }
}
