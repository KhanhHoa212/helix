using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Helix.Infrastructure.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class AddPondWebLoginRewards : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateTable(
                name: "dolphin_login_days",
                columns: table => new
                {
                    student_id = table.Column<long>(type: "bigint", nullable: false),
                    date = table.Column<DateOnly>(type: "date", nullable: false),
                    streak = table.Column<int>(type: "integer", nullable: false),
                    coins = table.Column<int>(type: "integer", nullable: false),
                    paid = table.Column<bool>(type: "boolean", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_dolphin_login_days", x => new { x.student_id, x.date });
                    table.CheckConstraint("ck_dolphin_login_days_coins", "coins > 0");
                    table.CheckConstraint("ck_dolphin_login_days_streak", "streak > 0");
                    table.ForeignKey(
                        name: "FK_dolphin_login_days_users_student_id",
                        column: x => x.student_id,
                        principalTable: "users",
                        principalColumn: "user_id",
                        onDelete: ReferentialAction.Cascade);
                });

            // Approved scope: the new login bank and exactly the two AI reward-source tables.
            // .NET uses its database owner; direct Data API roles cannot forge reward inputs.
            migrationBuilder.Sql("""
                DO $reward_access$
                DECLARE
                  reward_table text;
                  api_role text;
                  identity_sequence text;
                BEGIN
                  FOREACH reward_table IN ARRAY ARRAY['dolphin_login_days','ai_practice_sessions','ai_practice_turns'] LOOP
                    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', reward_table);
                    EXECUTE format('REVOKE ALL PRIVILEGES ON TABLE %I FROM PUBLIC', reward_table);
                    identity_sequence := NULL;
                    IF reward_table <> 'dolphin_login_days' THEN
                      identity_sequence := pg_get_serial_sequence(reward_table, 'id');
                    END IF;
                    IF identity_sequence IS NOT NULL THEN
                      EXECUTE format('REVOKE ALL PRIVILEGES ON SEQUENCE %s FROM PUBLIC', identity_sequence);
                    END IF;
                    FOREACH api_role IN ARRAY ARRAY['anon','authenticated','service_role'] LOOP
                      IF api_role <> current_user AND EXISTS (SELECT 1 FROM pg_roles WHERE rolname = api_role) THEN
                        EXECUTE format('REVOKE ALL PRIVILEGES ON TABLE %I FROM %I', reward_table, api_role);
                        IF identity_sequence IS NOT NULL THEN
                          EXECUTE format('REVOKE ALL PRIVILEGES ON SEQUENCE %s FROM %I', identity_sequence, api_role);
                        END IF;
                      END IF;
                    END LOOP;
                  END LOOP;
                END $reward_access$;
                """);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            throw new NotSupportedException("Reward-source protection requires a reviewed rollback; browser write access is not restored automatically.");
        }
    }
}
