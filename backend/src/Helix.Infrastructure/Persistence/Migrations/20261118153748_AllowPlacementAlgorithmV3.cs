using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Helix.Infrastructure.Persistence.Migrations
{
    /// <summary>
    /// Lets Placement tests of algorithm v3 show their questions. The guard on question presentations only accepted attempts whose
    /// algorithm was exactly v2; it now accepts v2 and v3. Nothing else changes: the function is replaced in place, so the trigger that
    /// uses it keeps working for every test in progress.
    /// </summary>
    public partial class AllowPlacementAlgorithmV3 : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.Sql("""
                CREATE OR REPLACE FUNCTION guard_placement_item_presentation() RETURNS trigger LANGUAGE plpgsql AS $$
                DECLARE parent delivery_blocks;
                BEGIN
                  IF TG_OP <> 'INSERT' THEN RAISE EXCEPTION 'DELIVERY_PRESENTATION_IMMUTABLE: preserve question exposure'; END IF;
                  SELECT block.* INTO parent FROM delivery_blocks block JOIN delivery_items item ON item.block_id=block.id
                    WHERE item.id=NEW.delivery_item_id FOR UPDATE OF block;
                  IF parent.status IS DISTINCT FROM 'Delivered' OR NOT EXISTS (
                    SELECT 1 FROM assessment_attempts attempt JOIN attempt_delivery_snapshots snapshot ON snapshot.attempt_id=attempt.attempt_id
                    WHERE attempt.attempt_id=parent.assessment_attempt_id AND attempt.status='in_progress'
                      AND snapshot.algorithm_version IN ('adaptive-placement-rule-v2','adaptive-placement-rule-v3')) THEN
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
                """);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder) =>
            throw new NotSupportedException("Tests of algorithm v3 may exist. Use a forward repair migration.");
    }
}
