using Helix.Infrastructure.Persistence;
using Helix.Infrastructure.Persistence.Migrations;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Migrations.Operations;

namespace Helix.UnitTests.Features.Assessments;

public sealed class CatalogDetailLabelMigrationTests
{
    [Fact]
    public void AddQuestionDetailLabels_UpCreatesTableIndexesAndIdempotentBackfillSql()
    {
        var migration = new AddQuestionDetailLabels();
        var ops = migration.UpOperations;

        var table = Assert.Single(ops.OfType<CreateTableOperation>(), o => o.Name == "question_detail_labels");
        Assert.NotNull(table.PrimaryKey);
        Assert.Equal(["question_id"], table.PrimaryKey.Columns);
        Assert.Contains(table.CheckConstraints, c => c.Name == "ck_question_detail_labels_label");
        Assert.Contains(table.CheckConstraints, c => c.Name == "ck_question_detail_labels_key");
        Assert.Contains(table.ForeignKeys, fk => fk.PrincipalTable == "questions");
        Assert.Contains(table.ForeignKeys, fk => fk.PrincipalTable == "question_banks");
        Assert.Contains(table.ForeignKeys, fk => fk.PrincipalTable == "skill_areas");
        Assert.Contains(table.ForeignKeys, fk => fk.PrincipalTable == "users");

        var index = Assert.Single(
            ops.OfType<CreateIndexOperation>(),
            i => i.Table == "question_detail_labels" && i.Name == "idx_question_detail_labels_bank_skill_key");
        Assert.Equal(["bank_id", "skill_area_id", "label_key"], index.Columns);

        var sql = string.Concat(ops.OfType<SqlOperation>().Select(o => o.Sql));
        Assert.Contains("DISTINCT ON (qcv.question_id)", sql, StringComparison.Ordinal);
        Assert.Contains("qcv.deleted_at IS NULL", sql, StringComparison.Ordinal);
        Assert.Contains("qo.is_primary = TRUE", sql, StringComparison.Ordinal);
        Assert.Contains("ON CONFLICT (question_id) DO NOTHING", sql, StringComparison.Ordinal);
        Assert.DoesNotContain("CREATE TRIGGER", sql, StringComparison.OrdinalIgnoreCase);
    }

    [Fact]
    public void AddQuestionDetailLabels_DownThrowsNotSupported()
    {
        var migration = new AddQuestionDetailLabels();
        Assert.Throws<NotSupportedException>(() => _ = migration.DownOperations);
    }

    [Fact]
    public void ApplicationDbContext_HasNoPendingModelChanges()
    {
        var options = new DbContextOptionsBuilder<ApplicationDbContext>()
            .UseNpgsql("Host=localhost;Port=5432;Database=helix_model_check;Username=helix;Password=helix")
            .Options;

        using var db = new ApplicationDbContext(options);
        Assert.False(db.Database.HasPendingModelChanges());
    }
}

