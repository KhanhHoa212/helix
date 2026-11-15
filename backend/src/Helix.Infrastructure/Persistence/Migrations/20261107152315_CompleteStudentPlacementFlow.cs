using System;
using Microsoft.EntityFrameworkCore.Migrations;
using Npgsql.EntityFrameworkCore.PostgreSQL.Metadata;

#nullable disable

namespace Helix.Infrastructure.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class CompleteStudentPlacementFlow : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateTable(
                name: "placement_item_presentations",
                columns: table => new
                {
                    id = table.Column<long>(type: "bigint", nullable: false)
                        .Annotation("Npgsql:ValueGenerationStrategy", NpgsqlValueGenerationStrategy.IdentityAlwaysColumn),
                    delivery_item_id = table.Column<long>(type: "bigint", nullable: false),
                    presented_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                    ability_snapshot_json = table.Column<string>(type: "jsonb", nullable: false),
                    created_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                    updated_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_placement_item_presentations", x => x.id);
                    table.ForeignKey(
                        name: "FK_placement_item_presentations_delivery_items_delivery_item_id",
                        column: x => x.delivery_item_id,
                        principalTable: "delivery_items",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateTable(
                name: "placement_result_feedback",
                columns: table => new
                {
                    id = table.Column<long>(type: "bigint", nullable: false)
                        .Annotation("Npgsql:ValueGenerationStrategy", NpgsqlValueGenerationStrategy.IdentityAlwaysColumn),
                    result_estimate_id = table.Column<long>(type: "bigint", nullable: false),
                    language = table.Column<string>(type: "character varying(2)", maxLength: 2, nullable: false),
                    status = table.Column<string>(type: "character varying(20)", maxLength: 20, nullable: false),
                    model = table.Column<string>(type: "character varying(100)", maxLength: 100, nullable: false),
                    prompt_version = table.Column<string>(type: "character varying(100)", maxLength: 100, nullable: false),
                    summary_json = table.Column<string>(type: "jsonb", nullable: false),
                    evidence_fingerprint = table.Column<string>(type: "character varying(64)", maxLength: 64, nullable: false),
                    error_code = table.Column<string>(type: "character varying(120)", maxLength: 120, nullable: true),
                    lease_until = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: true),
                    finished_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: true),
                    created_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                    updated_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_placement_result_feedback", x => x.id);
                    table.CheckConstraint("ck_placement_feedback_language", "language IN ('en','vi')");
                    table.CheckConstraint("ck_placement_feedback_status", "status IN ('Pending','Generating','Completed','Failed')");
                    table.ForeignKey(
                        name: "FK_placement_result_feedback_result_estimates_result_estimate_~",
                        column: x => x.result_estimate_id,
                        principalTable: "result_estimates",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateIndex(
                name: "IX_placement_item_presentations_delivery_item_id",
                table: "placement_item_presentations",
                column: "delivery_item_id",
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_placement_result_feedback_result_estimate_id_language_promp~",
                table: "placement_result_feedback",
                columns: new[] { "result_estimate_id", "language", "prompt_version" },
                unique: true);
            migrationBuilder.Sql("""
                CREATE FUNCTION guard_placement_item_presentation() RETURNS trigger LANGUAGE plpgsql AS $$
                DECLARE parent delivery_blocks;
                BEGIN
                  IF TG_OP <> 'INSERT' THEN RAISE EXCEPTION 'DELIVERY_PRESENTATION_IMMUTABLE: preserve question exposure'; END IF;
                  SELECT block.* INTO parent FROM delivery_blocks block JOIN delivery_items item ON item.block_id=block.id
                    WHERE item.id=NEW.delivery_item_id FOR UPDATE OF block;
                  IF parent.status IS DISTINCT FROM 'Delivered' OR NOT EXISTS (
                    SELECT 1 FROM assessment_attempts attempt JOIN attempt_delivery_snapshots snapshot ON snapshot.attempt_id=attempt.attempt_id
                    WHERE attempt.attempt_id=parent.assessment_attempt_id AND attempt.status='in_progress'
                      AND snapshot.algorithm_version='adaptive-placement-rule-v2') THEN
                    RAISE EXCEPTION 'DELIVERY_PRESENTATION_SCOPE: require an open per-item Placement attempt';
                  END IF;
                  IF EXISTS (SELECT 1 FROM delivery_items earlier JOIN delivery_items current ON current.id=NEW.delivery_item_id
                    WHERE earlier.block_id=current.block_id AND earlier.sequence_no<current.sequence_no
                      AND NOT EXISTS (SELECT 1 FROM delivery_responses response WHERE response.delivery_item_id=earlier.id)) THEN
                    RAISE EXCEPTION 'DELIVERY_PRESENTATION_ORDER: submit the current question first';
                  END IF;
                  IF jsonb_typeof(NEW.ability_snapshot_json)<>'object' THEN
                    RAISE EXCEPTION 'DELIVERY_PRESENTATION_SCOPE: retain the selection evidence';
                  END IF;
                  RETURN NEW;
                END $$;
                CREATE TRIGGER placement_item_presentation_guard BEFORE INSERT OR UPDATE OR DELETE ON placement_item_presentations
                  FOR EACH ROW EXECUTE FUNCTION guard_placement_item_presentation();
                """);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder) =>
            throw new NotSupportedException("Preserve Placement attempts and AI feedback. Use a forward repair migration.");
    }
}
