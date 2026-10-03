using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Helix.Infrastructure.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class AdvanceExerciseAggregateVersions : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            // CURRENT_TIMESTAMP is fixed for a transaction. Multiple saves (such
            // as approval then publication) still need distinct concurrency tokens.
            migrationBuilder.Sql(
                """
                CREATE FUNCTION public.set_exercise_aggregate_updated_at()
                RETURNS trigger
                LANGUAGE plpgsql
                AS $$
                BEGIN
                    NEW.updated_at = GREATEST(clock_timestamp(), OLD.updated_at + INTERVAL '1 microsecond');
                    RETURN NEW;
                END;
                $$;

                DROP TRIGGER trg_assignments_updated_at ON assignments;
                CREATE TRIGGER trg_assignments_updated_at
                BEFORE UPDATE ON assignments
                FOR EACH ROW EXECUTE FUNCTION public.set_exercise_aggregate_updated_at();

                DROP TRIGGER trg_submissions_updated_at ON submissions;
                CREATE TRIGGER trg_submissions_updated_at
                BEFORE UPDATE ON submissions
                FOR EACH ROW EXECUTE FUNCTION public.set_exercise_aggregate_updated_at();
                """);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.Sql(
                """
                DROP TRIGGER trg_assignments_updated_at ON assignments;
                CREATE TRIGGER trg_assignments_updated_at
                BEFORE UPDATE ON assignments
                FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

                DROP TRIGGER trg_submissions_updated_at ON submissions;
                CREATE TRIGGER trg_submissions_updated_at
                BEFORE UPDATE ON submissions
                FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

                DROP FUNCTION public.set_exercise_aggregate_updated_at();
                """);
        }
    }
}
