using Helix.Application.Common.Exceptions;
using Helix.Application.Contracts.Services;
using Helix.Application.Features.Assessments.Commands.StartAttempt;
using Helix.Application.Features.Assessments.Queries.GetActiveAssessments;
using Helix.Application.Features.Assessments.Queries.GetAttemptQuestions;
using Helix.Application.Features.QuestionCatalog;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using Helix.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;
using Npgsql;

internal static class NativeCatalogLegacyAcceptance
{
    private sealed class Actor(long id) : ICurrentUserService
    {
        public string? UserId=>id.ToString(System.Globalization.CultureInfo.InvariantCulture);
        public string? Email=>null;public bool IsAuthenticated=>true;public string? IpAddress=>null;public string? UserAgent=>null;
    }
    internal static async Task RunAsync(ApplicationDbContext original,long assessmentId)
    {
        ApplicationDbContext Open()=>new(new DbContextOptionsBuilder<ApplicationDbContext>().UseNpgsql(original.Database.GetConnectionString()!).Options);
        await using(var db=Open())
        {
            if(await CatalogLegacySelectionPolicy.PlacementRetiredAsync(db,default))
                throw new InvalidOperationException("Initializing a content bank retired the Student entry flow.");
            var preparationLearner=new User{FullName="Learner before cutover",Email=$"legacy-prepare-{Guid.NewGuid():N}@example.test",Role=UserRole.Student,Status=UserStatus.Active};
            db.Users.Add(preparationLearner);await db.SaveChangesAsync();
            await new StartAttemptCommandHandler(db,new Actor(preparationLearner.Id)).Handle(new(assessmentId),default);
            var catalog=await db.CatalogBanks.Include(x=>x.Bank).SingleAsync(x=>x.ManagementScope=="CoordinatorShared" && x.Bank.Type==BankType.Placement);
            catalog.LegacyPlacementRetiredAt=DateTimeOffset.UtcNow;
            catalog.LegacyPlacementRetiredBy=catalog.ManagedBy;
            await db.SaveChangesAsync();
            try
            {
                await db.Database.ExecuteSqlInterpolatedAsync($"UPDATE catalog_banks SET legacy_placement_retired_at=NULL,legacy_placement_retired_by=NULL WHERE id={catalog.Id}");
                throw new InvalidOperationException("Explicit cutover history could be cleared and silently reopen legacy tests.");
            }
            catch(PostgresException e) when(e.MessageText.Contains("CATALOG_CUTOVER_IMMUTABLE",StringComparison.Ordinal)){}
        }
        long continuingId,newStudentId,attemptId;
        await using(var db=Open())
        {
            var continuing=new User{FullName="Continuing legacy learner",Email=$"legacy-resume-{Guid.NewGuid():N}@example.test",Role=UserRole.Student,Status=UserStatus.Active};
            var fresh=new User{FullName="New placement learner",Email=$"legacy-new-{Guid.NewGuid():N}@example.test",Role=UserRole.Student,Status=UserStatus.Active};
            db.Users.AddRange(continuing,fresh);await db.SaveChangesAsync();continuingId=continuing.Id;newStudentId=fresh.Id;
            var attempt=new AssessmentAttempt{AssessmentId=assessmentId,StudentId=continuingId,AttemptNumber=1,Status=AttemptStatus.InProgress,StartedAt=DateTimeOffset.UtcNow,MaxScore=1};
            db.AssessmentAttempts.Add(attempt);await db.SaveChangesAsync();attemptId=attempt.Id;
        }
        await using(var db=Open())
        {
            var resumed=await new StartAttemptCommandHandler(db,new Actor(continuingId)).Handle(new(assessmentId),default);
            if(resumed.AttemptId!=attemptId)throw new InvalidOperationException("Legacy cutover broke an existing attempt.");
            var questions=await new GetAttemptQuestionsQueryHandler(db,new Actor(continuingId)).Handle(new(attemptId),default);
            if(questions.Count!=1)throw new InvalidOperationException("Legacy cutover changed the questions in an existing attempt.");
        }
        await using(var db=Open())
        {
            try{await new StartAttemptCommandHandler(db,new Actor(newStudentId)).Handle(new(assessmentId),default);throw new InvalidOperationException("A retired Placement assessment allowed a new attempt.");}
            catch(ConflictException e)when(e.Code=="CATALOG_LEGACY_PLACEMENT_RETIRED"){}
        }
        await using(var db=Open())
        {
            var fresh=await new GetActiveAssessmentsQueryHandler(db,new Actor(newStudentId)).Handle(new(),default);
            var continuing=await new GetActiveAssessmentsQueryHandler(db,new Actor(continuingId)).Handle(new(),default);
            if(fresh.Any(a=>a.Id==assessmentId) || !continuing.Any(a=>a.Id==assessmentId))throw new InvalidOperationException("Placement visibility did not distinguish new learners from existing attempts.");
        }
        Console.WriteLine("PASS: initializing catalogs preserves the Student entry flow; explicit cutover prevents new legacy attempts while preserving existing attempts, questions and results.");
    }
}
