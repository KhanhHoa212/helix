using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Helix.Infrastructure.Persistence.Migrations
{
    /// <summary>A Placement test the student quits, or that runs out of time before enough is answered, ends as 'cancelled' with no result.</summary>
    public partial class AddCancelledAttemptStatus : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropCheckConstraint(
                name: "ck_attempts_status",
                table: "assessment_attempts");

            migrationBuilder.AddCheckConstraint(
                name: "ck_attempts_status",
                table: "assessment_attempts",
                sql: "status IN ('in_progress', 'submitted', 'graded', 'expired', 'cancelled')");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder) =>
            throw new NotSupportedException("Preserve cancelled Placement attempts. Use a forward repair migration.");
    }
}
