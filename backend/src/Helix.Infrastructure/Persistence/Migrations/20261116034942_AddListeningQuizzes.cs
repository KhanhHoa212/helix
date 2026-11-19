using System;
using Microsoft.EntityFrameworkCore.Migrations;
using Npgsql.EntityFrameworkCore.PostgreSQL.Metadata;

#nullable disable

namespace Helix.Infrastructure.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class AddListeningQuizzes : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateTable(
                name: "listening_quizzes",
                columns: table => new
                {
                    id = table.Column<long>(type: "bigint", nullable: false)
                        .Annotation("Npgsql:ValueGenerationStrategy", NpgsqlValueGenerationStrategy.IdentityByDefaultColumn),
                    video_id = table.Column<string>(type: "character varying(11)", maxLength: 11, nullable: false),
                    title = table.Column<string>(type: "character varying(300)", maxLength: 300, nullable: false),
                    channel_title = table.Column<string>(type: "character varying(200)", maxLength: 200, nullable: false),
                    covered_until_seconds = table.Column<double>(type: "double precision", nullable: false),
                    covers_whole_video = table.Column<bool>(type: "boolean", nullable: false),
                    questions_json = table.Column<string>(type: "jsonb", nullable: false),
                    created_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_listening_quizzes", x => x.id);
                });

            migrationBuilder.CreateIndex(
                name: "IX_listening_quizzes_video_id",
                table: "listening_quizzes",
                column: "video_id",
                unique: true);

            // Only the .NET API reads and writes quizzes (they hold the answers); Supabase's browser
            // roles get no access, like the other feature tables.
            migrationBuilder.Sql("""
                DO $listening_access$
                DECLARE
                  api_role text;
                  identity_sequence text := pg_get_serial_sequence('listening_quizzes', 'id');
                BEGIN
                  ALTER TABLE listening_quizzes ENABLE ROW LEVEL SECURITY;
                  REVOKE ALL PRIVILEGES ON TABLE listening_quizzes FROM PUBLIC;
                  IF identity_sequence IS NOT NULL THEN
                    EXECUTE format('REVOKE ALL PRIVILEGES ON SEQUENCE %s FROM PUBLIC', identity_sequence);
                  END IF;
                  FOREACH api_role IN ARRAY ARRAY['anon','authenticated','service_role'] LOOP
                    IF api_role <> current_user AND EXISTS (SELECT 1 FROM pg_roles WHERE rolname = api_role) THEN
                      EXECUTE format('REVOKE ALL PRIVILEGES ON TABLE listening_quizzes FROM %I', api_role);
                      IF identity_sequence IS NOT NULL THEN
                        EXECUTE format('REVOKE ALL PRIVILEGES ON SEQUENCE %s FROM %I', identity_sequence, api_role);
                      END IF;
                    END IF;
                  END LOOP;
                END $listening_access$;
                """);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "listening_quizzes");
        }
    }
}
