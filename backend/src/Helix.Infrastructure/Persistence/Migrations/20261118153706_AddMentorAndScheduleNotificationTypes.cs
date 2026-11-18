using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Helix.Infrastructure.Persistence.Migrations
{
    /// <summary>
    /// Lets mentor-assignment and stopped-publication notifications carry their own type, so they appear
    /// under the "classes" and "assignments" filters instead of "system". Deploy this before the code
    /// that writes the new values: notifications are saved in the business transaction, and a rejected
    /// type would fail the mentor assignment itself.
    /// </summary>
    public partial class AddMentorAndScheduleNotificationTypes : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropCheckConstraint(
                name: "ck_notifications_type",
                table: "notifications");

            migrationBuilder.AddCheckConstraint(
                name: "ck_notifications_type",
                table: "notifications",
                sql: "type IN ('new_assignment', 'grade_returned', 'deadline_reminder', 'enrollment', 'system', 'session_changed', 'session_cancelled', 'submission_received', 'material_added', 'mentor_assigned', 'assignment_schedule_failed')");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            // These notifications were 'system' before this migration; restore that so the old
            // constraint can be re-added over existing rows.
            migrationBuilder.Sql(
                "UPDATE notifications SET type = 'system' WHERE type IN ('mentor_assigned', 'assignment_schedule_failed');");

            migrationBuilder.DropCheckConstraint(
                name: "ck_notifications_type",
                table: "notifications");

            migrationBuilder.AddCheckConstraint(
                name: "ck_notifications_type",
                table: "notifications",
                sql: "type IN ('new_assignment', 'grade_returned', 'deadline_reminder', 'enrollment', 'system', 'session_changed', 'session_cancelled', 'submission_received', 'material_added')");
        }
    }
}
