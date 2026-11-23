using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Helix.Infrastructure.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class SecureDolphinPondAccess : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            // The .NET API's database owner writes these tables. Supabase's browser
            // roles must neither read another student's inventory nor edit coins.
            // Unqualified names deliberately honor the deployment/test search_path.
            migrationBuilder.Sql("""
                DO $pond_access$
                DECLARE
                  pond_table text;
                  api_role text;
                  identity_sequence text;
                BEGIN
                  FOREACH pond_table IN ARRAY ARRAY['student_dolphins','dolphin_coin_entries','dolphin_inventory_items'] LOOP
                    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', pond_table);
                    EXECUTE format('REVOKE ALL PRIVILEGES ON TABLE %I FROM PUBLIC', pond_table);
                    identity_sequence := pg_get_serial_sequence(pond_table, 'id');
                    IF identity_sequence IS NOT NULL THEN
                      EXECUTE format('REVOKE ALL PRIVILEGES ON SEQUENCE %s FROM PUBLIC', identity_sequence);
                    END IF;
                    FOREACH api_role IN ARRAY ARRAY['anon','authenticated','service_role'] LOOP
                      IF api_role <> current_user AND EXISTS (SELECT 1 FROM pg_roles WHERE rolname = api_role) THEN
                        EXECUTE format('REVOKE ALL PRIVILEGES ON TABLE %I FROM %I', pond_table, api_role);
                        IF identity_sequence IS NOT NULL THEN
                          EXECUTE format('REVOKE ALL PRIVILEGES ON SEQUENCE %s FROM %I', identity_sequence, api_role);
                        END IF;
                      END IF;
                    END LOOP;
                  END LOOP;
                END $pond_access$;
                """);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            throw new NotSupportedException("Pond access hardening requires an explicitly reviewed rollback; browser write access is never restored automatically.");
        }
    }
}
