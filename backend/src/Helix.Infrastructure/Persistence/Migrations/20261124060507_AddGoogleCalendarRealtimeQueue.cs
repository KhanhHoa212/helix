using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Helix.Infrastructure.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class AddGoogleCalendarRealtimeQueue : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<long>(
                name: "change_version",
                table: "google_calendar_connections",
                type: "bigint",
                nullable: false,
                defaultValue: 0L);
            migrationBuilder.AddColumn<string>(name: "last_meet_error", table: "google_calendar_connections",
                type: "character varying(50)", maxLength: 50, nullable: true);
            migrationBuilder.Sql("""
                CREATE FUNCTION public.helix_queue_calendar_changes() RETURNS trigger
                LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $queue$
                BEGIN
                    UPDATE public.google_calendar_connections
                    SET change_version = change_version + 1,
                        next_sync_at = LEAST(COALESCE(next_sync_at, clock_timestamp()), clock_timestamp() + interval '1 second')
                    WHERE protected_refresh_token IS NOT NULL AND NOT needs_reconnect;
                    RETURN NULL;
                END; $queue$;
                REVOKE ALL ON FUNCTION public.helix_queue_calendar_changes() FROM PUBLIC;
                DO $roles$ DECLARE browser_role text; BEGIN
                    FOR browser_role IN SELECT rolname FROM pg_roles WHERE rolname IN ('anon','authenticated') LOOP
                        EXECUTE format('REVOKE ALL ON FUNCTION public.helix_queue_calendar_changes() FROM %I',browser_role);
                    END LOOP;
                END; $roles$;
                CREATE TRIGGER helix_calendar_sessions_insert_delete AFTER INSERT OR DELETE ON public.sessions
                    FOR EACH STATEMENT EXECUTE FUNCTION public.helix_queue_calendar_changes();
                CREATE TRIGGER helix_calendar_sessions_update AFTER UPDATE OF class_id, mentor_id, session_date, start_time, end_time, status, title ON public.sessions
                    FOR EACH ROW WHEN (ROW(OLD.class_id,OLD.mentor_id,OLD.session_date,OLD.start_time,OLD.end_time,OLD.status,OLD.title)
                    IS DISTINCT FROM ROW(NEW.class_id,NEW.mentor_id,NEW.session_date,NEW.start_time,NEW.end_time,NEW.status,NEW.title))
                    EXECUTE FUNCTION public.helix_queue_calendar_changes();
                CREATE TRIGGER helix_calendar_classes_update AFTER UPDATE OF name ON public.classes
                    FOR EACH ROW WHEN (OLD.name IS DISTINCT FROM NEW.name) EXECUTE FUNCTION public.helix_queue_calendar_changes();
                CREATE TRIGGER helix_calendar_enrollments_insert_delete AFTER INSERT OR DELETE ON public.enrollments
                    FOR EACH STATEMENT EXECUTE FUNCTION public.helix_queue_calendar_changes();
                CREATE TRIGGER helix_calendar_enrollments_update AFTER UPDATE OF class_id,student_id,status ON public.enrollments
                    FOR EACH ROW WHEN (ROW(OLD.class_id,OLD.student_id,OLD.status) IS DISTINCT FROM ROW(NEW.class_id,NEW.student_id,NEW.status))
                    EXECUTE FUNCTION public.helix_queue_calendar_changes();
                CREATE TRIGGER helix_calendar_users_update AFTER UPDATE OF full_name,role,status ON public.users
                    FOR EACH ROW WHEN (ROW(OLD.full_name,OLD.role,OLD.status) IS DISTINCT FROM ROW(NEW.full_name,NEW.role,NEW.status))
                    EXECUTE FUNCTION public.helix_queue_calendar_changes();
                UPDATE public.google_calendar_connections SET next_sync_at=clock_timestamp()
                    WHERE protected_refresh_token IS NOT NULL AND NOT needs_reconnect;
                """);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.Sql("""
                DROP TRIGGER helix_calendar_sessions_insert_delete ON public.sessions;
                DROP TRIGGER helix_calendar_sessions_update ON public.sessions;
                DROP TRIGGER helix_calendar_classes_update ON public.classes;
                DROP TRIGGER helix_calendar_enrollments_insert_delete ON public.enrollments;
                DROP TRIGGER helix_calendar_enrollments_update ON public.enrollments;
                DROP TRIGGER helix_calendar_users_update ON public.users;
                DROP FUNCTION public.helix_queue_calendar_changes();
                """);
            migrationBuilder.DropColumn(name: "last_meet_error", table: "google_calendar_connections");
            migrationBuilder.DropColumn(
                name: "change_version",
                table: "google_calendar_connections");
        }
    }
}
