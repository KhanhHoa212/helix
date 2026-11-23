using Helix.Application.Common.Exceptions;
using Helix.Application.Features.StudentImports.Commands.SubmitImportBatch;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using Microsoft.EntityFrameworkCore;
using Moq;

namespace Helix.UnitTests.Features.StudentImports;

public class SubmitImportBatchTests
{
    [Fact]
    public void Command_DeserializesFromFrontendRequestBody()
    {
        // Same shape the import page posts to /api/student-imports/submit (camelCase, web defaults).
        const string body = """
            {
              "clientRequestId": "6f9619ff-8b86-d011-b42d-00c04fc964ff",
              "fileName": "student_import_template.xlsx",
              "classId": 7,
              "rows": [
                { "sourceRowNumber": 2, "fullName": "Nguyen Van A", "email": "nguyenvana@example.com", "phone": "0901234567" }
              ]
            }
            """;

        var command = System.Text.Json.JsonSerializer.Deserialize<SubmitImportBatchCommand>(
            body, new System.Text.Json.JsonSerializerOptions(System.Text.Json.JsonSerializerDefaults.Web));

        Assert.NotNull(command);
        Assert.Equal(7, command!.ClassId);
        Assert.Equal("student_import_template.xlsx", command.FileName);
        var row = Assert.Single(command.Rows);
        Assert.Equal("nguyenvana@example.com", row.Email);
    }

    [Fact]
    public async Task Handle_EmailOfNonStudentAccount_RejectsWithoutWriting()
    {
        var fixture = new StudentImportTestFixture();
        fixture.Users.Add(new User { Id = 93, Email = "mentor@example.com", Status = UserStatus.Active, Role = UserRole.Mentor });
        var command = StudentImportTestFixture.ValidSubmit() with
        {
            Rows = [new(2, "Mentor Account", "mentor@example.com", null)]
        };

        var ex = await Assert.ThrowsAsync<ValidationException>(() => Handler(fixture).Handle(command, CancellationToken.None));

        Assert.Contains("non-student", ex.Message + string.Join(" ", ex.Errors.SelectMany(e => e.Value)));
        Assert.Empty(fixture.Batches);
        fixture.VerifyNoSave();
    }

    [Fact]
    public async Task Handle_TargetClassInDraftProgram_RejectsWithoutWriting()
    {
        var fixture = new StudentImportTestFixture();
        var targetClass = Assert.Single(fixture.Classes, c => c.Id == 1);
        targetClass.Course.Program.Status = ProgramStatus.Draft;

        var ex = await Assert.ThrowsAsync<ConflictException>(() => Handler(fixture).Handle(
            StudentImportTestFixture.ValidSubmit(targetClass.Id), CancellationToken.None));

        Assert.Equal("IMPORT_PROGRAM_NOT_PUBLISHED", ex.Code);
        Assert.Empty(fixture.Batches);
        fixture.VerifyNoSave();
    }

    [Fact]
    public async Task Handle_ValidStudents_CreatesOwnedPendingSnapshotWithPendingAccounts()
    {
        var fixture = new StudentImportTestFixture();
        var command = StudentImportTestFixture.ValidSubmit() with
        {
            Rows = [new(4, "  Nguyễn Văn An  ", "  AN@EXAMPLE.COM  ", " 0901234567 "),
                new(8, "Trần Thị Bình", "binh@example.com", " ")]
        };

        var result = await Handler(fixture).Handle(command, CancellationToken.None);

        var batch = Assert.Single(fixture.Batches);
        Assert.Equal(fixture.Actor.Id, batch.SubmittedById);
        Assert.Equal(ImportBatchStatus.Pending, batch.Status);
        Assert.Equal(2, batch.TotalRecords);
        Assert.Equal(command.ClientRequestId, batch.ClientRequestId);
        Assert.Null(batch.ReviewedById);
        Assert.Null(batch.ReviewedAt);
        Assert.Null(batch.RejectionReason);
        var rows = batch.Rows.OrderBy(row => row.SourceRowNumber).ToArray();
        Assert.Equal([4, 8], rows.Select(row => row.SourceRowNumber));
        Assert.Equal("Nguyễn Văn An", rows[0].FullName);
        Assert.Equal("an@example.com", rows[0].Email);
        Assert.Equal("0901234567", rows[0].Phone);
        Assert.Null(rows[1].Phone);
        Assert.All(rows, row =>
        {
            Assert.Equal(row.Email, row.PendingEmail);
            Assert.NotNull(row.CreatedUserId);
            Assert.Equal(ImportRowReviewStatus.Pending, row.ReviewStatus);
        });
        Assert.Equal(ImportBatchStatus.Pending, result.Status);
        Assert.Equal(3, fixture.Users.Count);
        var newStudents = fixture.Users.Where(u => u.Id != fixture.Actor.Id).ToList();
        Assert.All(newStudents, student =>
        {
            Assert.Equal(UserRole.Student, student.Role);
            Assert.Equal(UserStatus.Pending, student.Status);
        });
        fixture.Context.Verify(context => context.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.AtLeastOnce);
    }

    [Theory]
    [InlineData(UserRole.Admin)]
    [InlineData(UserRole.Coordinator)]
    [InlineData(UserRole.Mentor)]
    [InlineData(UserRole.Student)]
    public async Task Handle_ActorIsNotRepresentative_RejectsWithoutWriting(UserRole role)
    {
        var fixture = new StudentImportTestFixture(role);

        await Assert.ThrowsAsync<ForbiddenAccessException>(() => Handler(fixture).Handle(
            StudentImportTestFixture.ValidSubmit(), CancellationToken.None));

        Assert.Empty(fixture.Batches);
        fixture.VerifyNoSave();
    }

    [Theory]
    [InlineData(UserStatus.Inactive)]
    [InlineData(UserStatus.Pending)]
    public async Task Handle_RepresentativeIsNotActive_RejectsWithoutWriting(UserStatus status)
    {
        var fixture = new StudentImportTestFixture();
        fixture.Actor.Status = status;

        await Assert.ThrowsAsync<ForbiddenAccessException>(() => Handler(fixture).Handle(
            StudentImportTestFixture.ValidSubmit(), CancellationToken.None));

        fixture.VerifyNoSave();
    }

    [Fact]
    public async Task Handle_Unauthenticated_RejectsWithoutWriting()
    {
        var fixture = new StudentImportTestFixture();
        fixture.CurrentUser.SetupGet(current => current.IsAuthenticated).Returns(false);

        await Assert.ThrowsAsync<UnauthorizedAccessException>(() => Handler(fixture).Handle(
            StudentImportTestFixture.ValidSubmit(), CancellationToken.None));

        fixture.VerifyNoSave();
    }

    [Fact]
    public async Task Handle_MissingCurrentUser_RejectsWithoutWriting()
    {
        var fixture = new StudentImportTestFixture();
        fixture.CurrentUser.SetupGet(current => current.UserId).Returns("9999");

        await Assert.ThrowsAsync<UnauthorizedAccessException>(() => Handler(fixture).Handle(
            StudentImportTestFixture.ValidSubmit(), CancellationToken.None));

        Assert.Empty(fixture.Batches);
        fixture.VerifyNoSave();
    }

    [Theory]
    [InlineData(UserStatus.Active)]
    [InlineData(UserStatus.Pending)]
    public async Task Handle_EmailBelongsToActiveOrPendingAccount_ReusesAccountAndSetsReviewStatusPending(UserStatus status)
    {
        var fixture = new StudentImportTestFixture();
        fixture.Users.Add(new User { Id = 90, Email = "an@example.com", FullName = "Existing Student", Role = UserRole.Student, Status = status });
        var command = StudentImportTestFixture.ValidSubmit() with
        {
            Rows = [new(2, "New Student", "available@example.com", null), new(3, "An", " an@example.com ", null)]
        };

        var result = await Handler(fixture).Handle(command, CancellationToken.None);

        Assert.Equal(ImportBatchStatus.Pending, result.Status);
        var batch = Assert.Single(fixture.Batches);
        var reusedRow = Assert.Single(batch.Rows, r => r.Email == "an@example.com");
        Assert.Equal(90, reusedRow.MatchedUserId);
        Assert.Null(reusedRow.CreatedUserId);
        Assert.Equal(ImportRowReviewStatus.Pending, reusedRow.ReviewStatus);
        fixture.Context.Verify(context => context.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.AtLeastOnce);
    }

    [Fact]
    public async Task Handle_EmailBelongsToInactiveAccount_ReusesAccountAndMarksRowSkipped()
    {
        var fixture = new StudentImportTestFixture();
        fixture.Users.Add(new User { Id = 90, Email = "an@example.com", FullName = "Inactive Student", Role = UserRole.Student, Status = UserStatus.Inactive });
        var command = StudentImportTestFixture.ValidSubmit() with
        {
            Rows = [new(2, "New Student", "available@example.com", null), new(3, "An", " an@example.com ", null)]
        };

        var result = await Handler(fixture).Handle(command, CancellationToken.None);

        Assert.Equal(ImportBatchStatus.Pending, result.Status);
        var batch = Assert.Single(fixture.Batches);
        var inactiveRow = Assert.Single(batch.Rows, r => r.Email == "an@example.com");
        Assert.Equal(90, inactiveRow.MatchedUserId);
        Assert.Null(inactiveRow.CreatedUserId);
        Assert.Equal(ImportRowReviewStatus.Skipped, inactiveRow.ReviewStatus);
        fixture.Context.Verify(context => context.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.AtLeastOnce);
    }

    [Fact]
    public async Task Handle_EmailReservedByAnotherRepresentative_RejectsWithoutDisclosingTheirBatch()
    {
        var fixture = new StudentImportTestFixture();
        var pending = fixture.AddBatch(ownerId: 42);
        var command = StudentImportTestFixture.ValidSubmit() with
        {
            Rows = [new(2, "Student", pending.Rows.Single().Email, null)]
        };

        var error = await Assert.ThrowsAsync<ConflictException>(() => Handler(fixture).Handle(command, CancellationToken.None));

        Assert.DoesNotContain("Other Representative", error.Message);
        Assert.Single(fixture.Batches);
        fixture.VerifyNoSave();
    }

    [Fact]
    public async Task Handle_EmailFromRejectedBatch_AllowsNewSubmission()
    {
        var fixture = new StudentImportTestFixture();
        var rejected = fixture.AddBatch(status: ImportBatchStatus.Rejected);
        var command = StudentImportTestFixture.ValidSubmit() with
        {
            Rows = [new(2, "Student", rejected.Rows.Single().Email, null)]
        };

        await Handler(fixture).Handle(command, CancellationToken.None);

        Assert.Equal(2, fixture.Batches.Count);
        Assert.Equal(ImportBatchStatus.Rejected, rejected.Status);
        Assert.Single(fixture.Batches, batch => batch.Status == ImportBatchStatus.Pending);
    }

    [Fact]
    public async Task Handle_RepeatedRequestWithSamePayload_ReturnsOriginalBatchWithoutWritingAgain()
    {
        var fixture = new StudentImportTestFixture();
        var command = StudentImportTestFixture.ValidSubmit();
        var handler = Handler(fixture);
        var first = await handler.Handle(command, CancellationToken.None);
        fixture.Context.Invocations.Clear();

        var replay = await handler.Handle(command, CancellationToken.None);

        Assert.Equal(first.Id, replay.Id);
        Assert.Single(fixture.Batches);
        fixture.VerifyNoSave();
    }

    [Fact]
    public async Task Handle_ReusedRequestIdWithChangedStudents_RejectsAndPreservesOriginalSnapshot()
    {
        var fixture = new StudentImportTestFixture();
        var original = StudentImportTestFixture.ValidSubmit();
        var handler = Handler(fixture);
        await handler.Handle(original, CancellationToken.None);
        fixture.Context.Invocations.Clear();
        var altered = original with { Rows = [new(2, "Changed Name", "changed@example.com", null)] };

        await Assert.ThrowsAsync<ConflictException>(() => handler.Handle(altered, CancellationToken.None));

        Assert.Equal("an@example.com", Assert.Single(Assert.Single(fixture.Batches).Rows).Email);
        fixture.VerifyNoSave();
    }

    [Fact]
    public async Task Handle_SubmitSuccess_EnrichesAuditWithGeneratedBatchIdAfterSave()
    {
        var fixture = new StudentImportTestFixture();
        fixture.Context.Setup(context => context.SaveChangesAsync(It.IsAny<CancellationToken>()))
            .Callback(() =>
            {
                var batch = fixture.Batches.LastOrDefault();
                if (batch != null && batch.Id == 0)
                {
                    batch.Id = 777;
                }
            })
            .ReturnsAsync(1);

        await Handler(fixture).Handle(StudentImportTestFixture.ValidSubmit(), CancellationToken.None);

        Assert.Equal("777", fixture.AuditScope.Current?.EntityId);
        Assert.Contains("777", fixture.AuditScope.Current?.EntityId ?? "");
        Assert.False(string.IsNullOrWhiteSpace(fixture.AuditScope.Current?.Details));
    }

    [Fact]
    public async Task Handle_DatabaseWriteFails_DoesNotReportSuccessfulSubmission()
    {
        var fixture = new StudentImportTestFixture();
        fixture.Context.Setup(context => context.SaveChangesAsync(It.IsAny<CancellationToken>()))
            .ThrowsAsync(new DbUpdateException("write failed"));

        await Assert.ThrowsAsync<DbUpdateException>(() => Handler(fixture).Handle(
            StudentImportTestFixture.ValidSubmit(), CancellationToken.None));
    }

    [Fact]
    public async Task Handle_EquivalentNormalizedPayload_ReturnsOriginalBatchWithoutSaving()
    {
        // Arrange
        var fixture = new StudentImportTestFixture();
        var command = StudentImportTestFixture.ValidSubmit() with
        {
            FileName = "  students.xlsx  ",
            Rows = [new(8, "  Binh  ", " BINH@EXAMPLE.COM ", " "),
                new(2, "  An  ", " AN@EXAMPLE.COM ", " 0901234567 ")]
        };
        var handler = Handler(fixture);
        var first = await handler.Handle(command, CancellationToken.None);
        fixture.Context.Invocations.Clear();

        // Act
        var replay = await handler.Handle(command with
        {
            FileName = "students.xlsx",
            Rows = [new(2, "An", "an@example.com", "0901234567"),
                new(8, "Binh", "binh@example.com", null)]
        }, CancellationToken.None);

        // Assert
        Assert.Equal(first.Id, replay.Id);
        var batch = Assert.Single(fixture.Batches);
        Assert.Equal("students.xlsx", batch.FileName);
        Assert.Equal(new[] { 2, 8 }, batch.Rows.Select(row => row.SourceRowNumber));
        fixture.VerifyNoSave();
    }

    [Fact]
    public async Task Handle_ValidSubmission_NotifiesActiveCoordinatorsAndDispatchesAfterSave()
    {
        // Arrange: only active Coordinators review lists; inactive ones and Admins are left out.
        var fixture = new StudentImportTestFixture();
        fixture.Users.Add(new User { Id = 50, FullName = "Coordinator A", Email = "a@helix.test", Role = UserRole.Coordinator, Status = UserStatus.Active });
        fixture.Users.Add(new User { Id = 51, FullName = "Coordinator B", Email = "b@helix.test", Role = UserRole.Coordinator, Status = UserStatus.Active });
        fixture.Users.Add(new User { Id = 52, FullName = "Coordinator C", Email = "c@helix.test", Role = UserRole.Coordinator, Status = UserStatus.Inactive });
        fixture.Users.Add(new User { Id = 53, FullName = "Admin", Email = "admin@helix.test", Role = UserRole.Admin, Status = UserStatus.Active });
        var order = new List<string>();
        IEnumerable<long> recipients = [];
        fixture.Publisher.Setup(p => p.EnqueueMany(It.IsAny<IEnumerable<long>>(), It.IsAny<NotificationType>(),
                It.IsAny<string>(), It.IsAny<string?>(), It.IsAny<string?>()))
            .Callback<IEnumerable<long>, NotificationType, string, string?, string?>((ids, _, _, _, _) =>
            {
                recipients = ids.ToList();
                order.Add("enqueue");
            });
        fixture.Context.Setup(c => c.SaveChangesAsync(It.IsAny<CancellationToken>()))
            .Callback(() => order.Add("save"))
            .ReturnsAsync(1);
        fixture.Publisher.Setup(p => p.DispatchQueuedRealtimeAsync(It.IsAny<CancellationToken>()))
            .Callback(() => order.Add("dispatch"))
            .Returns(Task.CompletedTask);

        // Act
        await Handler(fixture).Handle(StudentImportTestFixture.ValidSubmit(), CancellationToken.None);

        // Assert: one notification per active Coordinator, saved with the batch, pushed only after the save.
        Assert.Equal([50L, 51L], recipients.Order());
        fixture.Publisher.Verify(p => p.EnqueueMany(
            It.IsAny<IEnumerable<long>>(),
            NotificationType.Enrollment,
            "Danh sách học viên mới chờ duyệt",
            "Hope Representative đã gửi danh sách 1 học viên cho lớp ENG101-01.",
            "/coordinator/import-reviews"), Times.Once);
        // Two saves in one transaction (batch, then the audit row naming it); push only after both.
        Assert.Equal(["enqueue", "save", "save", "dispatch"], order);
    }

    [Fact]
    public async Task Handle_ValidSubmission_AuditRowIsEnrichedBeforeItIsSaved()
    {
        // REV-01: AuditBehavior adds the audit row before the handler runs, so it is written by the
        // handler's saves. Enrichment after the last save would never reach the database.
        var fixture = new StudentImportTestFixture();
        var audit = fixture.AuditScope.Current!;
        var snapshots = new List<(string? EntityId, string? Details)>();
        fixture.Context.Setup(c => c.SaveChangesAsync(It.IsAny<CancellationToken>()))
            .Callback(() =>
            {
                snapshots.Add((audit.EntityId, audit.Details));
                foreach (var batch in fixture.Batches.Where(b => b.Id == 0)) batch.Id = 901;
            })
            .ReturnsAsync(1);

        await Handler(fixture).Handle(StudentImportTestFixture.ValidSubmit(), CancellationToken.None);

        Assert.Equal(2, snapshots.Count);
        // First save (batch insert): details already present; counts only, no student email.
        Assert.Contains("Rows: 1", snapshots[0].Details);
        Assert.DoesNotContain("@", snapshots[0].Details);
        // Second save (same transaction): the audit row names the new batch.
        Assert.Equal("901", snapshots[1].EntityId);
        Assert.Contains("Rows: 1", snapshots[1].Details);
    }

    [Fact]
    public async Task Handle_RejectedSubmission_DoesNotNotifyCoordinators()
    {
        // Arrange
        var fixture = new StudentImportTestFixture(UserRole.Student);

        // Act
        await Assert.ThrowsAsync<ForbiddenAccessException>(() => Handler(fixture).Handle(
            StudentImportTestFixture.ValidSubmit(), CancellationToken.None));

        // Assert
        fixture.Publisher.Verify(p => p.EnqueueMany(It.IsAny<IEnumerable<long>>(), It.IsAny<NotificationType>(),
            It.IsAny<string>(), It.IsAny<string?>(), It.IsAny<string?>()), Times.Never);
        fixture.Publisher.Verify(p => p.DispatchQueuedRealtimeAsync(It.IsAny<CancellationToken>()), Times.Never);
    }

    private static SubmitImportBatchCommandHandler Handler(StudentImportTestFixture fixture) => new(
        fixture.Context.Object, fixture.CurrentUser.Object, fixture.AuditScope, fixture.Publisher.Object);
}
