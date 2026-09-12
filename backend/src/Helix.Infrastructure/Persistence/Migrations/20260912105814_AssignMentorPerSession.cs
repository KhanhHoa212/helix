using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Helix.Infrastructure.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class AssignMentorPerSession : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<long>(
                name: "mentor_id",
                table: "sessions",
                type: "bigint",
                nullable: true);

            migrationBuilder.Sql("""
                UPDATE sessions AS session
                SET mentor_id = class.mentor_id
                FROM classes AS class
                WHERE class.class_id = session.class_id;

                DO $block$
                BEGIN
                    IF EXISTS (SELECT 1 FROM sessions WHERE mentor_id IS NULL) THEN
                        RAISE EXCEPTION 'Cannot assign a Mentor to one or more existing sessions.';
                    END IF;
                END;
                $block$;
                """);

            migrationBuilder.AlterColumn<long>(
                name: "mentor_id",
                table: "sessions",
                type: "bigint",
                nullable: false,
                oldClrType: typeof(long),
                oldType: "bigint",
                oldNullable: true);

            migrationBuilder.CreateIndex(
                name: "idx_sessions_mentor_date",
                table: "sessions",
                columns: new[] { "mentor_id", "session_date" });

            migrationBuilder.AddForeignKey(
                name: "FK_sessions_users_mentor_id",
                table: "sessions",
                column: "mentor_id",
                principalTable: "users",
                principalColumn: "user_id",
                onDelete: ReferentialAction.Restrict);

            ReplaceOverlapGuard(migrationBuilder, useSessionMentor: true);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            ReplaceOverlapGuard(migrationBuilder, useSessionMentor: false);

            migrationBuilder.DropForeignKey(
                name: "FK_sessions_users_mentor_id",
                table: "sessions");

            migrationBuilder.DropIndex(
                name: "idx_sessions_mentor_date",
                table: "sessions");

            migrationBuilder.DropColumn(
                name: "mentor_id",
                table: "sessions");
        }

        private static void ReplaceOverlapGuard(MigrationBuilder migrationBuilder, bool useSessionMentor)
        {
            var mentorExpression = useSessionMentor ? "NEW.mentor_id" : "assigned_mentor_id";
            var existingMentorJoin = useSessionMentor
                ? string.Empty
                : "JOIN classes existing_class ON existing_class.class_id = existing.class_id";
            var existingMentorExpression = useSessionMentor ? "existing.mentor_id" : "existing_class.mentor_id";
            var mentorLookup = useSessionMentor
                ? string.Empty
                : "SELECT mentor_id INTO assigned_mentor_id FROM classes WHERE class_id = NEW.class_id;";
            var triggerColumns = useSessionMentor
                ? "class_id, mentor_id, session_date, start_time, end_time, status"
                : "class_id, session_date, start_time, end_time, status";

            migrationBuilder.Sql($$"""
                CREATE OR REPLACE FUNCTION enforce_session_no_overlap()
                RETURNS trigger
                LANGUAGE plpgsql
                AS $function$
                DECLARE
                    assigned_mentor_id bigint;
                BEGIN
                    {{mentorLookup}}

                    PERFORM pg_advisory_xact_lock(hashtextextended(
                        'session-class:' || NEW.class_id::text || ':' || NEW.session_date::text, 0));
                    PERFORM pg_advisory_xact_lock(hashtextextended(
                        'session-mentor:' || {{mentorExpression}}::text || ':' || NEW.session_date::text, 0));

                    IF NEW.status <> 'cancelled' AND EXISTS (
                        SELECT 1
                        FROM sessions existing
                        {{existingMentorJoin}}
                        WHERE existing.session_id <> NEW.session_id
                          AND existing.session_date = NEW.session_date
                          AND existing.status <> 'cancelled'
                          AND NEW.start_time < existing.end_time
                          AND NEW.end_time > existing.start_time
                          AND (existing.class_id = NEW.class_id
                               OR {{existingMentorExpression}} = {{mentorExpression}})
                    ) THEN
                        RAISE EXCEPTION 'The class or assigned mentor already has an overlapping session.'
                            USING ERRCODE = '23505', CONSTRAINT = 'session_schedule_overlap';
                    END IF;

                    RETURN NEW;
                END;
                $function$;

                DROP TRIGGER IF EXISTS trg_sessions_no_overlap ON sessions;
                CREATE TRIGGER trg_sessions_no_overlap
                BEFORE INSERT OR UPDATE OF {{triggerColumns}}
                ON sessions
                FOR EACH ROW
                EXECUTE FUNCTION enforce_session_no_overlap();
                """);
        }
    }
}
