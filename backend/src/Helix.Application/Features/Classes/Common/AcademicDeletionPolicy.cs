using Helix.Application.Contracts.Persistence;
using Helix.Domain.Entities;
using Helix.Domain.Enums;

namespace Helix.Application.Features.Classes.Common;

/// <summary>One predicate for permanent-delete commands and read-side capabilities.</summary>
public static class AcademicDeletionPolicy
{
    public static IQueryable<Class> DeletableClasses(IApplicationDbContext db) => db.Classes.Where(c =>
        (c.Status == ClassStatus.Upcoming || c.Status == ClassStatus.Archived)
        && !db.Enrollments.Any(e => e.ClassId == c.Id || e.TransferredToClassId == c.Id)
        && !db.Sessions.Any(s => s.ClassId == c.Id)
        && !db.Assignments.Any(a => a.ClassId == c.Id)
        && !db.Materials.Any(m => m.ClassId == c.Id)
        && !db.ClassMaterials.Any(link => link.ClassId == c.Id)
        && !db.Assessments.Any(assessment => assessment.ClassId == c.Id)
        && !db.QuestionBanks.Any(bank => bank.ClassId == c.Id)
        && !db.ImportBatches.Any(batch => batch.ClassId == c.Id)
        && !db.AttendanceExports.Any(export => export.ClassId == c.Id));

    public static IQueryable<Domain.Entities.Program> DeletablePrograms(IApplicationDbContext db) => db.Programs.Where(p =>
        !db.Courses.Any(c => c.ProgramId == p.Id)
        && !db.Assessments.Any(assessment => assessment.ProgramId == p.Id)
        && !db.QuestionBanks.Any(bank => bank.ProgramId == p.Id));
}
