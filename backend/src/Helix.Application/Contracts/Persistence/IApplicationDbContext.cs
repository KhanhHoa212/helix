using Helix.Domain.Entities;
using Microsoft.EntityFrameworkCore;

namespace Helix.Application.Contracts.Persistence;

public interface IApplicationDbContext
{
    DbSet<Student> Students { get; }
    DbSet<Mentor> Mentors { get; }
    DbSet<Domain.Entities.Program> Programs { get; }
    DbSet<Course> Courses { get; }
    DbSet<Class> Classes { get; }
    DbSet<ClassStudent> ClassStudents { get; }
    DbSet<Attendance> Attendances { get; }
    DbSet<Assignment> Assignments { get; }
    DbSet<Submission> Submissions { get; }
    DbSet<Report> Reports { get; }

    Task<int> SaveChangesAsync(CancellationToken cancellationToken = default);
}
