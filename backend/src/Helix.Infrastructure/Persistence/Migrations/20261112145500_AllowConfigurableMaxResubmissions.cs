using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Helix.Infrastructure.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class AllowConfigurableMaxResubmissions : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropCheckConstraint(
                name: "ck_assignments_max_resubmissions",
                table: "assignments");

            migrationBuilder.AddCheckConstraint(
                name: "ck_assignments_max_resubmissions",
                table: "assignments",
                sql: "max_resubmission_count BETWEEN 0 AND 99");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropCheckConstraint(
                name: "ck_assignments_max_resubmissions",
                table: "assignments");

            migrationBuilder.AddCheckConstraint(
                name: "ck_assignments_max_resubmissions",
                table: "assignments",
                sql: "max_resubmission_count BETWEEN 0 AND 2");
        }
    }
}
