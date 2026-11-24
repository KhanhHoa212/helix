using System.Data.Common;
using Helix.Application.Common.Exceptions;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using Helix.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Diagnostics;
using Npgsql;

namespace Helix.UnitTests.Features.StudentImports;

public class StudentImportPersistenceConflictTests
{
    [Theory]
    [InlineData(EntityState.Added, 0)]
    [InlineData(EntityState.Added, 1)]
    [InlineData(EntityState.Added, 2)]
    [InlineData(EntityState.Modified, 0)]
    [InlineData(EntityState.Modified, 1)]
    [InlineData(EntityState.Modified, 2)]
    public async Task SaveChanges_ImportDeadlockThroughProviderWrappers_ReturnsRetryableConflict(EntityState state, int wrapperDepth)
    {
        var providerError = PostgresError(PostgresErrorCodes.DeadlockDetected);
        var originalError = Wrap(providerError, wrapperDepth);
        var connectionGuard = new RejectDatabaseConnection();
        await using var context = Context(originalError, connectionGuard);
        context.Entry(Batch()).State = state;

        var conflict = await Assert.ThrowsAsync<StudentImportConflictException>(() => context.SaveChangesAsync());

        Assert.Same(originalError, conflict.InnerException);
        Assert.Same(providerError, conflict.GetBaseException());
        Assert.Contains("retry", conflict.Message, StringComparison.OrdinalIgnoreCase);
        Assert.Equal(0, connectionGuard.OpenAttempts);
    }

    [Theory]
    [InlineData(EntityState.Unchanged)]
    [InlineData(EntityState.Deleted)]
    public async Task SaveChanges_ImportIsNotBeingSubmittedOrReviewed_DoesNotRelabelDeadlock(EntityState state)
    {
        var originalError = Wrap(PostgresError(PostgresErrorCodes.DeadlockDetected), 2);
        var connectionGuard = new RejectDatabaseConnection();
        await using var context = Context(originalError, connectionGuard);
        context.Entry(Batch()).State = state;

        var actual = await Record.ExceptionAsync(() => context.SaveChangesAsync());

        Assert.Same(originalError, actual);
        Assert.Equal(0, connectionGuard.OpenAttempts);
    }

    [Fact]
    public async Task SaveChanges_UnrelatedUserWriteDeadlocks_PreservesOriginalException()
    {
        var originalError = Wrap(PostgresError(PostgresErrorCodes.DeadlockDetected), 1);
        var connectionGuard = new RejectDatabaseConnection();
        await using var context = Context(originalError, connectionGuard);
        context.Users.Add(new User { FullName = "Student", Email = "student@example.com" });

        var actual = await Record.ExceptionAsync(() => context.SaveChangesAsync());

        Assert.Same(originalError, actual);
        Assert.Equal(0, connectionGuard.OpenAttempts);
    }

    [Fact]
    public async Task SaveChanges_DifferentPostgresFailureDuringImport_PreservesOriginalException()
    {
        var originalError = Wrap(PostgresError(PostgresErrorCodes.SerializationFailure), 2);
        var connectionGuard = new RejectDatabaseConnection();
        await using var context = Context(originalError, connectionGuard);
        context.Entry(Batch()).State = EntityState.Modified;

        var actual = await Record.ExceptionAsync(() => context.SaveChangesAsync());

        Assert.Same(originalError, actual);
        Assert.Equal(0, connectionGuard.OpenAttempts);
    }

    [Theory]
    [InlineData("uq_import_batches_submitter_request")]
    [InlineData("uq_import_batch_rows_pending_email")]
    [InlineData("uq_import_batch_rows_batch_email")]
    [InlineData("uq_import_batch_rows_batch_source_row")]
    public async Task SaveChanges_ImportReservationOrRequestKeyCollision_ReturnsConflict(string constraint)
    {
        var originalError = Wrap(PostgresError(PostgresErrorCodes.UniqueViolation, constraint), 1);
        var connectionGuard = new RejectDatabaseConnection();
        await using var context = Context(originalError, connectionGuard);
        context.Entry(Batch()).State = EntityState.Added;

        var conflict = await Assert.ThrowsAsync<StudentImportConflictException>(() => context.SaveChangesAsync());

        Assert.Same(originalError, conflict.InnerException);
        Assert.Equal(0, connectionGuard.OpenAttempts);
    }

    [Fact]
    public async Task SaveChanges_StudentEmailRegisteredDuringApproval_ReturnsImportConflict()
    {
        var originalError = Wrap(PostgresError(PostgresErrorCodes.UniqueViolation, "uq_users_email"), 1);
        var connectionGuard = new RejectDatabaseConnection();
        await using var context = Context(originalError, connectionGuard);
        context.Entry(Batch()).State = EntityState.Modified;

        var conflict = await Assert.ThrowsAsync<StudentImportConflictException>(() => context.SaveChangesAsync());

        Assert.Same(originalError, conflict.InnerException);
        Assert.Contains("No accounts were created", conflict.Message);
        Assert.Equal(0, connectionGuard.OpenAttempts);
    }

    [Fact]
    public async Task SaveChanges_UserEmailCollisionOutsideApproval_PreservesExistingBehavior()
    {
        var originalError = Wrap(PostgresError(PostgresErrorCodes.UniqueViolation, "uq_users_email"), 1);
        var connectionGuard = new RejectDatabaseConnection();
        await using var context = Context(originalError, connectionGuard);
        context.Users.Add(new User { FullName = "Student", Email = "student@example.com" });

        var actual = await Record.ExceptionAsync(() => context.SaveChangesAsync());

        Assert.Same(originalError, actual);
        Assert.Equal(0, connectionGuard.OpenAttempts);
    }

    [Fact]
    public async Task SaveChanges_ActiveEnrollmentUniqueViolation_ReturnsEnrollmentAlreadyActiveConflict()
    {
        var originalError = Wrap(PostgresError(PostgresErrorCodes.UniqueViolation, "uq_enrollments_student_class_active"), 1);
        var connectionGuard = new RejectDatabaseConnection();
        await using var context = Context(originalError, connectionGuard);
        context.Entry(new Enrollment { StudentId = 3, ClassId = 4, Status = EnrollmentStatus.Active }).State = EntityState.Added;

        var conflict = await Assert.ThrowsAsync<ConflictException>(() => context.SaveChangesAsync());

        Assert.Equal("ENROLLMENT_ALREADY_ACTIVE", conflict.Code);
        Assert.Same(originalError, conflict.InnerException);
        Assert.Equal(0, connectionGuard.OpenAttempts);
    }

    [Fact]
    public async Task SaveChanges_ActiveEnrollmentUniqueViolationDuringImportReview_IsNotRelabelledAsImportConflict()
    {
        var originalError = Wrap(PostgresError(PostgresErrorCodes.UniqueViolation, "uq_enrollments_student_class_active"), 1);
        var connectionGuard = new RejectDatabaseConnection();
        await using var context = Context(originalError, connectionGuard);
        context.Entry(Batch()).State = EntityState.Modified;
        context.Entry(new Enrollment { StudentId = 3, ClassId = 4, Status = EnrollmentStatus.Active }).State = EntityState.Added;

        var conflict = await Assert.ThrowsAsync<ConflictException>(() => context.SaveChangesAsync());

        Assert.IsNotType<StudentImportConflictException>(conflict);
        Assert.Equal("ENROLLMENT_ALREADY_ACTIVE", conflict.Code);
    }

    private static ImportBatch Batch() => new()
    {
        Id = 10,
        SubmittedById = 7,
        ClientRequestId = Guid.NewGuid(),
        PayloadHash = new string('a', 64),
        TotalRecords = 1
    };

    private static PostgresException PostgresError(string code, string? constraint = null) =>
        new("Injected provider failure", "ERROR", "ERROR", code, constraintName: constraint);

    private static Exception Wrap(Exception exception, int depth) => depth switch
    {
        0 => exception,
        1 => new DbUpdateException("Injected save failure", exception),
        _ => new InvalidOperationException("Injected execution strategy wrapper", new DbUpdateException("Injected save failure", exception))
    };

    private static ApplicationDbContext Context(Exception failure, RejectDatabaseConnection connectionGuard) =>
        new(new DbContextOptionsBuilder<ApplicationDbContext>()
            .UseNpgsql("Host=localhost;Database=metadata_only;Username=unused;Password=unused")
            .AddInterceptors(new ThrowBeforeSaving(failure), connectionGuard)
            .Options);

    private sealed class ThrowBeforeSaving(Exception failure) : SaveChangesInterceptor
    {
        public override ValueTask<InterceptionResult<int>> SavingChangesAsync(
            DbContextEventData eventData, InterceptionResult<int> result, CancellationToken cancellationToken = default)
            => throw failure;
    }

    private sealed class RejectDatabaseConnection : DbConnectionInterceptor
    {
        public int OpenAttempts { get; private set; }

        public override ValueTask<InterceptionResult> ConnectionOpeningAsync(
            DbConnection connection, ConnectionEventData eventData, InterceptionResult result,
            CancellationToken cancellationToken = default)
        {
            OpenAttempts++;
            throw new InvalidOperationException("This isolated test must never open a database connection.");
        }
    }
}
