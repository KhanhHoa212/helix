using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Helix.Infrastructure.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class LimitAssignmentSubmissionFiles : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropCheckConstraint(
                name: "ck_assignments_max_submission_files",
                table: "assignments");

            migrationBuilder.Sql("""
                UPDATE assignments
                SET max_submission_files = LEAST(GREATEST(max_submission_files, 1), 5)
                WHERE max_submission_files < 1 OR max_submission_files > 5;
                """);

            migrationBuilder.AddCheckConstraint(
                name: "ck_assignments_max_submission_files",
                table: "assignments",
                sql: "max_submission_files BETWEEN 1 AND 5");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropCheckConstraint(
                name: "ck_assignments_max_submission_files",
                table: "assignments");

            migrationBuilder.AddCheckConstraint(
                name: "ck_assignments_max_submission_files",
                table: "assignments",
                sql: "max_submission_files >= 1");
        }
    }
}
