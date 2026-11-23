using Helix.Application.Contracts.Persistence;
using Helix.Application.Features.Classes.Common;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using Microsoft.EntityFrameworkCore;

namespace Helix.Application.Features.Academic.Deletion;

/// <summary>The kind of academic record a "delete with contents" starts from.</summary>
public enum AcademicDeletionKind
{
    Program,
    Course,
    Class,
}

/// <summary>The record being deleted. Everything below it in the academic tree goes with it.</summary>
public readonly record struct AcademicDeletionRoot(AcademicDeletionKind Kind, long Id);

/// <summary>What deleting a record together with its contents removes, what it only detaches or keeps, and what is still running.</summary>
public sealed record AcademicDeletionImpact(
    AcademicDeletionKind Kind,
    long Id,
    string Name,
    int Courses,
    int Classes,
    int EnrolledStudents,
    int Sessions,
    int AttendanceRecords,
    int Assignments,
    int Submissions,
    int SubmittedStudentWork,
    // Kept, only unlinked from the deleted records: the placement/question catalog and shared library files.
    int AssessmentsDetached,
    int QuestionBanksDetached,
    int MaterialsKept,
    // What is still running, for the red warning. Same definitions the archive checks use.
    int OperationalClasses,
    int UpcomingSessions,
    int ActiveEnrollments);

/// <summary>
/// One definition of "everything under a program, a course or a class", shared by the preview and the delete so the
/// numbers the person confirmed are the rows that go. Queries only; nothing here writes.
/// </summary>
public static class AcademicDeletionScope
{
    public static string EntityName(AcademicDeletionKind kind) => kind switch
    {
        AcademicDeletionKind.Program => nameof(Domain.Entities.Program),
        AcademicDeletionKind.Course => nameof(Course),
        _ => nameof(Class),
    };

    public static Task<string?> NameAsync(IApplicationDbContext db, AcademicDeletionRoot root, CancellationToken cancellationToken)
    {
        var id = root.Id;
        return root.Kind switch
        {
            AcademicDeletionKind.Program => db.Programs.AsNoTracking().Where(x => x.Id == id)
                .Select(x => x.Name).FirstOrDefaultAsync(cancellationToken),
            AcademicDeletionKind.Course => db.Courses.AsNoTracking().Where(x => x.Id == id)
                .Select(x => x.Name).FirstOrDefaultAsync(cancellationToken),
            _ => db.Classes.AsNoTracking().Where(x => x.Id == id)
                .Select(x => x.Name).FirstOrDefaultAsync(cancellationToken),
        };
    }

    /// <summary>The courses that go. A class root deletes none.</summary>
    public static IQueryable<Course> Courses(IApplicationDbContext db, AcademicDeletionRoot root)
    {
        var id = root.Id;
        return root.Kind switch
        {
            AcademicDeletionKind.Program => db.Courses.Where(course => course.ProgramId == id),
            AcademicDeletionKind.Course => db.Courses.Where(course => course.Id == id),
            _ => db.Courses.Where(_ => false),
        };
    }

    public static IQueryable<Class> Classes(IApplicationDbContext db, AcademicDeletionRoot root)
    {
        var id = root.Id;
        return root.Kind switch
        {
            AcademicDeletionKind.Program => db.Classes.Where(c =>
                db.Courses.Any(course => course.Id == c.CourseId && course.ProgramId == id)),
            AcademicDeletionKind.Course => db.Classes.Where(c => c.CourseId == id),
            _ => db.Classes.Where(c => c.Id == id),
        };
    }

    public static IQueryable<Session> Sessions(IApplicationDbContext db, AcademicDeletionRoot root) =>
        db.Sessions.Where(s => Classes(db, root).Any(c => c.Id == s.ClassId));

    public static IQueryable<Assignment> Assignments(IApplicationDbContext db, AcademicDeletionRoot root) =>
        db.Assignments.Where(a => Classes(db, root).Any(c => c.Id == a.ClassId));

    public static IQueryable<Submission> Submissions(IApplicationDbContext db, AcademicDeletionRoot root) =>
        db.Submissions.Where(s => Assignments(db, root).Any(a => a.Id == s.AssignmentId));

    /// <summary>
    /// Assessments that lose their link. A program root also frees what hangs on the program itself; a course or a class
    /// only frees what hangs on its classes, so an assessment tied to the parent program stays in that program.
    /// </summary>
    public static IQueryable<Assessment> Assessments(IApplicationDbContext db, AcademicDeletionRoot root)
    {
        var id = root.Id;
        return root.Kind == AcademicDeletionKind.Program
            ? db.Assessments.Where(a => a.ProgramId == id || Classes(db, root).Any(c => c.Id == a.ClassId))
            : db.Assessments.Where(a => Classes(db, root).Any(c => c.Id == a.ClassId));
    }

    public static IQueryable<QuestionBank> QuestionBanks(IApplicationDbContext db, AcademicDeletionRoot root)
    {
        var id = root.Id;
        return root.Kind == AcademicDeletionKind.Program
            ? db.QuestionBanks.Where(b => b.ProgramId == id || Classes(db, root).Any(c => c.Id == b.ClassId))
            : db.QuestionBanks.Where(b => Classes(db, root).Any(c => c.Id == b.ClassId));
    }

    public static async Task<AcademicDeletionImpact?> ReadAsync(
        IApplicationDbContext db, AcademicDeletionRoot root, DateTime utcNow, CancellationToken cancellationToken)
    {
        var name = await NameAsync(db, root, cancellationToken);
        if (name is null) return null;

        // Sequential reads: one DbContext cannot run two queries at once.
        var courses = await Courses(db, root).CountAsync(cancellationToken);
        var classes = await Classes(db, root).CountAsync(cancellationToken);
        var students = await db.Enrollments.Where(e => Classes(db, root).Any(c => c.Id == e.ClassId))
            .Select(e => e.StudentId).Distinct().CountAsync(cancellationToken);
        var sessions = await Sessions(db, root).CountAsync(cancellationToken);
        var attendance = await db.AttendanceRecords.Where(r => Sessions(db, root).Any(s => s.Id == r.SessionId))
            .CountAsync(cancellationToken);
        var assignments = await Assignments(db, root).CountAsync(cancellationToken);
        var submissions = await Submissions(db, root).CountAsync(cancellationToken);
        var submitted = await Submissions(db, root).Where(s => s.Status != SubmissionStatus.NotSubmitted)
            .CountAsync(cancellationToken);
        var assessments = await Assessments(db, root).CountAsync(cancellationToken);
        var banks = await QuestionBanks(db, root).CountAsync(cancellationToken);
        var materials = await db.Materials.Where(m => Classes(db, root).Any(c => c.Id == m.ClassId))
            .CountAsync(cancellationToken);

        var (today, time) = AcademicDeliveryPolicy.LocalTime(utcNow);
        var operationalClasses = await Classes(db, root)
            .CountAsync(c => c.Status == ClassStatus.Upcoming || c.Status == ClassStatus.InProgress, cancellationToken);
        var upcomingSessions = await Sessions(db, root).CountAsync(s => s.Status != SessionStatus.Cancelled
            && (s.SessionDate > today || (s.SessionDate == today && s.EndTime > time)), cancellationToken);
        var activeEnrollments = await db.Enrollments.CountAsync(e => e.Status == EnrollmentStatus.Active
            && Classes(db, root).Any(c => c.Id == e.ClassId
                && (c.Status == ClassStatus.Upcoming || c.Status == ClassStatus.InProgress)), cancellationToken);

        return new AcademicDeletionImpact(root.Kind, root.Id, name, courses, classes, students, sessions, attendance,
            assignments, submissions, submitted, assessments, banks, materials,
            operationalClasses, upcomingSessions, activeEnrollments);
    }
}
