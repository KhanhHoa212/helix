using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Helix.Infrastructure.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class AddSessionOverlapGuard : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.Sql("""
                CREATE OR REPLACE FUNCTION enforce_session_no_overlap()
                RETURNS trigger
                LANGUAGE plpgsql
                AS $function$
                DECLARE
                    assigned_mentor_id bigint;
                BEGIN
                    SELECT mentor_id INTO assigned_mentor_id
                    FROM classes
                    WHERE class_id = NEW.class_id;

                    PERFORM pg_advisory_xact_lock(hashtextextended(
                        'session-class:' || NEW.class_id::text || ':' || NEW.session_date::text, 0));
                    IF assigned_mentor_id IS NOT NULL THEN
                        PERFORM pg_advisory_xact_lock(hashtextextended(
                            'session-mentor:' || assigned_mentor_id::text || ':' || NEW.session_date::text, 0));
                    END IF;

                    IF NEW.status <> 'cancelled' AND EXISTS (
                        SELECT 1
                        FROM sessions existing
                        JOIN classes existing_class ON existing_class.class_id = existing.class_id
                        WHERE existing.session_id <> NEW.session_id
                          AND existing.session_date = NEW.session_date
                          AND existing.status <> 'cancelled'
                          AND NEW.start_time < existing.end_time
                          AND NEW.end_time > existing.start_time
                          AND (existing.class_id = NEW.class_id
                               OR existing_class.mentor_id = assigned_mentor_id)
                    ) THEN
                        RAISE EXCEPTION 'The class or assigned mentor already has an overlapping session.'
                            USING ERRCODE = '23505';
                    END IF;

                    RETURN NEW;
                END;
                $function$;

                CREATE TRIGGER trg_sessions_no_overlap
                BEFORE INSERT OR UPDATE OF class_id, session_date, start_time, end_time, status
                ON sessions
                FOR EACH ROW
                EXECUTE FUNCTION enforce_session_no_overlap();
                """);

        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.Sql("""
                DROP TRIGGER IF EXISTS trg_sessions_no_overlap ON sessions;
                DROP FUNCTION IF EXISTS enforce_session_no_overlap();
                """);

        }
    }
}
