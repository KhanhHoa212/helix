using Helix.Application.Features.LearningCompanion;
using Helix.Domain.Entities;
using Helix.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Metadata;

namespace Helix.UnitTests.Features.LearningCompanion;

/// <summary>What the ledger table promises, read from the model without a database. The native PostgreSQL run proves the database enforces it.</summary>
public class StudentLearningEvidenceConfigurationTests
{
    private static IEntityType Ledger()
    {
        using var context = new ApplicationDbContext(new DbContextOptionsBuilder<ApplicationDbContext>()
            .UseNpgsql("Host=localhost;Database=metadata_only;Username=unused;Password=unused").Options);
        return context.GetService<IDesignTimeModel>().Model.FindEntityType(typeof(StudentLearningEvidence))!;
    }

    [Fact]
    public void Ledger_IsTheStudentLearningEvidenceTable()
    {
        var table = Ledger();

        Assert.Equal("student_learning_evidence", table.GetTableName());
        Assert.Equal("idempotency_key", table.FindProperty(nameof(StudentLearningEvidence.IdempotencyKey))!.GetColumnName());
        Assert.Equal("jsonb", table.FindProperty(nameof(StudentLearningEvidence.DetailJson))!.GetColumnType());
        Assert.Equal(4, table.FindProperty(nameof(StudentLearningEvidence.Weight))!.GetPrecision());
        Assert.Equal(2, table.FindProperty(nameof(StudentLearningEvidence.Weight))!.GetScale());
    }

    [Fact]
    public void Ledger_HasEveryRuleTheDatabaseEnforces()
    {
        var names = Ledger().GetCheckConstraints().Select(c => c.Name).ToHashSet();

        foreach (var rule in new[] { "skill", "finality", "score_range", "shape", "band", "detail_object", "text_present" })
            Assert.Contains("ck_student_learning_evidence_" + rule, names);
    }

    [Fact]
    public void Ledger_OnlyAcceptsTheSevenCompanionSkills()
    {
        var sql = Ledger().GetCheckConstraints().Single(c => c.Name == "ck_student_learning_evidence_skill").Sql;

        foreach (var skill in CompanionSkills.All) Assert.Contains($"'{skill}'", sql);
        // Each skill is one quoted word, so a list of exactly seven has fourteen quotes.
        Assert.Equal(CompanionSkills.All.Count * 2, sql.Count(ch => ch == '\''));
    }

    [Fact]
    public void Ledger_RefusesTheSameEventTwiceAndNeverOrphansAStudent()
    {
        var table = Ledger();

        var key = Assert.Single(table.GetIndexes(), i => i.Properties.Select(p => p.Name).SequenceEqual([nameof(StudentLearningEvidence.IdempotencyKey)]));
        Assert.True(key.IsUnique);
        var foreignKey = Assert.Single(table.GetForeignKeys());
        Assert.Equal(typeof(User), foreignKey.PrincipalEntityType.ClrType);
        Assert.Equal(DeleteBehavior.Restrict, foreignKey.DeleteBehavior);
    }

    [Fact]
    public void Ledger_IsIndexedByStudentAndTimeNewestFirst()
    {
        var index = Assert.Single(Ledger().GetIndexes(), i =>
            i.Properties.Select(p => p.Name).SequenceEqual([nameof(StudentLearningEvidence.StudentId), nameof(StudentLearningEvidence.OccurredAt)]));

        Assert.Equal([false, true], index.IsDescending!);
    }
}
