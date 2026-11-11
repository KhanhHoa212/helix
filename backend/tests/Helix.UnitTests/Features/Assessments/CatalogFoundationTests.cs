using Helix.Application.Features.QuestionCatalog;
using Helix.Domain.Entities;
using Helix.Domain.Enums;
using Helix.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;

namespace Helix.UnitTests.Features.Assessments;

public class CatalogFoundationTests
{
    [Fact]
    public void Baseline_UnknownHistory_StopsMigrationAndNamesTheMissingSource()
    {
        var e = Assert.Throws<InvalidOperationException>(() => MigrationBaseline.RequireKnownHistory(["old", "new"], ["old", "other_branch"]));
        Assert.Contains("DATABASE_BASELINE_MISMATCH", e.Message); Assert.Contains("other_branch", e.Message);
        MigrationBaseline.RequireKnownHistory(["old", "new"], ["old"]);
    }
    [Theory]
    [InlineData("20261019091157_AddAiPracticeEntities")]
    [InlineData("20261026163322_AddAiObservability")]
    [InlineData("20261026170628_AddLearningTwinCore")]
    public void Baseline_RetainedMigrationRequiresTheCompleteAuditedHistory(string single)
    {
        Assert.Throws<InvalidOperationException>(()=>MigrationBaseline.RequireKnownHistory(["source"],["source",single]));
        var retired=new[]{"20261019091157_AddAiPracticeEntities","20261026163322_AddAiObservability","20261026170628_AddLearningTwinCore"};
        MigrationBaseline.RequireKnownHistory(["source"],retired.Append("source"));
        Assert.Empty(MigrationBaseline.UnknownApplied(["source"],retired));
        Assert.Equal(3,MigrationBaseline.RetainedApplied(retired).Length);
        Assert.True(MigrationBaseline.IsRetainedSharedHistory(retired));
        Assert.False(MigrationBaseline.IsRetainedSharedHistory(["ordinary_local_migration"]));
        Assert.Throws<InvalidOperationException>(()=>MigrationBaseline.RequireKnownHistory(["source"],retired.Append("unknown")));
    }
    [Theory]
    [InlineData(BankType.Placement, "Placement", "Approved", "Eligible", false)]
    [InlineData(BankType.Practice, "Placement", "Approved", "Eligible", false)]
    [InlineData(BankType.Practice, "None", "Draft", "Eligible", false)]
    [InlineData(BankType.Practice, "None", "Approved", "Pilot", false)]
    [InlineData(BankType.Practice, "None", "Approved", "Eligible", true)]
    public void Practice_RequiresItsOwnApprovedEligibleCatalog(BankType bank, string family, string review, string readiness, bool expected) =>
        Assert.Equal(expected, QuestionContentPolicy.CanUseForPractice(bank, family, review, readiness));

    [Fact]
    public void Publication_DoesNotPromoteUnknownLevelOrAmbiguousAnswerKey()
    {
        var q = Valid(); Assert.Empty(QuestionContentPolicy.PublicationErrors(q));
        q.TargetCefr = null; q.Options.Last().IsCorrect = true;
        var errors = QuestionContentPolicy.PublicationErrors(q);
        Assert.Contains(errors, e => e.Contains("CEFR")); Assert.Contains(errors, e => e.Contains("answer key"));
        q = Valid(); Assert.Empty(QuestionContentPolicy.PublicationErrors(q));
    }
    [Fact]
    public void DraftFingerprint_ChangesForAnswersSkillAndCefr_NotReviewStateOrLegacyObjectives()
    {
        var q = Valid(); var original = QuestionContentPolicy.DraftFingerprint(q); q.ReviewStatus = "Approved";
        Assert.Equal(original, QuestionContentPolicy.DraftFingerprint(q)); q.Options.First().Content = "Changed";
        Assert.NotEqual(original, QuestionContentPolicy.DraftFingerprint(q));
        q = Valid();
        q.Objectives.Add(new QuestionObjectiveLink { ObjectiveId = 9, IsPrimary = true });
        Assert.Equal(original, QuestionContentPolicy.DraftFingerprint(q));
        q = Valid();
        q.SkillAreaId = 2;
        Assert.NotEqual(original, QuestionContentPolicy.DraftFingerprint(q));
        q = Valid();
        q.TargetCefr = "B2";
        Assert.NotEqual(original, QuestionContentPolicy.DraftFingerprint(q));
    }

    [Theory]
    [InlineData("null")]
    [InlineData("[]")]
    [InlineData("{}")]
    [InlineData("{\"en\":\" \"}")]
    [InlineData("not json")]
    public void Publication_WithoutMeaningfulExplanation_RejectsContent(string explanation)
    {
        var q = Valid();
        q.ExplanationJson = explanation;
        Assert.NotEmpty(QuestionContentPolicy.PublicationErrors(q));
    }

    [Fact]
    public void Publication_AiContentWithoutJob_RequiresProvenance()
    {
        var q = Valid();
        q.OriginKind = "AI";
        Assert.Contains(QuestionContentPolicy.PublicationErrors(q), e => e.Contains("provenance"));
        q.ContentJobId = 12;
        Assert.Empty(QuestionContentPolicy.PublicationErrors(q));
    }
    [Fact]
    public void Model_NewCatalogTables_DoNotChangeLegacyQuestionColumns()
    {
        using var db = new ApplicationDbContext(new DbContextOptionsBuilder<ApplicationDbContext>().UseNpgsql("Host=localhost;Database=unused;Username=unused;Password=unused").Options);
        var version = db.Model.FindEntityType(typeof(QuestionContentVersion))!;
        Assert.Equal("question_content_versions", version.GetTableName());
        Assert.Contains(version.GetIndexes(), i => i.IsUnique && i.Properties.Select(p => p.Name).SequenceEqual(new[] { "QuestionId", "VersionNumber" }));
        Assert.All(version.GetForeignKeys(), fk => Assert.Equal(DeleteBehavior.Restrict, fk.DeleteBehavior));
        Assert.DoesNotContain(db.Model.FindEntityType(typeof(Question))!.GetProperties(), p => p.Name == "CurrentVersionId");
    }
    [Fact]
    public void Migration_IsAdditiveGuardedAndDoesNotReclassifyLegacyContentAsApproved()
    {
        var migration = new Helix.Infrastructure.Persistence.Migrations.AddQuestionCatalogFoundation();
        var operations = migration.UpOperations;
        Assert.Equal(14, operations.OfType<Microsoft.EntityFrameworkCore.Migrations.Operations.CreateTableOperation>().Count());
        Assert.DoesNotContain(operations, o => o is Microsoft.EntityFrameworkCore.Migrations.Operations.DropTableOperation or Microsoft.EntityFrameworkCore.Migrations.Operations.DropColumnOperation or Microsoft.EntityFrameworkCore.Migrations.Operations.AlterColumnOperation);
        var sql = string.Join("\n", operations.OfType<Microsoft.EntityFrameworkCore.Migrations.Operations.SqlOperation>().Select(o => o.Sql));
        Assert.Contains("DATABASE_BASELINE_MISMATCH", sql);
        Assert.Contains("LegacyUnreviewed", sql); Assert.Contains("legacy_reconstructed", sql);
        Assert.Contains("QUESTION_VERSION_IMMUTABLE", sql); Assert.Contains("QUESTION_REVIEW_INCOMPLETE", sql);
        Assert.DoesNotContain("UPDATE questions", sql, StringComparison.OrdinalIgnoreCase);
        Assert.Throws<NotSupportedException>(() => migration.DownOperations);
    }
    [Theory]
    [InlineData("Pilot", false, false)]
    [InlineData("Pilot", true, true)]
    [InlineData("Eligible", false, true)]
    [InlineData("Suspended", true, false)]
    public void Placement_PilotContent_RequiresExplicitPilotMode(string eligibility, bool pilot, bool expected) =>
        Assert.Equal(expected, QuestionContentPolicy.CanUseForPlacement(BankType.Placement, "Placement", "Approved", eligibility, pilot));

    [Fact]
    public void Group_Membership_RequiresTheSameBankThroughCompositeForeignKeys()
    {
        using var db = new ApplicationDbContext(new DbContextOptionsBuilder<ApplicationDbContext>().UseNpgsql("Host=localhost;Database=unused;Username=unused;Password=unused").Options);
        var item = db.Model.FindEntityType(typeof(QuestionSetItem))!;
        Assert.Equal(2, item.GetForeignKeys().Count(f => f.Properties.Any(p => p.Name == "BankId")));
        var migration = new Helix.Infrastructure.Persistence.Migrations.AddQuestionSetVersions();
        Assert.Equal(3, migration.UpOperations.OfType<Microsoft.EntityFrameworkCore.Migrations.Operations.CreateTableOperation>().Count());
        Assert.Throws<NotSupportedException>(() => migration.DownOperations);
    }

    [Fact]
    public void Model_MatchesTheScaffoldedMigrationSnapshot()
    {
        using var db = new ApplicationDbContext(new DbContextOptionsBuilder<ApplicationDbContext>().UseNpgsql("Host=localhost;Database=unused;Username=unused;Password=unused").Options);
        Assert.False(db.Database.HasPendingModelChanges());
        Assert.Contains("20260912100953_AddLearningProfile", db.Database.GetMigrations());
        Assert.Contains("20260912143353_UpdateLearningProfileFields", db.Database.GetMigrations());
    }
    [Fact]
    public void DeliveryMigration_UsesExtensionsAndPreservesLegacyAssessmentTables()
    {
        var migration = new Helix.Infrastructure.Persistence.Migrations.AddVersionedLearningDelivery();
        var operations = migration.UpOperations;
        Assert.Equal(13, operations.OfType<Microsoft.EntityFrameworkCore.Migrations.Operations.CreateTableOperation>().Count());
        Assert.DoesNotContain(operations, o => o is Microsoft.EntityFrameworkCore.Migrations.Operations.DropTableOperation
            or Microsoft.EntityFrameworkCore.Migrations.Operations.DropColumnOperation
            or Microsoft.EntityFrameworkCore.Migrations.Operations.AlterColumnOperation);
        Assert.DoesNotContain(operations.OfType<Microsoft.EntityFrameworkCore.Migrations.Operations.AddColumnOperation>(),
            o => o.Table is "assessments" or "assessment_attempts" or "assessment_results" or "attempt_answers");
        Assert.Throws<NotSupportedException>(() => migration.DownOperations);
    }

    [Fact]
    public void DeliveryModel_ConstrainsAnswersToTheirVersionAndSessionsToTheirStudent()
    {
        using var db = new ApplicationDbContext(new DbContextOptionsBuilder<ApplicationDbContext>()
            .UseNpgsql("Host=localhost;Database=unused;Username=unused;Password=unused").Options);
        var selection = db.Model.FindEntityType(typeof(ResponseSelectedOption))!;
        Assert.Contains(selection.GetForeignKeys(), fk => fk.PrincipalEntityType.ClrType == typeof(QuestionVersionOption)
            && fk.Properties.Select(p => p.Name).SequenceEqual(new[] { "QuestionVersionId", "OptionKey" }));
        var session = db.Model.FindEntityType(typeof(StudySession))!;
        Assert.Contains(session.GetForeignKeys(), fk => fk.PrincipalEntityType.ClrType == typeof(StudentLearningPlan)
            && fk.Properties.Select(p => p.Name).SequenceEqual(new[] { "PlanId", "StudentId" }));
        Assert.True(db.Model.FindEntityType(typeof(ResultEstimate))!.FindProperty("EstimatedCefr")!.IsNullable);
        Assert.Null(new ResultEstimate().EstimatedCefr);
        Assert.Null(new ResultEstimate().EarnedPoints);
    }

    [Fact]
    public void SelfStudyMigration_PreservesProgressAndDoesNotDropHistoryOnRollback()
    {
        var migration = new Helix.Infrastructure.Persistence.Migrations.AddSelfStudyJourney();
        Assert.Equal(5, migration.UpOperations.OfType<Microsoft.EntityFrameworkCore.Migrations.Operations.CreateTableOperation>().Count());
        Assert.DoesNotContain(migration.UpOperations,
            o => o is Microsoft.EntityFrameworkCore.Migrations.Operations.DropTableOperation);
        Assert.Throws<NotSupportedException>(() => migration.DownOperations);
    }

    private static QuestionContentVersion Valid() => new() { SkillAreaId = 1, Prompt = "Choose the correct tense.", TargetCefr = "A2", ExplanationJson = "{\"en\":\"Use the present perfect here.\"}", Options = [new() { OptionKey = "a", Content = "has gone", IsCorrect = true, DisplayOrder = 0 }, new() { OptionKey = "b", Content = "go", DisplayOrder = 1 }] };
    [Theory]
    [InlineData("Grammar")]
    [InlineData("Vocabulary")]
    [InlineData("Reading")]
    [InlineData("Listening")]
    public void Publication_ContextTopicAndObjectiveAreOptional(string skill)
    {
        _ = skill;
        var errors = QuestionContentPolicy.PublicationErrors(Valid());
        Assert.Empty(errors);
    }

}
