using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Helix.Infrastructure.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class SeparateCatalogPreparationFromPlacementCutover : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<DateTimeOffset>(
                name: "legacy_placement_retired_at",
                table: "catalog_banks",
                type: "timestamp with time zone",
                nullable: true);

            migrationBuilder.AddColumn<long>(
                name: "legacy_placement_retired_by",
                table: "catalog_banks",
                type: "bigint",
                nullable: true);

            migrationBuilder.CreateIndex(
                name: "IX_catalog_banks_legacy_placement_retired_by",
                table: "catalog_banks",
                column: "legacy_placement_retired_by");

            migrationBuilder.AddCheckConstraint(
                name: "ck_catalog_legacy_cutover_pair",
                table: "catalog_banks",
                sql: "(legacy_placement_retired_at IS NULL) = (legacy_placement_retired_by IS NULL)");

            migrationBuilder.AddForeignKey(
                name: "FK_catalog_banks_users_legacy_placement_retired_by",
                table: "catalog_banks",
                column: "legacy_placement_retired_by",
                principalTable: "users",
                principalColumn: "user_id",
                onDelete: ReferentialAction.Restrict);
            migrationBuilder.Sql("""
                CREATE FUNCTION guard_catalog_legacy_cutover() RETURNS trigger LANGUAGE plpgsql AS $$
                BEGIN
                  IF TG_OP='UPDATE' AND OLD.legacy_placement_retired_at IS NOT NULL AND
                    (OLD.legacy_placement_retired_at,OLD.legacy_placement_retired_by,OLD.management_scope,OLD.bank_id)
                    IS DISTINCT FROM
                    (NEW.legacy_placement_retired_at,NEW.legacy_placement_retired_by,NEW.management_scope,NEW.bank_id)
                  THEN RAISE EXCEPTION 'CATALOG_CUTOVER_IMMUTABLE: preserve the explicit rollout record'; END IF;
                  IF NEW.legacy_placement_retired_at IS NOT NULL AND (TG_OP='INSERT' OR OLD.legacy_placement_retired_at IS NULL) AND
                    (NEW.management_scope<>'CoordinatorShared' OR NOT EXISTS
                      (SELECT 1 FROM question_banks WHERE bank_id=NEW.bank_id AND type='placement') OR NOT EXISTS
                      (SELECT 1 FROM users WHERE user_id=NEW.legacy_placement_retired_by AND role='coordinator' AND status='active'))
                  THEN RAISE EXCEPTION 'CATALOG_CUTOVER_SCOPE: an active Coordinator and shared Placement bank are required'; END IF;
                  RETURN NEW;
                END $$;
                CREATE TRIGGER catalog_legacy_cutover_guard BEFORE INSERT OR UPDATE ON catalog_banks
                  FOR EACH ROW EXECUTE FUNCTION guard_catalog_legacy_cutover();
                """);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder) =>
            throw new NotSupportedException("Preserve explicit Placement rollout history. Use a forward repair migration.");
    }
}
