using Helix.API.Controllers;
using Helix.Domain.Entities;
using Helix.Infrastructure.Persistence;
using Microsoft.AspNetCore.Authorization;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Metadata;
using Helix.Shared.Constants;
using Helix.Application.Common.Exceptions;
using Microsoft.EntityFrameworkCore.Diagnostics;
using Npgsql;

namespace Helix.UnitTests.Features.Attendance;

public class AttendancePersistenceConfigurationTests
{
    [Theory]
    [InlineData("pk_course_attendance_policies")]
    [InlineData("uq_attendance_session_student")]
    public async Task SaveChanges_ConcurrentFirstInsert_IsConflictWithoutDatabaseConnection(string constraint)
    {
        var providerFailure = new PostgresException("Injected duplicate", "ERROR", "ERROR", PostgresErrorCodes.UniqueViolation, constraintName: constraint);
        var failure = new DbUpdateException("Injected save failure", providerFailure);
        await using var context = new ApplicationDbContext(new DbContextOptionsBuilder<ApplicationDbContext>()
            .UseNpgsql("Host=localhost;Database=metadata_only;Username=unused;Password=unused")
            .AddInterceptors(new ThrowBeforeSaving(failure)).Options);
        var conflict = await Assert.ThrowsAsync<ConflictException>(() => context.SaveChangesAsync());
        Assert.Same(failure, conflict.InnerException);
    }

    private sealed class ThrowBeforeSaving(Exception failure) : SaveChangesInterceptor
    {
        public override ValueTask<InterceptionResult<int>> SavingChangesAsync(DbContextEventData eventData,
            InterceptionResult<int> result, CancellationToken cancellationToken = default) => throw failure;
    }

    private static ApplicationDbContext CreateContext() => new(new DbContextOptionsBuilder<ApplicationDbContext>()
        .UseNpgsql("Host=localhost;Database=metadata_only;Username=unused;Password=unused").Options);

    [Fact]
    public void PolicyModel_CourseIsUniqueKeyAndVersionIsConcurrencyToken()
    {
        using var context = CreateContext();
        var model = context.Model.FindEntityType(typeof(CourseAttendancePolicy))!;
        Assert.Equal(nameof(CourseAttendancePolicy.CourseId), Assert.Single(model.FindPrimaryKey()!.Properties).Name);
        Assert.True(model.FindProperty(nameof(CourseAttendancePolicy.UpdatedAt))!.IsConcurrencyToken);
        Assert.True(model.FindProperty(nameof(CourseAttendancePolicy.MaxAbsences))!.IsNullable);
        var designModel = context.GetService<IDesignTimeModel>().Model.FindEntityType(typeof(CourseAttendancePolicy))!;
        Assert.Contains(designModel.GetCheckConstraints(), constraint => constraint.Name == "ck_course_attendance_max_absences");
    }

    [Fact]
    public void AttendanceModel_ReadsVersionGeneratedByExistingUpdateTrigger()
    {
        using var context = CreateContext();
        var version = context.Model.FindEntityType(typeof(AttendanceRecord))!
            .FindProperty(nameof(AttendanceRecord.UpdatedAt))!;
        Assert.True(version.IsConcurrencyToken);
        Assert.Equal(ValueGenerated.OnAddOrUpdate, version.ValueGenerated);
    }

    [Fact]
    public void AttendanceModel_SchemaAndMigrationSnapshotAreSynchronized()
    {
        using var context = CreateContext();
        Assert.False(context.Database.HasPendingModelChanges());
    }

    [Fact]
    public void AttendanceModel_NoDefaultAbsenceAndLegacyRowsAreQuarantinedInMigrationSql()
    {
        using var db=CreateContext();
        var entity=db.GetService<IDesignTimeModel>().Model.FindEntityType(typeof(AttendanceRecord))!;
        Assert.Null(entity.FindProperty(nameof(AttendanceRecord.Status))!.FindAnnotation(RelationalAnnotationNames.DefaultValue));
        var sql=db.GetService<Microsoft.EntityFrameworkCore.Migrations.IMigrator>().GenerateScript(
            "20261028094930_AddMonitoringReports","20261101030000_RequireManualAttendanceConfirmation");
        Assert.Contains("LegacyReviewRequired",sql);
        Assert.Contains("recorded_by IS NOT NULL AND recorded_at IS NOT NULL",sql);
        Assert.Contains("needs_review",sql);
        Assert.DoesNotContain("DELETE FROM attendance_records",sql,StringComparison.OrdinalIgnoreCase);
        Assert.DoesNotContain("INSERT INTO attendance_records",sql,StringComparison.OrdinalIgnoreCase);
    }

    [Fact]
    public void PolicyEndpoint_WriteRolesExcludeMentorEvenWhenTokenHasMentorRole()
    {
        var method = typeof(AttendanceController).GetMethod(nameof(AttendanceController.SetCoursePolicy))!;
        var roles = method.GetCustomAttributes(typeof(AuthorizeAttribute), false).Cast<AuthorizeAttribute>()
            .SelectMany(attribute => attribute.Roles!.Split(',')).ToArray();
        Assert.Contains(Roles.Coordinator, roles);
        Assert.Contains(Roles.Admin, roles);
        Assert.DoesNotContain(Roles.Mentor, roles);
        Assert.DoesNotContain(Roles.Student, roles);
    }
}
