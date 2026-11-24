using System;
using Microsoft.EntityFrameworkCore.Migrations;
using Npgsql.EntityFrameworkCore.PostgreSQL.Metadata;

#nullable disable

namespace Helix.Infrastructure.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class AddGoogleCalendarConnections : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateTable(
                name: "google_calendar_connections",
                columns: table => new
                {
                    id = table.Column<long>(type: "bigint", nullable: false)
                        .Annotation("Npgsql:ValueGenerationStrategy", NpgsqlValueGenerationStrategy.IdentityByDefaultColumn),
                    user_id = table.Column<long>(type: "bigint", nullable: false),
                    connection_key = table.Column<string>(type: "character varying(32)", maxLength: 32, nullable: false),
                    google_subject = table.Column<string>(type: "character varying(255)", maxLength: 255, nullable: true),
                    account_email = table.Column<string>(type: "character varying(320)", maxLength: 320, nullable: true),
                    protected_refresh_token = table.Column<string>(type: "text", nullable: true),
                    calendar_id = table.Column<string>(type: "character varying(1024)", maxLength: 1024, nullable: true),
                    managed_events_json = table.Column<string>(type: "jsonb", nullable: false),
                    pending_state_hash = table.Column<string>(type: "character varying(64)", maxLength: 64, nullable: true),
                    protected_verifier = table.Column<string>(type: "text", nullable: true),
                    pending_expires_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: true),
                    lease_until = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: true),
                    next_sync_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: true),
                    last_synced_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: true),
                    last_error = table.Column<string>(type: "character varying(50)", maxLength: 50, nullable: true),
                    needs_reconnect = table.Column<bool>(type: "boolean", nullable: false),
                    created_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                    updated_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_google_calendar_connections", x => x.id);
                    table.ForeignKey(
                        name: "FK_google_calendar_connections_users_user_id",
                        column: x => x.user_id,
                        principalTable: "users",
                        principalColumn: "user_id",
                        onDelete: ReferentialAction.Cascade);
                });

            // OAuth secrets are accessible only to the backend SQL role, never Supabase browser roles.
            migrationBuilder.Sql("""
                ALTER TABLE public.google_calendar_connections ENABLE ROW LEVEL SECURITY;
                REVOKE ALL ON TABLE public.google_calendar_connections FROM PUBLIC;
                DO $block$
                DECLARE browser_role text;
                BEGIN
                    FOR browser_role IN SELECT rolname FROM pg_roles WHERE rolname IN ('anon', 'authenticated') LOOP
                        EXECUTE format('REVOKE ALL ON TABLE public.google_calendar_connections FROM %I', browser_role);
                        EXECUTE format('REVOKE ALL ON SEQUENCE public.google_calendar_connections_id_seq FROM %I', browser_role);
                    END LOOP;
                END; $block$;
                """);

            migrationBuilder.CreateIndex(
                name: "IX_google_calendar_connections_next_sync_at",
                table: "google_calendar_connections",
                column: "next_sync_at");

            migrationBuilder.CreateIndex(
                name: "IX_google_calendar_connections_pending_state_hash",
                table: "google_calendar_connections",
                column: "pending_state_hash",
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_google_calendar_connections_user_id",
                table: "google_calendar_connections",
                column: "user_id",
                unique: true);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "google_calendar_connections");
        }
    }
}
