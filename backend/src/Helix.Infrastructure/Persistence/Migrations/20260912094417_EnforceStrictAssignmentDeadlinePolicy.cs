using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Helix.Infrastructure.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class EnforceStrictAssignmentDeadlinePolicy : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropCheckConstraint(
                name: "ck_assignments_late_penalty",
                table: "assignments");

            migrationBuilder.DropCheckConstraint(
                name: "ck_assignments_max_resubmissions",
                table: "assignments");

            migrationBuilder.Sql("""
                UPDATE assignments
                SET allow_late_submission = FALSE,
                    late_penalty_percent = 0,
                    max_resubmission_count = CASE
                        WHEN allow_resubmission = FALSE THEN 0
                        WHEN max_resubmission_count > 2 THEN 2
                        ELSE max_resubmission_count
                    END;
                """);

            migrationBuilder.AddCheckConstraint(
                name: "ck_assignments_late_penalty",
                table: "assignments",
                sql: "allow_late_submission = FALSE AND late_penalty_percent = 0");

            migrationBuilder.AddCheckConstraint(
                name: "ck_assignments_max_resubmissions",
                table: "assignments",
                sql: "max_resubmission_count BETWEEN 0 AND 2");

            migrationBuilder.AddCheckConstraint(
                name: "ck_assignments_resubmission_policy",
                table: "assignments",
                sql: "allow_resubmission = TRUE OR max_resubmission_count = 0");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropCheckConstraint(
                name: "ck_assignments_late_penalty",
                table: "assignments");

            migrationBuilder.DropCheckConstraint(
                name: "ck_assignments_max_resubmissions",
                table: "assignments");

            migrationBuilder.DropCheckConstraint(
                name: "ck_assignments_resubmission_policy",
                table: "assignments");

            migrationBuilder.AddCheckConstraint(
                name: "ck_assignments_late_penalty",
                table: "assignments",
                sql: "late_penalty_percent BETWEEN 0 AND 100");

            migrationBuilder.AddCheckConstraint(
                name: "ck_assignments_max_resubmissions",
                table: "assignments",
                sql: "max_resubmission_count >= 0");
        }
    }
}
