using System;
using Microsoft.EntityFrameworkCore.Migrations;
using Npgsql.EntityFrameworkCore.PostgreSQL.Metadata;

#nullable disable

namespace Helix.Infrastructure.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class AddStudentImportApproval : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateTable(
                name: "import_batches",
                columns: table => new
                {
                    import_batch_id = table.Column<long>(type: "bigint", nullable: false)
                        .Annotation("Npgsql:ValueGenerationStrategy", NpgsqlValueGenerationStrategy.IdentityAlwaysColumn),
                    submitted_by_id = table.Column<long>(type: "bigint", nullable: false),
                    client_request_id = table.Column<Guid>(type: "uuid", nullable: false),
                    payload_hash = table.Column<string>(type: "character varying(64)", maxLength: 64, nullable: false),
                    file_name = table.Column<string>(type: "character varying(255)", maxLength: 255, nullable: true),
                    status = table.Column<string>(type: "character varying(20)", maxLength: 20, nullable: false, defaultValue: "pending"),
                    total_records = table.Column<int>(type: "integer", nullable: false),
                    reviewed_by_id = table.Column<long>(type: "bigint", nullable: true),
                    reviewed_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: true),
                    rejection_reason = table.Column<string>(type: "character varying(500)", maxLength: 500, nullable: true),
                    created_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false, defaultValueSql: "CURRENT_TIMESTAMP"),
                    updated_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false, defaultValueSql: "CURRENT_TIMESTAMP")
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_import_batches", x => x.import_batch_id);
                    table.CheckConstraint("ck_import_batches_review", "(status = 'pending' AND reviewed_by_id IS NULL AND reviewed_at IS NULL AND rejection_reason IS NULL) OR (status = 'approved' AND reviewed_by_id IS NOT NULL AND reviewed_at IS NOT NULL AND rejection_reason IS NULL) OR (status = 'rejected' AND reviewed_by_id IS NOT NULL AND reviewed_at IS NOT NULL AND rejection_reason IS NOT NULL AND length(btrim(rejection_reason)) > 0)");
                    table.CheckConstraint("ck_import_batches_status", "status IN ('pending', 'approved', 'rejected')");
                    table.CheckConstraint("ck_import_batches_total_records", "total_records BETWEEN 1 AND 500");
                    table.ForeignKey(
                        name: "FK_import_batches_users_reviewed_by_id",
                        column: x => x.reviewed_by_id,
                        principalTable: "users",
                        principalColumn: "user_id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_import_batches_users_submitted_by_id",
                        column: x => x.submitted_by_id,
                        principalTable: "users",
                        principalColumn: "user_id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateTable(
                name: "import_batch_rows",
                columns: table => new
                {
                    import_batch_row_id = table.Column<long>(type: "bigint", nullable: false)
                        .Annotation("Npgsql:ValueGenerationStrategy", NpgsqlValueGenerationStrategy.IdentityAlwaysColumn),
                    import_batch_id = table.Column<long>(type: "bigint", nullable: false),
                    source_row_number = table.Column<int>(type: "integer", nullable: false),
                    full_name = table.Column<string>(type: "character varying(150)", maxLength: 150, nullable: false),
                    email = table.Column<string>(type: "character varying(150)", maxLength: 150, nullable: false),
                    phone = table.Column<string>(type: "character varying(20)", maxLength: 20, nullable: true),
                    pending_email = table.Column<string>(type: "character varying(150)", maxLength: 150, nullable: true),
                    created_user_id = table.Column<long>(type: "bigint", nullable: true),
                    created_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false, defaultValueSql: "CURRENT_TIMESTAMP"),
                    updated_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false, defaultValueSql: "CURRENT_TIMESTAMP")
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_import_batch_rows", x => x.import_batch_row_id);
                    table.CheckConstraint("ck_import_batch_rows_normalized_email", "email = lower(btrim(email)) AND length(email) > 0");
                    table.CheckConstraint("ck_import_batch_rows_pending_email", "pending_email IS NULL OR pending_email = email");
                    table.CheckConstraint("ck_import_batch_rows_source_row", "source_row_number BETWEEN 2 AND 1048576");
                    table.ForeignKey(
                        name: "FK_import_batch_rows_import_batches_import_batch_id",
                        column: x => x.import_batch_id,
                        principalTable: "import_batches",
                        principalColumn: "import_batch_id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_import_batch_rows_users_created_user_id",
                        column: x => x.created_user_id,
                        principalTable: "users",
                        principalColumn: "user_id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateIndex(
                name: "uq_import_batch_rows_batch_email",
                table: "import_batch_rows",
                columns: new[] { "import_batch_id", "email" },
                unique: true);

            migrationBuilder.CreateIndex(
                name: "uq_import_batch_rows_batch_source_row",
                table: "import_batch_rows",
                columns: new[] { "import_batch_id", "source_row_number" },
                unique: true);

            migrationBuilder.CreateIndex(
                name: "uq_import_batch_rows_created_user",
                table: "import_batch_rows",
                column: "created_user_id",
                unique: true,
                filter: "created_user_id IS NOT NULL");

            migrationBuilder.CreateIndex(
                name: "uq_import_batch_rows_pending_email",
                table: "import_batch_rows",
                column: "pending_email",
                unique: true,
                filter: "pending_email IS NOT NULL");

            migrationBuilder.CreateIndex(
                name: "idx_import_batches_status_created",
                table: "import_batches",
                columns: new[] { "status", "created_at", "import_batch_id" });

            migrationBuilder.CreateIndex(
                name: "idx_import_batches_submitter_created",
                table: "import_batches",
                columns: new[] { "submitted_by_id", "created_at", "import_batch_id" });

            migrationBuilder.CreateIndex(
                name: "IX_import_batches_reviewed_by_id",
                table: "import_batches",
                column: "reviewed_by_id");

            migrationBuilder.CreateIndex(
                name: "uq_import_batches_submitter_request",
                table: "import_batches",
                columns: new[] { "submitted_by_id", "client_request_id" },
                unique: true);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "import_batch_rows");

            migrationBuilder.DropTable(
                name: "import_batches");
        }
    }
}
