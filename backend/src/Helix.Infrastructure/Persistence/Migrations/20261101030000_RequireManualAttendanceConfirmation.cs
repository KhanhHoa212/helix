using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Helix.Infrastructure.Persistence.Migrations;

public partial class RequireManualAttendanceConfirmation : Migration
{
    protected override void Up(MigrationBuilder migrationBuilder)
    {
        // Safe defaults also quarantine writes from a stale pre-upgrade host.
        migrationBuilder.AddColumn<string>("confirmation_state", "attendance_records", type: "character varying(20)", maxLength: 20, nullable: false, defaultValue: "needs_review");
        migrationBuilder.AddColumn<string>("recording_source", "attendance_records", type: "character varying(24)", maxLength: 24, nullable: false, defaultValue: "legacy_unknown");
        migrationBuilder.AddColumn<string>("correction_reason", "attendance_records", type: "character varying(255)", maxLength: 255, nullable: true);
        migrationBuilder.AlterColumn<string>("status", "attendance_records", type: "character varying(20)", maxLength: 20, nullable: false,
            oldClrType: typeof(string), oldType: "character varying(20)", oldMaxLength: 20, oldDefaultValue: "absent");
        // Preserve the pre-migration version and metadata before the existing UPDATE trigger changes updated_at.
        // A missing actor is not proof of automatic generation: keep it explicitly unverified.
        migrationBuilder.Sql("""
            INSERT INTO audit_logs (action, entity_type, entity_id, details, created_at, updated_at)
            SELECT 'Attendance.LegacyReviewRequired', 'Attendance', session_id::text || ':' || student_id::text,
                jsonb_build_object('attendanceId', attendance_id, 'status', status, 'recordedBy', recorded_by,
                    'recordedAt', recorded_at, 'updatedAt', updated_at, 'reason', 'No complete manual attribution at confirmation migration')::text,
                CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
            FROM attendance_records WHERE recorded_by IS NULL OR recorded_at IS NULL;
            UPDATE attendance_records SET confirmation_state = 'confirmed', recording_source = 'manual'
            WHERE recorded_by IS NOT NULL AND recorded_at IS NOT NULL;
            """);
        migrationBuilder.AddCheckConstraint("ck_attendance_confirmation_state", "attendance_records", "confirmation_state IN ('needs_review', 'confirmed', 'voided')");
        migrationBuilder.AddCheckConstraint("ck_attendance_recording_source", "attendance_records", "recording_source IN ('manual', 'legacy_automatic', 'legacy_unknown')");
        migrationBuilder.AddCheckConstraint("ck_attendance_confirmed_decision", "attendance_records", "confirmation_state <> 'confirmed' OR (recording_source = 'manual' AND recorded_at IS NOT NULL)");
    }

    protected override void Down(MigrationBuilder migrationBuilder)
    {
        throw new NotSupportedException("Do not discard attendance verification state. Restore a verified pre-upgrade backup or roll forward with a corrective migration.");
    }
}
