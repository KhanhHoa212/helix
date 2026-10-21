using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Helix.Infrastructure.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class AddSessionMaterialsAndSubmissionIdempotency : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<Guid>(
                name: "idempotency_key",
                table: "submissions",
                type: "uuid",
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "request_fingerprint",
                table: "submissions",
                type: "character varying(64)",
                maxLength: 64,
                nullable: true);

            migrationBuilder.CreateTable(
                name: "session_materials",
                columns: table => new
                {
                    session_id = table.Column<long>(type: "bigint", nullable: false),
                    material_id = table.Column<long>(type: "bigint", nullable: false),
                    display_order = table.Column<short>(type: "smallint", nullable: false, defaultValue: (short)0),
                    attached_by = table.Column<long>(type: "bigint", nullable: false),
                    attached_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false, defaultValueSql: "CURRENT_TIMESTAMP")
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_session_materials", x => new { x.session_id, x.material_id });
                    table.CheckConstraint("ck_session_materials_display_order", "display_order >= 0");
                    table.ForeignKey(
                        name: "FK_session_materials_materials_material_id",
                        column: x => x.material_id,
                        principalTable: "materials",
                        principalColumn: "material_id",
                        onDelete: ReferentialAction.Cascade);
                    table.ForeignKey(
                        name: "FK_session_materials_sessions_session_id",
                        column: x => x.session_id,
                        principalTable: "sessions",
                        principalColumn: "session_id",
                        onDelete: ReferentialAction.Cascade);
                    table.ForeignKey(
                        name: "FK_session_materials_users_attached_by",
                        column: x => x.attached_by,
                        principalTable: "users",
                        principalColumn: "user_id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateIndex(
                name: "uq_submission_idempotency",
                table: "submissions",
                columns: new[] { "assignment_id", "student_id", "idempotency_key" },
                unique: true);

            migrationBuilder.CreateIndex(
                name: "idx_session_materials_order",
                table: "session_materials",
                columns: new[] { "session_id", "display_order" });

            migrationBuilder.CreateIndex(
                name: "IX_session_materials_attached_by",
                table: "session_materials",
                column: "attached_by");

            migrationBuilder.CreateIndex(
                name: "IX_session_materials_material_id",
                table: "session_materials",
                column: "material_id");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "session_materials");

            migrationBuilder.DropIndex(
                name: "uq_submission_idempotency",
                table: "submissions");

            migrationBuilder.DropColumn(
                name: "idempotency_key",
                table: "submissions");

            migrationBuilder.DropColumn(
                name: "request_fingerprint",
                table: "submissions");

        }
    }
}
