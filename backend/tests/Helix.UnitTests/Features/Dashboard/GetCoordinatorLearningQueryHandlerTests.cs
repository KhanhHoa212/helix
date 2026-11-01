using Helix.Application.Common.Exceptions;
using Helix.Application.Contracts.Persistence;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.Dashboard.Queries.GetCoordinatorLearning;
using Helix.Application.Features.Dashboard.Queries.GetCoordinatorStudentEvidence;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using Helix.UnitTests.Common;
using MockQueryable.Moq;
using Moq;

namespace Helix.UnitTests.Features.Dashboard;

public class GetCoordinatorLearningQueryHandlerTests
{
    [Fact]
    public async Task Handle_WithLateJoinAndDraftAssignment_ExcludesBothFromMissingDenominator()
    {
        var f = new Fixture();
        f.Enroll(11, new(2026, 9, 1, 0, 0, 0, TimeSpan.Zero));
        f.Enroll(12, new(2026, 9, 16, 10, 0, 1, TimeSpan.Zero));
        f.Enroll(13, new(2026, 9, 16, 10, 0, 0, TimeSpan.Zero)); // exactly deadline: eligible
        f.Assign(1);
        f.Assign(2, AssignmentStatus.Draft);
        var result = await f.Learning();
        Assert.Equal(2, result.Assignments.Missing);
        Assert.Equal(0, result.Assignments.AwaitingGrade);
        Assert.Equal(2, result.Trend.Sum(w => w.Assignments.Missing));
        Assert.Single(result.Classes.Items);
        var students = await f.Students();
        Assert.False(Assert.Single(students.Students.Items, s => s.StudentId == 12).HasEvidence);
        Assert.Equal(3, students.Students.TotalCount);
    }

    [Fact]
    public async Task Handle_WithRepeatedEnrollmentAndLatestAttempts_CountsOnceAndUsesOnlyCurrentGrade()
    {
        var f = new Fixture();
        f.Enroll(11); f.Enroll(11); f.Enroll(12); f.Enroll(13);
        var assignment = f.Assign(1);
        f.Submit(1, assignment, 11, 1, SubmissionStatus.Returned, currentGrade: true);
        f.Submit(2, assignment, 11, 2, SubmissionStatus.Submitted);
        f.Submit(3, assignment, 12, 1, SubmissionStatus.Graded, currentGrade: false);
        f.Submit(4, assignment, 13, 1, SubmissionStatus.Graded, currentGrade: true);
        var result = await f.Learning();
        Assert.Equal(0, result.Assignments.Missing);
        Assert.Equal(2, result.Assignments.AwaitingGrade);
        Assert.Equal(1, result.Assignments.Unreleased);
        Assert.Equal(0, result.Assignments.Returned);
        Assert.Equal(2, result.AwaitingGrade);
        Assert.Equal(1, result.Unreleased);
    }

    [Fact]
    public async Task Handle_WithWithdrawnAttempt_DoesNotTreatDraftAsSubmitted()
    {
        var f = new Fixture(); f.Enroll(11);
        var a = f.Assign(1);
        f.Submit(1, a, 11, 1, SubmissionStatus.NotSubmitted);
        var result = await f.Learning();
        Assert.Equal(1, result.Assignments.Missing);
        Assert.Equal(0, result.AwaitingGrade);
    }

    [Fact]
    public async Task Handle_WithOldGradingBacklog_IncludesQueueOutsideSelectedPeriodButNotSupersededAttempts()
    {
        var f = new Fixture(); f.Enroll(11); f.Enroll(12);
        var a = f.Assign(1); a.Deadline = new(2026, 1, 1, 0, 0, 0, TimeSpan.Zero);
        f.Submit(1, a, 11, 1, SubmissionStatus.Submitted);
        f.Submit(2, a, 12, 1, SubmissionStatus.Submitted);
        f.Submit(3, a, 12, 2, SubmissionStatus.NotSubmitted);
        var result = await f.Learning();
        Assert.Equal(0, result.Assignments.Missing);
        Assert.Empty(result.Classes.Items);
        Assert.Equal(1, result.AwaitingGrade);
    }

    [Fact]
    public async Task Handle_WithUnverifiedLegacyDecision_ExcludesAbsenceAndReportsPending()
    {
        var f = new Fixture(); f.Enroll(11); f.Enroll(12);
        var session = f.Session(1);
        f.Record(session, 11, AttendanceStatus.Absent, true);
        f.Record(session, 12, AttendanceStatus.Absent, false);
        var cancelled = f.Session(2, SessionStatus.Cancelled);
        f.Record(cancelled, 11, AttendanceStatus.Absent, true);
        f.Session(3).SessionDate = new(2026, 9, 18);
        var result = await f.Learning();
        Assert.Equal(1, result.Attendance.Absent);
        Assert.Equal(1, result.Attendance.Unrecorded);
        Assert.Equal(0, result.Attendance.LegacyRecords);
        Assert.Equal(1, result.Attendance.NeedsReviewRecords);
        Assert.Equal(2, (await f.Students()).Students.TotalCount);
    }

    [Fact]
    public async Task Handle_WithMissingAttendanceRowsAndAfterStartEnrollment_CountsEligibleUnknownOnly()
    {
        var f = new Fixture();
        f.Enroll(11, new(2026, 9, 16, 11, 59, 0, TimeSpan.Zero)); // 18:59 Vietnam
        f.Enroll(12, new(2026, 9, 16, 12, 0, 1, TimeSpan.Zero)); // after 19:00 start
        f.Session(1);
        var result = await f.Learning();
        Assert.Equal(1, result.Attendance.Unrecorded);
        Assert.Equal(0, result.Attendance.Absent);
    }

    [Fact]
    public async Task Handle_WithCompletedClassAndExitedStudent_PreservesInPeriodHistoricalEvidence()
    {
        var f = new Fixture(); f.Class.Status = ClassStatus.Completed;
        var e = f.Enroll(11); e.Status = EnrollmentStatus.Dropped; e.UnenrolledAt = new(2026, 9, 17, 0, 0, 0, TimeSpan.Zero);
        f.Record(f.Session(1), 11, AttendanceStatus.Present, true);
        var result = await f.Learning();
        Assert.Equal(1, result.Attendance.Present);
        Assert.Single(result.Classes.Items);
        var filtered = await f.Learning(new() { ProgramId = 999 });
        Assert.Equal(0, filtered.Attendance.Present);
    }

    [Fact]
    public async Task Handle_WithStudentEvidencePages_UsesDeterministicServerPagingAndNoRiskLabel()
    {
        var f = new Fixture(); f.Enroll(11); f.Enroll(12); f.Assign(1);
        f.Record(f.Session(1), 12, AttendanceStatus.Absent, true);
        var result = await f.Students(new() { PageNumber = 1, PageSize = 1 });
        Assert.Equal(2, result.Students.TotalCount);
        Assert.Equal(12, Assert.Single(result.Students.Items).StudentId);
        f.Db.Verify(c => c.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Never);
    }

    [Theory]
    [InlineData(UserRole.Mentor)]
    [InlineData(UserRole.Student)]
    [InlineData(UserRole.HopeSchoolRepresentative)]
    public async Task Handle_WithOtherRole_RejectsCoordinatorEvidence(UserRole role)
    {
        var f = new Fixture(role);
        await Assert.ThrowsAsync<ForbiddenAccessException>(() => f.Learning());
        await Assert.ThrowsAsync<ForbiddenAccessException>(() => f.Students());
    }

    [Fact]
    public async Task Handle_StudentSummary_DoesNotChangeWithPaginationAndCountsUnrecordedSeparately()
    {
        var f = new Fixture(); f.Enroll(11); f.Enroll(12); f.Enroll(13); f.Assign(1);
        f.Record(f.Session(1), 12, AttendanceStatus.Absent, true);
        var first = await f.Students(new() { PageSize = 1 });
        var second = await f.Students(new() { PageSize = 1, PageNumber = 2 });
        Assert.Equal(first.Summary, second.Summary);
        Assert.Equal(3, first.Summary!.UniqueStudents);
        Assert.Equal(1, first.Summary.RecordedAbsences);
        Assert.Equal(2, first.Summary.UnrecordedAttendance);
        Assert.Equal(3, first.Summary.MissingAssignments);
    }

    [Fact]
    public async Task Handle_CurrentEnrollmentWithoutOpportunities_IsNotTreatedAsPerfectOrMissingWork()
    {
        var f = new Fixture(); f.Enroll(11);
        var result = await f.Students();
        var row = Assert.Single(result.Students.Items);
        Assert.False(row.HasEvidence);
        Assert.Equal(1, result.Summary!.StudentsWithoutEvidence);
        Assert.Equal(0, row.Assignments.Missing);
    }

    [Fact]
    public async Task Handle_CustomPastPeriod_UsesVietnamBoundariesAndRejectsFutureDates()
    {
        var f = new Fixture(); f.Enroll(11); f.Record(f.Session(1), 11, AttendanceStatus.Present, true);
        var result = await f.Learning(new() { FromDate = new(2026, 9, 16), ToDate = new(2026, 9, 16) });
        Assert.Equal(1, result.Attendance.Present);
        Assert.Equal("Asia/Ho_Chi_Minh", result.Context!.TimeZone);
        await Assert.ThrowsAsync<ValidationException>(() => f.Learning(new() { FromDate = new(2027, 1, 1), ToDate = new(2027, 1, 2) }));
    }

    [Fact]
    public async Task Handle_Evidence_ReturnsTheActualSessionAndAssignmentWithoutUnreleasedFeedback()
    {
        var f = new Fixture(); f.Enroll(11);
        var session = f.Session(41); session.Title = "Original speaking session";
        f.Record(session, 11, AttendanceStatus.Absent, true);
        var assignment = f.Assign(51); assignment.Title = "Original learning task";
        f.Submit(61, assignment, 11, 1, SubmissionStatus.Graded, currentGrade: true);
        var result = await f.Evidence("attendance");
        Assert.Equal(41, Assert.Single(result.AttendanceRows!.Items).SessionId);
        Assert.Equal(1, result.Attendance.Absent);
        Assert.Equal("Original speaking session", result.AttendanceRows.Items[0].Title);
        var work = Assert.Single((await f.Evidence("assignments")).AssignmentRows!.Items);
        Assert.Equal(51, work.AssignmentId);
        Assert.Equal("Unreleased", work.Status);
        Assert.Null(work.ReturnedFeedback);
        Assert.Null(work.ReturnedScorePercent);
    }

    [Fact]
    public async Task Handle_HopeAudience_ExcludesOtherClassmatesAndInternalQueue()
    {
        var f = new Fixture(); f.Hope(11); f.Enroll(11); f.Enroll(12);
        var session = f.Session(1); f.Record(session, 11, AttendanceStatus.Present, true); f.Record(session, 12, AttendanceStatus.Absent, true);
        f.Assign(1);
        var learning = await f.Learning(new() { HopeAudience = true });
        Assert.Equal(1, learning.Attendance.Present); Assert.Equal(0, learning.Attendance.Absent);
        Assert.Equal(1, learning.Assignments.Missing); Assert.False(learning.QueueAvailable); Assert.Empty(learning.MentorQueue);
        var students = await f.Students(new() { HopeAudience = true });
        Assert.Equal(11, Assert.Single(students.Students.Items).StudentId); Assert.Equal("HopeSchool", students.Context!.Audience);
        await Assert.ThrowsAsync<ForbiddenAccessException>(() => f.Learning(new()));
    }
    [Fact]
    public async Task Handle_HistoricalPeriod_DoesNotBackdateTheCurrentQueue()
    {
        var f = new Fixture(); f.Enroll(11); var a = f.Assign(1); f.Submit(1, a, 11, 1, SubmissionStatus.Submitted);
        var result = await f.Learning(new() { FromDate = new(2026, 9, 1), ToDate = new(2026, 9, 2) });
        Assert.Equal(0, result.Assignments.AwaitingGrade); Assert.Equal(1, result.AwaitingGrade);
    }

    [Fact]
    public async Task Report_Capture_PreservesCountsAndEvidenceAfterSourceChanges()
    {
        var f = new Fixture(); f.Enroll(11); f.Record(f.Session(41), 11, AttendanceStatus.Present, true); f.Assign(51);
        var preview = await f.Report();
        Assert.Equal("ReportSnapshot", preview.Context.Mode);
        Assert.Equal("text", Assert.Single(preview.Tables, t => t.Key == "students").Columns[0].Type);
        Assert.Equal(1, Assert.Single(preview.Tables, t => t.Key == "students").TotalCount);
        Assert.Equal(1, Assert.Single(preview.Tables, t => t.Key == "attendance").TotalCount);
        Assert.Equal(1, Assert.Single(preview.Tables, t => t.Key == "assignments").TotalCount);
        var before = await f.ReportService!.Get(preview.Id, false, "attendance", 1, 20, default);
        f.Record(f.Session(42), 11, AttendanceStatus.Absent, true);
        var after = await f.ReportService.Get(preview.Id, false, "attendance", 1, 20, default);
        Assert.Equal(System.Text.Json.JsonSerializer.Serialize(before), System.Text.Json.JsonSerializer.Serialize(after));
    }

    [Fact]
    public async Task Handle_LearningAndStudentResultFilters_KeepPreFilterCountsAndCurrentMentor()
    {
        var f = new Fixture(); f.Enroll(11); f.Enroll(12);
        f.Class.Mentor = new() { Id = 50, FullName = "Current mentor" };
        var session = f.Session(1); f.Record(session, 11, AttendanceStatus.Absent, true);
        var learning = await f.Learning(new() { Problem = "Unrecorded" });
        Assert.Equal(1, learning.AttentionCounts["All"]);
        Assert.Equal(1, learning.AttentionCounts["Absent"]);
        Assert.Equal("Current mentor", Assert.Single(learning.Classes.Items).CurrentMentorName);
        var students = await f.Students(new() { Problem = "Absent" });
        Assert.Single(students.Students.Items);
        Assert.Equal(2, students.AttentionCounts["All"]);
        Assert.Equal(1, students.AttentionCounts["Unrecorded"]);
    }
    [Fact]
    public async Task Report_StudentProblemFilter_AppliesBeforeEvidenceQuotaAndPaging()
    {
        var f = new Fixture();
        for (var student = 11; student < 212; student++) f.Enroll(student);
        for (var id = 1; id <= 100; id++) f.Session(id);
        f.Record(f.Session(101), 11, AttendanceStatus.Absent, true);
        // The class has >20,000 opportunities, but the selected learner has only 101.
        var report = await f.Report(new() { Problem = "Absent" });
        Assert.Equal(1, report.Tables.Single(t => t.Key == "students").TotalCount);
        Assert.Equal(101, report.Tables.Single(t => t.Key == "attendance").TotalCount);
        Assert.All(report.Tables.Single(t => t.Key == "attendance").Rows, r => Assert.Equal("11", r[1]?.ToString()));
    }
    [Fact]
    public async Task Report_OversizedArtifact_RejectsBeforeAnyStorageOrMetadataWrite()
    {
        var f = new Fixture(); f.Enroll(11); f.Session(1);
        await Assert.ThrowsAsync<ValidationException>(() => f.Report(maxBytes: 1));
        f.Storage!.VerifyNoOtherCalls();
        f.Db.Verify(db => db.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Never);
    }

    [Fact]
    public async Task Handle_ConfirmedDecisionWithDeletedRecorder_RemainsConfirmedWithoutInferringAutomaticSource()
    {
        var f = new Fixture(); f.Enroll(11); f.Record(f.Session(1), 11, AttendanceStatus.Absent, true); f.ClearRecordActor();
        var value = await f.Learning(); var detail = await f.Evidence("attendance");
        Assert.Equal(1, value.Attendance.Absent); Assert.Equal(0, value.Attendance.Unrecorded); Assert.Equal(1, value.Attendance.UnattributedRecords);
        var row = Assert.Single(detail.AttendanceRows!.Items); Assert.Equal("Staff", row.RecordingSource); Assert.False(row.LegacyRecord);
    }
    [Fact]
    public async Task Queue_UsesCurrentAllTimeScope_AndExcludesReturnedGrades()
    {
        var f = new Fixture(); f.Enroll(11); var work = f.Assign(1); work.Deadline = new(2026, 1, 1, 0, 0, 0, TimeSpan.Zero); f.Submit(1, work, 11, 1, SubmissionStatus.Submitted);
        var queue = await f.Queue(); Assert.Equal(1, queue.Rows.TotalCount); Assert.Equal("AwaitingGrade", Assert.Single(queue.Rows.Items).State);
        var report = await f.ReportLearning(); Assert.Single(report.Tables.Single(t => t.Key == "queueDetails").Rows);
        f.Hope(11); await Assert.ThrowsAsync<ForbiddenAccessException>(() => f.Queue());
    }
    [Fact]
    public async Task Evidence_SelectedIssue_ReturnsOnlyMatchingRows()
    {
        var f = new Fixture(); f.Enroll(11); f.Record(f.Session(1), 11, AttendanceStatus.Present, true); f.Record(f.Session(2), 11, AttendanceStatus.Absent, true);
        var result = await f.Evidence("attendance", "Absent"); Assert.Equal(1, result.AttendanceRows!.TotalCount); Assert.Equal("Absent", Assert.Single(result.AttendanceRows.Items).Status);
        Assert.Equal(1, result.Attendance.Present); // Summary remains the full selected learner/class period.
    }

    [Fact]
    public async Task Dashboard_RequiresTwoLowPublishedResults_AndNormalizesMaximumScore()
    {
        var f = new Fixture(); f.Enroll(11);
        var a = f.Assign(1); a.MaxScore = 20;
        f.Submit(1, a, 11, 1, SubmissionStatus.Returned, currentGrade: true);
        f.SetScore(1, 8); // 4/10 after normalization
        var boundary = f.Assign(2); boundary.MaxScore = 20;
        f.Submit(2, boundary, 11, 1, SubmissionStatus.Returned, currentGrade: true);
        f.SetScore(2, 10); // exactly 5/10 does not trigger the rule
        var unpublished = f.Assign(3); unpublished.MaxScore = 10;
        f.Submit(3, unpublished, 11, 1, SubmissionStatus.Graded, currentGrade: true);
        f.SetScore(3, 1);
        var before = (await f.Learning()).Dashboard!;
        Assert.Equal(2, before.GradeSamples);
        Assert.Equal(45m, before.MeanPercent);
        Assert.Equal(0, before.AttentionStudents);
        var secondLow = f.Assign(4); secondLow.MaxScore = 10;
        f.Submit(4, secondLow, 11, 1, SubmissionStatus.Returned, currentGrade: true);
        f.SetScore(4, 4);
        var after = (await f.Learning()).Dashboard!;
        Assert.Equal(3, after.GradeSamples);
        Assert.Equal(1, after.AttentionStudents);
        Assert.Equal(2, Assert.Single(after.Attention).LowResults);
        var directory = await f.Students(new() { Problem = "Attention" });
        Assert.Equal(after.AttentionRows, directory.Students.TotalCount);
    }

    [Fact]
    public async Task Dashboard_OverviewIncludesClassesWithoutEvidence_SearchDoesNotChangeTotals()
    {
        var f = new Fixture(); f.Enroll(11);
        var overview = await f.Learning(new() { Overview = true });
        Assert.Single(overview.Classes.Items);
        Assert.Equal(1, overview.Classes.Items[0].EnrollmentSeats);
        Assert.Equal(0, overview.Dashboard!.GradeSamples);
        Assert.Null(overview.Dashboard.MeanPercent);
        var searched = await f.Learning(new() { Overview = true, Search = "no matching class" });
        Assert.Empty(searched.Classes.Items);
        Assert.Equal(overview.Dashboard.UniqueStudents, searched.Dashboard!.UniqueStudents);
        Assert.Equal(overview.Dashboard.ScopeClasses, searched.Dashboard.ScopeClasses);
    }

    [Fact]
    public async Task Teaching_UsesSessionMentor_ExcludesFutureAndCancelledSessions()
    {
        var f = new Fixture(); f.Enroll(11);
        var done = f.Session(1); done.MentorId = 81; done.Mentor = new() { Id = 81, FullName = "Actual session mentor" };
        var pending = f.Session(2, SessionStatus.Upcoming); pending.MentorId = 81; pending.Mentor = done.Mentor;
        var future = f.Session(3); future.SessionDate = new(2026, 9, 18); future.MentorId = 82; future.Mentor = new() { Id = 82, FullName = "Future mentor" };
        var cancelled = f.Session(4, SessionStatus.Cancelled); cancelled.MentorId = 81; cancelled.Mentor = done.Mentor;
        var result = await f.Insight("teaching");
        Assert.Equal(2, result.EndedSessions); Assert.Equal(1, result.CompletedSessions); Assert.Equal(120, result.ScheduledMinutes);
        var mentor = Assert.Single(result.Mentors!.Items); Assert.Equal("Actual session mentor", mentor.Name);
        Assert.Equal(2, mentor.Sessions); Assert.Single(result.Sessions!.Items);
    }

    [Fact]
    public async Task Evidence_ClassAbsences_NeverUseAnIndividualStudentLimit()
    {
        var f = new Fixture(); f.Enroll(11); f.Enroll(12);
        f.Policies.Add(new() { CourseId = 1, MaxAbsences = 3 });
        for (var id = 1; id <= 2; id++)
        {
            var session = f.Session(id);
            f.Record(session, 11, AttendanceStatus.Absent, true);
            f.Record(session, 12, AttendanceStatus.Absent, true);
        }
        var classEvidence = await f.Evidence("attendance", studentId: null);
        Assert.Equal(4, classEvidence.CumulativeAbsences);
        Assert.Null(classEvidence.AbsenceLimit);
        var studentEvidence = await f.Evidence("attendance");
        Assert.Equal(2, studentEvidence.CumulativeAbsences);
        Assert.Equal(3, studentEvidence.AbsenceLimit);
        Assert.Equal(0, (await f.Learning()).Dashboard!.AttentionStudents);
    }

    [Theory]
    [InlineData(false)]
    [InlineData(true)]
    public async Task Evidence_SelectedSession_PreservesSessionAndAudienceScope(bool hope)
    {
        var f = new Fixture(); f.Enroll(11); f.Enroll(12);
        if (hope) f.Hope(11);
        f.Record(f.Session(41), 11, AttendanceStatus.Absent, true);
        f.Record(f.Session(42), 11, AttendanceStatus.Present, true);
        var evidence = await f.Evidence("attendance", studentId: null, sessionId: 42, hope: hope);
        Assert.Equal(hope ? 1 : 2, evidence.AttendanceRows!.TotalCount);
        Assert.All(evidence.AttendanceRows.Items, row => Assert.Equal(42, row.SessionId));
        Assert.Equal(1, evidence.Attendance.Present);
        Assert.Equal(0, evidence.Attendance.Absent);
        Assert.Equal(hope ? 0 : 1, evidence.Attendance.Unrecorded);
        if (hope) Assert.All(evidence.AttendanceRows.Items, row => Assert.Equal(11, row.StudentId));
        await Assert.ThrowsAsync<ValidationException>(() => f.Evidence("attendance", sessionId: 999, hope: hope));
        f.Session(43).ClassId = 999;
        await Assert.ThrowsAsync<ValidationException>(() => f.Evidence("attendance", sessionId: 43, hope: hope));
    }

    [Fact]
    public async Task Learning_ReportDetailPage_PreservesRowsWithoutRecomputingSummary()
    {
        var f = new Fixture(); f.Enroll(11); f.Assign(1); f.Session(1);
        var complete = await f.Learning();
        var detail = await f.Learning(new() { IncludeSummary = false, IncludeDashboard = false });
        Assert.Equal(complete.Classes.TotalCount, detail.Classes.TotalCount);
        Assert.Equal(complete.Classes.Items, detail.Classes.Items);
        Assert.Empty(detail.Trend); Assert.Null(detail.Dashboard); Assert.Empty(detail.AttentionCounts);
        var summary = await f.Learning(new() { IncludeDashboard = false });
        Assert.Equal(complete.Attendance, summary.Attendance);
        Assert.Equal(complete.Assignments, summary.Assignments);
        Assert.Equal(complete.Trend, summary.Trend);
        Assert.Null(summary.Dashboard);
    }

    [Fact]
    public async Task Report_OverviewMetadataAndStoredScope_MatchTheEffectiveDataset()
    {
        var f = new Fixture(); f.Enroll(11); f.Assign(1);
        var session = f.Session(1); session.MentorId = 81; session.Mentor = new() { Id = 81, FullName = "Session mentor" };
        var report = await f.Report(new() { Overview = true, Search = "no matching class", Sort = "priority" }, view: "learning");
        var context = report.Tables.Single(t => t.Key == "context");
        Assert.Equal("—", context.Rows.Single(r => Equals(r[0], "Search"))[1]);
        Assert.Equal("Name", context.Rows.Single(r => Equals(r[0], "Sort"))[1]);
        Assert.Equal(1, report.Tables.Single(t => t.Key == "learning").TotalCount);
        var stored = Assert.Single(f.Db.Object.MonitoringReports);
        using var scope = System.Text.Json.JsonDocument.Parse(stored.ScopeJson);
        Assert.Equal(System.Text.Json.JsonValueKind.Null, scope.RootElement.GetProperty("search").ValueKind);
        Assert.Equal("name", scope.RootElement.GetProperty("sort").GetString());
        var normal = await f.Learning(new() { Overview = true });
        var summary = report.Tables.Single(t => t.Key == "summary");
        Assert.Equal(normal.Attendance.Unrecorded, summary.Rows[0][summary.Columns.FindIndex(c => c.Key == "unrecorded")]);
    }

    private sealed class Fixture
    {
        public Mock<IApplicationDbContext> Db { get; } = new();
        public Task<Helix.Application.Features.Dashboard.DTOs.MonitoringEvidenceDto> Evidence(string kind, string? problem = null, long? studentId = 11, long? sessionId = null, bool hope = false)
        {
            Bind(); return
            new Helix.Application.Features.Dashboard.Queries.GetMonitoringEvidence.GetMonitoringEvidenceQueryHandler(Db.Object, _actor.Object, new FrozenClock())
                .Handle(new() { ClassId = 1, StudentId = studentId, SessionId = sessionId, Kind = kind, Problem = problem, HopeAudience = hope }, default);
        }

        public void ClearRecordActor() { _attendance[^1].RecordedBy = null; }
        public Task<Helix.Application.Features.Dashboard.Queries.GetMonitoringGradingQueue.MonitoringQueueDto> Queue() { Bind(); return new Helix.Application.Features.Dashboard.Queries.GetMonitoringGradingQueue.GetMonitoringGradingQueueHandler(Db.Object, _actor.Object, new FrozenClock()).Handle(new() { FromDate = new(2026, 9, 1), ToDate = new(2026, 9, 2) }, default); }
        public Task<Helix.Application.Features.Dashboard.Reports.MonitoringReportData> ReportLearning() { Bind(); return new Helix.Application.Features.Dashboard.Reports.MonitoringReportCapture(Db.Object, _actor.Object, new FrozenClock()).Capture(Guid.NewGuid(), new(), "learning", "en", false, DateTimeOffset.MaxValue, default); }
        public Helix.Application.Features.Dashboard.Reports.MonitoringReportService? ReportService;
        public Mock<IFileStorageService>? Storage;
        public async Task<Helix.Application.Features.Dashboard.Reports.ReportPreview> Report(Helix.Application.Features.Dashboard.MonitoringScope? scope = null, long? maxBytes = null, string view = "students")
        {
            Bind();
            var reports = new List<MonitoringReport>(); var set = reports.BuildMockDbSet(); set.Setup(x => x.Add(It.IsAny<MonitoringReport>())).Callback<MonitoringReport>(r => reports.Add(r));
            Db.SetupGet(x => x.MonitoringReports).Returns(set.Object);
            Db.Setup(x => x.ExecuteMonitoringReadAsync(It.IsAny<Func<CancellationToken, Task>>(), It.IsAny<CancellationToken>()))
              .Returns((Func<CancellationToken, Task> action, CancellationToken ct) => action(ct));
            var files = new Dictionary<string, byte[]>(); var storage = new Mock<IFileStorageService>(); Storage = storage;
            storage.Setup(x => x.GenerateStorageKey(It.IsAny<string>())).Returns((string name) => "private/" + name);
            storage.Setup(x => x.UploadFileAtKeyAsync(It.IsAny<Stream>(), It.IsAny<string>(), It.IsAny<string>(), It.IsAny<string>(), It.IsAny<CancellationToken>()))
              .Returns(async (Stream stream, string name, string type, string key, CancellationToken ct) => { using var copy = new MemoryStream(); await stream.CopyToAsync(copy, ct); files[key] = copy.ToArray(); return key; });
            storage.Setup(x => x.DownloadFileAsync(It.IsAny<string>(), It.IsAny<CancellationToken>())).ReturnsAsync((string key, CancellationToken ct) => (Stream?)new MemoryStream(files[key]));
            var limits = new Mock<IFileStorageLimits>(); limits.SetupGet(x => x.MaxFileSizeBytes).Returns(maxBytes ?? 10_485_760);
            ReportService = new(Db.Object, _actor.Object, new FrozenClock(), storage.Object, limits.Object);
            return await ReportService.Create(scope ?? new(), view, "en", true, false, default);
        }
        private readonly Mock<ICurrentUserService> _actor = new();
        public Class Class { get; } = new() { Id = 1, Name = "Class", CourseId = 1, Course = new() { Id = 1, Name = "Course", ProgramId = 1, Program = new() { Id = 1, Name = "Program", Status = ProgramStatus.Active } } };
        private readonly List<User> _users;
        private readonly List<ImportBatchRow> _imports = [];
        public void Hope(long id) { _users[0].Role = UserRole.HopeSchoolRepresentative; _imports.Add(new() { CreatedUserId = id, ImportBatch = new() { Status = ImportBatchStatus.Approved } }); }

        public List<CourseAttendancePolicy> Policies { get; } = [];
        private readonly List<Enrollment> _enrollments = [];
        private readonly List<Session> _sessions = [];
        private readonly List<AttendanceRecord> _attendance = [];
        private readonly List<Assignment> _assignments = [];
        private readonly List<Submission> _submissions = [];
        private readonly List<Grade> _grades = [];
        public Fixture(UserRole role = UserRole.Coordinator)
        {
            _users = [new() { Id = 7, Role = role, Status = UserStatus.Active }];
            _actor.SetupGet(c => c.IsAuthenticated).Returns(true); _actor.SetupGet(c => c.UserId).Returns("7");
        }
        public Enrollment Enroll(long id, DateTimeOffset? at = null)
        {
            if (!_users.Any(u => u.Id == id)) _users.Add(new() { Id = id, FullName = $"Student {id}", Role = UserRole.Student });
            var e = new Enrollment { Id = _enrollments.Count + 1, ClassId = 1, Class = Class, StudentId = id, EnrolledAt = at ?? new(2026, 8, 1, 0, 0, 0, TimeSpan.Zero) };
            _enrollments.Add(e); return e;
        }
        public Assignment Assign(long id, AssignmentStatus status = AssignmentStatus.Published)
        {
            var a = new Assignment { Id = id, ClassId = 1, Class = Class, Status = status, Deadline = new(2026, 9, 16, 10, 0, 0, TimeSpan.Zero) };
            _assignments.Add(a); return a;
        }
        public void Submit(long id, Assignment a, long student, short attempt, SubmissionStatus status, bool? currentGrade = null)
        {
            var s = new Submission { Id = id, AssignmentId = a.Id, Assignment = a, StudentId = student, Student = _users.Single(u => u.Id == student), AttemptNumber = attempt, Status = status, SubmittedAt = new(2026, 9, 16, 9, 0, 0, TimeSpan.Zero) };
            _submissions.Add(s);
            if (currentGrade.HasValue) { var g = new Grade { Id = id, SubmissionId = id, IsCurrent = currentGrade.Value }; _grades.Add(g); s.Grades.Add(g); }
        }
        public void SetScore(long gradeId, decimal score) => _grades.Single(g => g.Id == gradeId).Score = score;
        public Session Session(long id, SessionStatus status = SessionStatus.Done)
        {
            var s = new Session { Id = id, ClassId = 1, Class = Class, SessionDate = new(2026, 9, 16), StartTime = new(19, 0), EndTime = new(20, 0), Status = status };
            _sessions.Add(s); return s;
        }
        public void Record(Session s, long student, AttendanceStatus status, bool recorded) => _attendance.Add(new() { Id = _attendance.Count + 1, SessionId = s.Id, Session = s, StudentId = student, Status = status, ConfirmationState = recorded ? AttendanceConfirmationState.Confirmed : AttendanceConfirmationState.NeedsReview, RecordedAt = recorded ? new(2026, 9, 16, 12, 0, 0, TimeSpan.Zero) : null, RecordedBy = recorded ? 8 : null });
        private void Bind()
        {
            Db.SetupGet(c => c.SkillAreas).Returns(new List<SkillArea>().BuildMockDbSet().Object);
            Db.SetupGet(c => c.CourseAttendancePolicies).Returns(Policies.BuildMockDbSet().Object);
            Db.SetupGet(c => c.ImportBatchRows).Returns(_imports.BuildMockDbSet().Object);
            Db.SetupGet(c => c.Users).Returns(_users.BuildMockDbSet().Object);
            Db.SetupGet(c => c.Classes).Returns(new List<Class> { Class }.BuildMockDbSet().Object);
            Db.SetupGet(c => c.Enrollments).Returns(_enrollments.BuildMockDbSet().Object);
            Db.SetupGet(c => c.Sessions).Returns(_sessions.BuildMockDbSet().Object);
            Db.SetupGet(c => c.AttendanceRecords).Returns(_attendance.BuildMockDbSet().Object);
            Db.SetupGet(c => c.Assignments).Returns(_assignments.BuildMockDbSet().Object);
            Db.SetupGet(c => c.Submissions).Returns(_submissions.BuildMockDbSet().Object);
            Db.SetupGet(c => c.Grades).Returns(_grades.BuildMockDbSet().Object);
        }
        public Task<Helix.Application.Features.Dashboard.DTOs.MonitoringInsightDto> Insight(string kind)
        { Bind(); Db.SetupGet(c => c.SkillAreas).Returns(new List<SkillArea>().BuildMockDbSet().Object); return new Helix.Application.Features.Dashboard.Queries.GetMonitoringInsight.GetMonitoringInsightQueryHandler(Db.Object, _actor.Object, new FrozenClock()).Handle(new() { Kind = kind }, default); }
        public Task<Helix.Application.Features.Dashboard.DTOs.CoordinatorLearningDto> Learning(GetCoordinatorLearningQuery? query = null)
        { Bind(); return new GetCoordinatorLearningQueryHandler(Db.Object, _actor.Object, new FrozenClock()).Handle(query ?? new(), default); }
        public Task<Helix.Application.Features.Dashboard.DTOs.CoordinatorStudentEvidenceDto> Students(GetCoordinatorStudentEvidenceQuery? query = null)
        { Bind(); return new GetCoordinatorStudentEvidenceQueryHandler(Db.Object, _actor.Object, new FrozenClock()).Handle(query ?? new(), default); }
    }
}
